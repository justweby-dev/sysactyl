import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as wait} from 'node:timers/promises'
import {randomBytes} from 'node:crypto'
import {telemetry} from './telemetry.mjs'


test('Real HTTP and SQLite with isolated provider fixtures',{timeout:40000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'sx-int-')),port=45000+Math.floor(Math.random()*10000)
 const base='http://127.0.0.1:'+port,stub=join(dir,'remote.mjs'),secret=randomBytes(24).toString('hex')
 const mock=async (url,options)=>{
   const u=new URL(url),p=u.pathname,env=process.env
   const save=(key,value)=>writeFileSync(env.DATA_DIR+'/'+key,JSON.stringify(value))
   const read=key=>JSON.parse(readFileSync(env.DATA_DIR+'/'+key,'utf8'))
   if(options.redirect!=='error')throw Error('Unsafe redirects')
   if(u.hostname==='api.lootably.com'&&p==='/api/v2/offers/get'){
     const body=JSON.parse(options.body)
     if(body.apiKey!==env.LOOTABLY_API_KEY||body.categories[0]!=='video'||!body.userData.ipAddress)throw Error()
     save('ads',body.userData.userID)
     return Response.json({success:true,data:{offers:[
       {link:'https://ads.example/video',categories:['video'],type:'singlestep',currencyReward:20,name:'Watch this',description:'A short ad'},
       {link:'javascript:alert(1)',categories:['video'],type:'singlestep',currencyReward:25,name:'Unsafe link'}]}})
   }
   if(u.hostname==='publisher.linkvertise.com'&&p==='/api/v1/anti_bypassing'&&u.searchParams.get('token')===env.LINKVERTISE_TOKEN&&options.method==='POST')
     return new Response(u.searchParams.get('hash')==='good-token-123'?'TRUE':'FALSE')
   if(u.origin===env.REMOTE_METRICS_URL&&p==='/api/client/servers/abbaface/resources'&&options.headers.Authorization==='Bearer '+env.REMOTE_METRICS_KEY)
     return Response.json({attributes:{current_state:'running',is_suspended:false,resources:{
       uptime:50000,cpu_absolute:42.2,memory_bytes:67108864,disk_bytes:4096,network_rx_bytes:120,network_tx_bytes:25}}})
   if(u.origin!==env.REMOTE_APP_URL||options.headers.Authorization!=='Bearer '+env.REMOTE_APP_KEY)throw Error('Unexpected provider')
   if(p==='/api/application/users/45')return Response.json({attributes:{id:45,root_admin:false}})
   if(p==='/api/application/nodes/8/allocations')return Response.json({data:[
    {attributes:{ip:'192.0.2.11',port:25565,assigned:true,id:12}},
    {attributes:{ip:'192.0.2.11',port:25566,assigned:false,id:13}}]})
   if(p==='/api/application/servers'&&options.method==='POST'){
     save('order',JSON.parse(options.body))
     appendFileSync(env.DATA_DIR+'/submitted','1')
     throw Error('Simulated lost response after request')
   }
   if(p.startsWith('/api/application/servers/external/')){
     const s=read('order')
     if(!p.endsWith('/'+s.external_id))throw Error()
     const poll=existsSync(env.DATA_DIR+'/checked')
     save('checked',true)
     return Response.json({attributes:{...s,node:8,identifier:'abbaface',allocation:s.allocation.default,
        status:poll?null:'installing',container:{installed:poll?1:0}}})
   }
   throw Error('Unexpected API route')
 }
 writeFileSync(stub,`import {appendFileSync,readFileSync,writeFileSync,existsSync} from 'node:fs'\nglobalThis.fetch=${mock.toString()}`)
 const env={...process.env,DATA_DIR:dir,PORT:port,PUBLIC_URL:base,REMOTE_APP_URL:'https://panel.example.com',REMOTE_APP_KEY:secret,
   REMOTE_METRICS_URL:'https://panel.example.com',REMOTE_METRICS_KEY:'client-'+secret,REMOTE_METRICS_BINDINGS:'',
   LINKVERTISE_URL:'https://linkvertise.com/123/example',LINKVERTISE_TOKEN:secret,LOOTABLY_API_KEY:secret,LOOTABLY_WEBHOOK_SECRET:secret,
   LOOTABLY_PLACEMENT_ID:'abc123',SYSACTYL_TRUST_PROXY:'0'}
 const child=spawn(process.execPath,['--import',pathToFileURL(stub).href,'server.mjs'],{env})
 let db
 t.after(async()=>{db?.close();if(child.exitCode===null){child.kill();await once(child,'exit')}rmSync(dir,{recursive:true,force:true})})
 child.stderr.pipe(process.stderr)
 let log=''
 for await(const chunk of child.stdout){log+=chunk;if(log.includes('Sysactyl ready'))break}
 db=new DatabaseSync(dir+'/sysactyl.sqlite')
 function client(){
   let cookie=''
   const req=async(path,fields,status=fields?303:200,headers={},json=false)=>{
    const r=await fetch(base+path,{method:fields?'POST':'GET',redirect:'manual',headers:{cookie,origin:base,...headers},
     body:fields?(json?JSON.stringify(fields):new URLSearchParams(fields)):undefined})
    if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
    const result=await r.text()
    assert.ok(!result.includes(secret))
    assert.equal(r.status,status,`${path} ${fields?.do||''} ${r.status} ${result.match(/<p>(.*?)<\/p>/)?.[1]||''}`)
    return result
   }
   return {req,act:(name,p={},status=303)=>req('/action',{do:name,...p},status)}
 }
 const a=client(),o=client(),anon=client()
 const phase=async name=>{
   for(let n=0;n<70;n++){
    if(db.prepare('SELECT phase FROM wings_jobs WHERE sid=1').get()?.phase===name)return
    await wait(100)
   }
   assert.fail('Missing phase '+name+' '+db.prepare('SELECT detail FROM wings_jobs WHERE sid=1').get()?.detail)
 }
 assert.match(await anon.req('/',null,200,{'user-agent':'curl/8.1.2'}),/^#!\/usr\/bin\/env bash/)
 assert.equal(await anon.req('/install.sh'),readFileSync('get.sh','utf8'))
 assert.match(await anon.req('/'),/Sign in/)
 const icon=await fetch(base+'/favicon.ico')
 assert.equal(icon.headers.get('content-type'),'image/png')
 assert.deepEqual(Buffer.from(await icon.arrayBuffer()),readFileSync('public/icon.png'))
 await o.req('/login',{name:'owner',password:log.match(/password: (\w+)/)[1]})
 await o.act('config',{group:'policy',brand:'Sysactyl',signup:'on'})
 await o.act('config',{group:'hosting',queue:'on',freeRam:4,freeSlots:1,freeDisk:16,uptime:'24/7',panel:env.REMOTE_APP_URL})
 await a.req('/signup',{name:'customer',password:randomBytes(16).toString('hex')})
 for(const path of ['/automation','/campaigns']){await a.req(path,null,403);await o.req(path)}
 await a.act('wingsUser',{id:2,remote:45,verified:'on'},403)
 await o.act('wingsUser',{id:2,remote:45,verified:'on'})
 await o.act('nodeCreate',Object.fromEntries(['Node 1','Dhaka','mc.example.com','HTTPS','8080','2022','32768','204800','0','0','/var/lib/sysactyl/servers','100','Public','Direct','Off'].map((x,i)=>['f'+i,x])))
 await o.act('nodeAdd',{id:'1',ip:'192.0.2.11',ports:'25565-25566'})
 await o.act('wingsSave',{name:'Paper',node:8,egg:3,cpu:110,local:'1',image:'example/java:21',startup:'java -jar server.jar',environment:'{}',start:'on',enabled:'on'})
 const request={name:'Moonrise',game:'untrusted',mode:'auto',ram:2,disk:12,egg:500,cpu:999}
 assert.match(await a.req('/request'),/data-mc-external="3"/)
 await a.act('request',request,428)
 const grant=JSON.parse(await a.req('/api/native/node/consent',{action:'external',target:3,accepted:true},200,{'content-type':'application/json'},true))
 await a.act('request',{...request,consent:grant.value})
 await phase('Checking')
 await wait(150)
 const order=JSON.parse(readFileSync(dir+'/order','utf8'))
 assert.deepEqual([order.egg,order.user,order.limits.memory,order.limits.disk,order.limits.cpu,order.allocation.default],[3,45,2048,12288,110,13])
 await a.act('cancel',{id:1},400)
 await a.act('request',{name:'Overquota',mode:'auto',ram:1,disk:2},400)
 await o.act('wingsRetry',{id:1})
 await phase('Installing')
 await o.act('wingsRetry',{id:1})
 await phase('Ready')
 assert.equal(readFileSync(dir+'/submitted','utf8'),'1')
 const page=await a.req('/servers/1')
 assert.ok(page.includes('abbaface')&&page.includes('25566'))
 await o.act('nodeRelease',{id:1,portKey:'192.0.2.11|25566',expected:'1'},400)
 await o.act('liveRotate',{serverId:1},404)
 const config=await a.act('liveRotate',{serverId:1},200)
 const bearer=config.match(/token=(\w+)/)[1]
 const feed={time:Date.now(),players:[{name:'Riven',mode:'creative',world:'Test <x>',ms:31,minutes:68}],max:42,tps:19.7}
 const json={'content-type':'application/json'}
 const liveMetrics=JSON.parse(await a.req('/api/metrics/servers/1'))
 assert.equal(liveMetrics.status,'running')
 assert.equal(liveMetrics.rows[0].cpu,42.2)
 assert.equal(liveMetrics.rows[0].rx,null)
 assert.equal(JSON.parse(await o.req('/api/metrics/servers/1')).rows[0].disk,4096)
 await a.req('/servers/1/metrics/traffic')
 await o.req('/monitors/1/metrics/storage')
 const post=(status,token=bearer)=>anon.req('/live/1',feed,status,{...json,authorization:'Bearer '+token},true)
 await post(403,'bad')
 await post(204)
 await post(400)
 const players=await a.req('/servers/1/players')
 assert.ok(players.includes('19.7 TPS')&&players.includes('31 ms')&&players.includes('Test &lt;x&gt;')&&!players.includes(bearer))
 await a.act('player',{op:'prepare',name:'Riven',kind:'ban',reason:'Repeated spam',serverId:1,rev:0})
 await a.act('player',{op:'confirm',serverId:1,rev:1})
 await a.act('liveDisconnect',{serverId:1})
 await post(403)
 await o.act('earnConfig',{ads:'on',link:'on',cap:50,cooldown:15,points:10})
 await a.act('loadAds')
 const ads=await a.req('/earn')
 assert.ok(ads.includes('Watch this')&&!ads.includes('Unsafe link'))
 const userID=JSON.parse(readFileSync(dir+'/ads','utf8'))
 const hook=(event,id,auth=secret,expected=204)=>anon.req('/rewards/lootably',{event,data:{userID,placementID:'abc123',transactionID:id,currencyReward:20}},expected,
   {...json,'x-lootably-webhook-secret':auth,'x-lootably-webhook-type':event},true)
 const balance=()=>db.prepare('SELECT credits FROM users WHERE id=2').get().credits
 await hook('approved','tx1','no',403)
 await hook('pending','tx1')
 await hook('rejected','tx2')
 await hook('approved','tx2')
 assert.equal(balance(),0)
 await Promise.all([hook('approved','tx1'),hook('approved','tx1')])
 assert.equal(balance(),20)
 await a.act('linkStart')
 await anon.req('/rewards/linkvertise?hash=good-token-123',null,403)
 await a.req('/rewards/linkvertise?hash=bad-token-123',null,400)
 await a.req('/rewards/linkvertise?hash=good-token-123',null,303)
 await a.req('/rewards/linkvertise?hash=good-token-123',null,400)
 await a.act('linkStart',{},400)
 assert.equal(balance(),30)
 await hook('approved','tx3')
 await hook('approved','tx4')
 assert.equal(balance(),50)
 assert.match(await o.req('/conversions'),/Release credits/)
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ledger WHERE uid=2').get().n,3)
})
test('A connected feed expires to unknown, never to a stale player list',()=>{
 let now=Date.now()
 const feed=telemetry({db:{exec(){}},get:()=>true,limit(){},check:assert.ok,permitted:assert.ok,digest:()=>'',directory:()=>({rows:[]})})
 const initial=Date.now
 try{
   Date.now=()=>now
   feed.push(1,{headers:{authorization:'Bearer '+'a'.repeat(64)}},{time:now,tps:20,max:50,players:[]})
   assert.ok(feed.read(1).feed.fresh)
   now+=31000
   assert.equal(feed.read(1).feed.fresh,false)
 }finally{Date.now=initial}
})
