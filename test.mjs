import {pathToFileURL} from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'

test('Accounts, tickets, credits, purchases, node isolation, port safety, themes, policies and player moderation',{timeout:50000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'sysactyl-'))
 const port=25000+Math.floor(Math.random()*20000),url=`http://127.0.0.1:${port}`
 const proc=spawn(process.execPath,['server.mjs'],{env:{...process.env,REMOTE_METRICS_KEY:"",REMOTE_PLAYER_KEY:"",REMOTE_PLAYER_BINDINGS:"",DATA_DIR:dir,PUBLIC_URL:url,PORT:port}})
 t.after(async()=>{if(proc.exitCode===null){proc.kill();await once(proc,'exit')}rmSync(dir,{recursive:true,force:true})})
 let log=''
 proc.stderr.pipe(process.stderr)
 for await(let chunk of proc.stdout){log+=chunk;if(log.includes('Sysactyl ready'))break}
 let pass=log.match(/password: (\w+)/)[1]
 const cred=randomBytes(22).toString('hex')
 const client=()=>{
  let cookie=''
  const send=async (path,p,expected,origin=url)=>{
   const r=await fetch(url+path,{method:p?'POST':'GET',redirect:'manual',headers:{cookie,origin},body:p?new URLSearchParams(p):undefined})
   if(path==='/login')assert.equal(r.headers.get('referrer-policy'),'same-origin')
   if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
   const html=await r.text()
   assert.equal(r.status,expected,`${path} ${p?.do||''} ${r.status} ${html.match(/<p>(.+?)<\/p>/)?.[1]||''}`)
   return html
  }
  return {send,get:(path,expect=200)=>send(path,null,expect),login:(name,password=cred)=>send('/login',{name,password},303),act:(op,data={},expected=303)=>send('/action',{do:op,...data},expected)}
 }
 const o=client(),a=client(),b=client(),s=client()
 await o.login('owner',pass)
 await o.act('password',{current:pass,password:cred})
 await a.send('/signup',{name:'cust1',password:cred},403)
 await o.act('config',{group:'policy',brand:'Sysactyl',signup:'on'})
 await a.send('/signup',{name:'cust1',password:cred},303)
 await b.send('/signup',{name:'cust2',password:cred},303)
 await o.act('create',{name:'helper',password:cred,role:'Staff'})
 await s.login('helper')
 for(let path of ['/','/account','/servers','/request','/wallet','/cart','/orders','/store','/support','/new','/inbox','/manage','/users','/create','/user/2','/vouchers','/queue','/transactions','/policy','/hosting','/prices','/desk','/audit','/resources','/requests','/history','/connections','/system','/system/cpu','/system/memory','/system/traffic','/system/storage','/usage','/monitors','/profile','/conversions','/campaigns','/automation']){
  const html=await o.get(path)
  assert.doesNotMatch(html,/undefined|NaN/)
 }
 await a.get('/inbox',403)
 await s.get('/users',403)
 await a.send('/action',{do:'daily'},403,'https://external.invalid')
 await a.act('adjust',{id:2,amount:100,before:0,reason:'test',kind:'Add'},403)
 await o.act('adjust',{id:2,amount:750,before:0,reason:'test',kind:'Add'})
 await o.act('adjust',{id:2,amount:500,before:0,reason:'stale',kind:'Set'},400)
 await o.act('adjust',{id:2,amount:1000,before:750,reason:'overdraw',kind:'Deduct'},400)
 await o.act('adjust',{id:2,amount:0,before:750,reason:'reset',kind:'Set'})
 await o.act('adjust',{id:2,amount:500,before:0,reason:'signup',kind:'Add'})
 await a.act('daily')
 await a.act('daily',{},400)
 await o.act('code',{code:'POINTS',amount:150,count:2,days:7})
 await a.act('redeem',{code:'POINTS'})
 await a.act('redeem',{code:'points'},400)
 await a.act('cart',{sku:'slot',qty:1})
 const version=(await a.get('/cart')).match(/name="version" value="(\w+)"/)[1]
 await a.act('purchase',{version})
 await a.act('purchase',{version},400)
 assert.match(await a.get('/wallet'),/200 credits/)
 await a.act('request',{name:'Moonrise',game:'Paper',ram:2,disk:10})
 await a.act('request',{name:'Moonrise2',game:'Paper',ram:2,disk:10},400)
 await b.get('/servers/1',404)
 await a.act('open',{subject:'<b>Support</b>',body:'unique-message',department:'Technical support',priority:'High',server:1})
 await b.get('/ticket/1',404)
 await b.act('reply',{id:1,body:'attempt'},404)
 await b.act('open',{subject:'x',body:'check',department:'Technical support',priority:'High',server:1},403)
 await a.act('reply',{id:1,body:'attempt',note:'yes'},403)
 await s.act('assign',{id:1,assignee:4,department:'Technical support',priority:'Urgent'})
 await s.act('reply',{id:1,body:'staff-only',note:'yes'})
 await s.act('reply',{id:1,body:'customer-reply'})
 const ticket=await a.get('/ticket/1')
 assert.match(ticket,/customer-reply/)
 assert.match(ticket,/&lt;b&gt;Support/)
 assert.doesNotMatch(ticket,/staff-only/)
 assert.match(await s.get('/ticket/1'),/staff-only/)
 await a.act('close',{id:1})
 await a.act('reply',{id:1,body:'attempt'},400)
 await a.act('reopen',{id:1})
 await o.act('config',{group:'hosting',panel:'https://panel.example.com',uptime:'24/7',freeRam:2,freeSlots:1,freeDisk:10,queue:'on'})
 await o.act('fulfill',{id:1,state:'Ready',ref:'a1b2c3d4'})
 assert.match(await a.get('/servers/1'),/https:\/\/panel.example.com\/server\/a1b2c3d4/)




 await a.get('/system',403)
 await a.get('/connections',403)
 await a.get('/monitors/1/metrics',403)
 await s.get('/api/metrics/panel',403)
 await b.get('/servers/1/metrics',404)
 await b.get('/api/metrics/servers/1',404)
 await o.get('/api/metrics/panel?minutes=0',400)
 await o.get('/system/incorrect',404)
 await a.get('/servers/1/metrics/incorrect',404)
 await a.get('/servers/1/network')
 assert.match(await a.get('/servers/1/metrics'),/Metrics disconnected/)
 await o.get('/monitors/1/metrics')
 const disconnected=JSON.parse(await a.get('/api/metrics/servers/1'))
 assert.equal(disconnected.error,'unlinked')
 assert.deepEqual(disconnected.rows,[])
 const anon=client()
 await anon.get('/api/metrics/panel',403)
 await anon.get('/api/metrics/servers/1',403)
 await new Promise(r=>setTimeout(r,6200))
 const snapshot=JSON.parse(await o.get('/api/metrics/panel?minutes=1'))
 assert.equal(snapshot.source,'panel')
 assert.equal(snapshot.interval,3000)
 assert.ok(snapshot.rows.length>=2)
 const point=snapshot.rows.at(-1)
 assert.ok(point.cpu>=0&&point.disk>0&&point.ram>0)
 assert.ok(Number.isFinite(point.rx)&&Number.isFinite(point.tx))
 assert.match(await anon.get('/guide'),/Run your own hosting panel/)
 for(let num=1;num<=20;num++)assert.match(await anon.get('/guide/'+num),new RegExp('CHAPTER '+num+' / 20'))
 assert.match(await anon.get('/guide?q=allowlist'),/Players and moderation/)
 assert.doesNotMatch(await anon.get('/guide?q=%3Cscript%3E'),/<script>/)
 await anon.get('/guide/21',404)
 assert.match(await anon.get('/install.sh'),/github.com\/justweby-dev\/sysactyl/)
 assert.match(await anon.get('/features.css'),/sx-person/)
 for(const k of ['terms','privacy','refunds','panel-terms','panel-privacy']){
   assert.match(await anon.get('/legal/'+k),/Awaiting operator review/)
   assert.match(await o.get('/policies/'+k),/Policy wording/)
 }
 await anon.get('/legal/invalid',404)
 await a.get('/policies/terms',403)
 const info={type:'identity',host:'Orchard',operator:'Example & Co',website:'https://example.com',contact:'support@example.com'}
 await s.act('legal',info,403)
 await o.act('legal',info)
 const draft={type:'draft',doc:'terms',version:'0',body:'## Welcome to {{host}}\nDraftCopy <script>alert(1)</script> from {{operator}}'}
 await o.act('legal',draft)
 assert.doesNotMatch(await anon.get('/legal/terms'),/DraftCopy/)
 assert.match(await o.get('/policies/terms'),/DraftCopy/)
 await o.act('legal',{...draft,type:'publish'},400)
 await o.act('legal',{...draft,type:'publish',reviewed:'yes'})
 await o.act('legal',draft,400)
 const published=await anon.get('/legal/terms')
 assert.match(published,/Welcome to Orchard/)
 assert.match(published,/DraftCopy &lt;script&gt;/)
 assert.doesNotMatch(published,/<script>/)
 await o.act('legal',{doc:'terms',type:'previous',version:'1'})
 assert.match(await anon.get('/legal/terms'),/DraftCopy/)
 assert.match(await a.get('/servers/1/players'),/Update roster/)
 await b.get('/servers/1/players',404)
 const actPlayer=(op,rev,data={},expected=303)=>a.act('player',{serverId:1,op,rev,...data},expected)
 await b.act('player',{serverId:1,op:'add',rev:0,name:'Alex'},404)
 await actPlayer('import',0,{list:'Aria, bad/input'},400)
 await actPlayer('import',0,{list:'Alex | 32 | 45 | Overworld | creative\nAria'})
 assert.match(await a.get('/servers/1/players'),/32 ms/)
 assert.doesNotMatch(await a.get('/servers/1/players?q=Aria'),/<b>Alex<\/b>/)
 await actPlayer('prepare',1,{name:'Alex',kind:'ban',reason:'test\nop user'},400)
 await actPlayer('prepare',1,{name:'Alex',kind:'op'},400)
 await actPlayer('prepare',1,{name:'Alex',kind:'ban'},400)
 await actPlayer('prepare',1,{name:'Alex',kind:'ban',reason:'Spam'})
 await actPlayer('send',2,{},403)
 assert.match(await a.get('/servers/1/players'),/ban Alex Spam/)
 await actPlayer('confirm',2)
 await actPlayer('confirm',2,{},400)
 assert.match(await a.get('/servers/1/players?tab=ban'),/<b>Alex<\/b>/)
 assert.doesNotMatch(await a.get('/servers/1/players?tab=online'),/<b>Alex<\/b>/)
 await actPlayer('prepare',3,{name:'Alex',kind:'pardon'})
 await actPlayer('confirm',4)
 assert.match(await a.get('/servers/1/players?tab=history'),/pardon Alex/)

 await a.act('appearance',{skin:'iris',pattern:'bold'})
 assert.match(await a.get('/appearance'),/data-skin="iris" data-pattern="bold"/)
 assert.match(await b.get('/'),/data-skin="ember" data-pattern="subtle"/)
 await a.act('appearance',{skin:'invalid',pattern:'none'},400)
 await s.get('/nodes',403)
 await a.get('/nodes/1/allocations',403)
 const newNode=(name,host)=>Object.fromEntries([name,'Dhaka, BD',host,'HTTPS','8080','2022','32768','204800','0','0','/var/lib/sysactyl/servers','100','Public','Direct','Off'].map((x,i)=>['f'+i,x]))
 await o.get('/nodes/new')
 await a.act('nodeCreate',newNode('Dhaka 01','bd01.example.com'),403)
 await o.act('nodeCreate',newNode('Dhaka 01','bd01.example.com'))
 await o.act('nodeCreate',newNode('Dhaka 02','bd02.example.com'))
 await o.act('nodeCreate',newNode('Dhaka 02','duplicate.example.com'),400)
 assert.match(await o.get('/nodes'),/Dhaka 02/)
 for(const tab of ['overview','configuration','settings','allocations','servers'])await o.get('/nodes/1/'+tab)
 const portData={id:'1',ip:'192.0.2.89',ports:'25565-25575, 25595',alias:'play.example.com'}
 await o.act('nodeAdd',portData)
 await o.act('nodeAdd',{...portData,ports:'25564-25566'},400)
 assert.doesNotMatch(await o.get('/nodes/1/allocations'),/25564/)
 assert.doesNotMatch(await o.get('/nodes/2/allocations'),/192\.0\.2\.89/)
 await o.act('nodeAdd',{...portData,id:'2'})
 await o.act('nodeAdd',{...portData,ip:'300.1.2.3'},400)
 await o.act('nodeAdd',{...portData,ip:'2001:db8::10',ports:'443'})
 await o.act('nodeAdd',{...portData,ports:'0,65536'},400)
 await o.act('nodeAdd',{...portData,ports:'5-518'},400)
 await o.act('nodeEdit',{...newNode('Dhaka Main','bd01.example.com'),id:'1'})
 const picked={id:'1',portKey:'192.0.2.89|25565',expected:'',server:'1',alias:'play.example.com'}
 await o.act('nodePort',picked)
 assert.match(await a.get('/servers/1'),/play\.example\.com:25565/)
 await o.act('nodePort',{...picked,id:'2'},400)
 await o.act('nodeRelease',picked,400)
 await o.act('nodeRemove',{...portData,ports:'25565-25566'},400)
 await o.act('nodeDelete',{id:'1',confirm:'Dhaka Main'},400)
 assert.match(await o.get('/nodes/1/servers'),/Moonrise/)
 await o.act('nodeRemove',{...portData,id:'2'})
 await o.act('nodeDelete',{id:'2',confirm:'Dhaka 02'})
 await o.get('/nodes/2/overview',404)
 await o.act('nodeToggle',{id:'1'})
 assert.match(await o.get('/nodes/1/overview'),/End maintenance/)
 await o.act('fulfill',{id:'1',state:'Retired'})
 await a.get('/api/metrics/servers/1',404)
 assert.doesNotMatch(await o.get('/nodes/1/servers'),/Moonrise/)

 await o.act('manage',{id:2,role:'Customer',slots:2,ram:2,disk:10})
 assert.match(await a.get('/'),/Sign in/)
 await a.send('/login',{name:'cust1',password:cred},401)
 const changed=randomBytes(22).toString('hex')
 await s.act('reset',{id:3,current:cred,password:changed},403)
 await o.act('reset',{id:3,current:cred,password:changed})
 assert.match(await b.get('/'),/Sign in/)
 await b.login('cust2',changed)
 await s.act('logout')
 assert.match(await s.get('/'),/Sign in/)
})



test('Client API sends only the reviewed command once for the bound server',{timeout:20000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'sysactyl-bridge-'))
 const port=25000+Math.floor(Math.random()*20000),origin=`http://127.0.0.1:${port}`
 const key=randomBytes(20).toString('hex')
 const stub=join(dir,'stub.mjs')
 writeFileSync(stub,`import {appendFileSync} from 'node:fs'
 globalThis.fetch=async (url,opts)=>{
   if(url!=='https://panel.example.com/api/client/servers/a1b2c3d4/command'||opts.method!=='POST'||opts.redirect!=='error'||opts.headers.Authorization!=='Bearer '+process.env.REMOTE_PLAYER_KEY)throw Error('Unexpected call')
   appendFileSync(process.env.DATA_DIR+'/sent.txt',JSON.parse(opts.body).command+'\\n')
   return new Response(null,{status:204})
 }`)
 const proc=spawn(process.execPath,['--import',pathToFileURL(stub).href,'server.mjs'],{env:{...process.env,DATA_DIR:dir,PORT:port,PUBLIC_URL:origin,REMOTE_PLAYER_URL:'https://panel.example.com',REMOTE_PLAYER_KEY:key,REMOTE_PLAYER_BINDINGS:'1=a1b2c3d4'}})
 t.after(async()=>{if(proc.exitCode===null){proc.kill();await once(proc,'exit')}rmSync(dir,{recursive:true,force:true})})
 proc.stderr.pipe(process.stderr)
 let log=''
 for await(let chunk of proc.stdout){log+=chunk;if(log.includes('Sysactyl ready'))break}
 let cookie=''
 const call=async(path,fields,expected=fields?303:200)=>{
  const res=await fetch(origin+path,{method:fields?'POST':'GET',headers:{origin,cookie},body:fields?new URLSearchParams(fields):undefined,redirect:'manual'})
  if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
  const html=await res.text()
  assert.equal(res.status,expected)
  assert.ok(!html.includes(key))
  return html
 }
 await call('/login',{name:'owner',password:log.match(/password: (\w+)/)[1]})
 await call('/action',{do:'config',group:'hosting',panel:'https://panel.example.com',uptime:'24/7',freeRam:2,freeSlots:1,freeDisk:10,queue:'on'})
 await call('/action',{do:'request',game:'Minecraft Java',name:'Test',ram:1,disk:5})
 await call('/action',{do:'fulfill',state:'Ready',id:1,ref:'a1b2c3d4'})
 const player=(op,rev,p={},status)=>call('/action',{do:'player',op,serverId:1,rev,...p},status)
 await player('import',0,{list:'There are 2 of a max of 20 players online: Sam, Bob'})
 await player('prepare',1,{name:'Sam',kind:'tell',reason:'Welcome'})
 assert.match(await call('/servers/1/players'),/Send to console/)
 await player('send',2,{command:'ignored',server:'ignored'})
 assert.match(await call('/servers/1/players'),/Command accepted by the panel/)
 await player('send',2,{},400)
 await player('send',3,{},400)
 await player('confirm',3)
 assert.equal(readFileSync(join(dir,'sent.txt'),'utf8'),'tell Sam Welcome\n')
 assert.doesNotMatch(await call('/servers/1/players?tab=history'),/tell Sam Welcome/)
})
