import test from 'node:test'
import {totp} from './auth.mjs'
import {kits,minecraftJob,minecraftServer,send as nodeRequest} from './native.mjs'
import assert from 'node:assert/strict'
import http from 'node:http'
import {spawn,execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'

function decodeKey(raw){
 const seq=[...raw].map(x=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x).toString(2).padStart(5,'0')).join('')
 return Buffer.from(seq.match(/.{8}/g).map(v=>parseInt(v,2)))
}
async function enroll(client,password,offset=0){
 await client.act({do:'mfaStart',current:password})
 const setup=(await client.send('/account')).match(/<pre data-setup-key>([A-Z2-7]{32})<\/pre>/)?.[1]
 if(!setup)throw Error('Enrollment key was not issued')
 const raw=decodeKey(setup)
 const code=totp(raw,Math.floor(Date.now()/30000)+offset)
 await client.act({do:'mfaConfirm',code})
 if((await client.send('/account')).includes(setup))throw Error('Enrollment key still visible')
 return {raw,code}
}

const request={do:'request',mode:'native',template:1,name:'Test service',ram:1,disk:1}
function client(port,origin=`http://127.0.0.1:${port}`){
 let cookie=''
 async function send(path,fields=null,status=fields?303:200,api=false,bearer){
   const content=fields?(api?JSON.stringify(fields):new URLSearchParams(fields).toString()):null
   const headers={host:new URL(origin).host,origin,...(bearer?{authorization:'Bearer '+bearer}:{cookie}),
     'content-type':api?'application/json':'application/x-www-form-urlencoded'}
   const {r,body}=await new Promise((resolve,reject)=>{
     const req=http.request({host:'127.0.0.1',port,path,method:fields?'POST':'GET',headers},r=>{
       let body=''
       r.on('data',d=>{body+=d});r.on('end',()=>resolve({r,body}))
     })
     req.on('error',reject);req.end(content)
   })
   if(r.headers['set-cookie'])cookie=r.headers['set-cookie'][0].split(';')[0]
   assert.equal(r.statusCode,status,`${path} ${fields?.do||''} ${r.statusCode} ${r.statusCode>=400?body.slice(-260):''}`)
   return api?JSON.parse(body):body
 }
 return {send,login:(password,name='owner')=>send('/login',{name,password}),
 act:(data,status)=>send('/action',data,status),
 node:(op,args={},status=200,id=1,key)=>send(`/api/native/${id}/${op}`,args,status,true,key)}
}
async function until(fn,tries=20){
 for(let i=0;i<tries;i++){
   if(await fn())return
   await sleep(500)
 }
 assert.fail('Expected state not reached')
}
test('Bundled and custom Minecraft profiles keep the prompt on existing and new servers',()=>{
 for(const kit of ['java8','java11','java17','java25']){
   assert.equal(minecraftServer({kit,runtime:'kit'}),false)
   assert.equal(minecraftServer({kit,runtime:'kit',minecraft:1}),true)
 }
 for(const [kit,t] of Object.entries(kits)){
   assert.equal(minecraftServer({kit,runtime:'kit'}),!!t.eula)
 }
 assert.ok(minecraftJob({spec:'{"runtime":"jar","eula":false}',plan:'{"runtime":"jar","nest":"Minecraft"}'}))
 assert.ok(minecraftServer({runtime:'jar',name:'Paper custom'}))
 assert.equal(minecraftServer({runtime:'jar',name:'Web service'}),false)
})
test('Native queue, optional Cloud, isolated server controls, token scopes and cleanup',{timeout:35000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'sx-native-')),sock=dir+'/control.sock',calls=[]
 const api=http.createServer(async(req,res)=>{
   let body=''
   for await(const part of req)body+=part
   const {op,server}=JSON.parse(body)
   calls.push([op,server])
   res.end(JSON.stringify(({deploy:{created:true},logs:{text:'connected'},remove:{removed:true},
     metrics:{status:'running',cpu:16,ram:40000,disk:10000,rx:0,tx:0,since:new Date().toISOString()}})[op]||{}))
 })
 // Loopback test double. The Docker smoke test exercises the production Unix socket.
 api.listen(0,'127.0.0.1');await once(api,'listening')
 const stub=join(dir,'transport.mjs')
 writeFileSync(stub,`import http from 'node:http'
 const original=http.request
 http.request=(opts,...rest)=>original(opts.socketPath===process.env.SYSACTYL_SOCKET?
   {...opts,socketPath:undefined,host:'127.0.0.1',port:${api.address().port}}:opts,...rest)`)
 const port=16000+Math.floor(Math.random()*4000)
 const env={...process.env,SYSACTYL_NATIVE:'1',SYSACTYL_CLOUD:'0',SYSACTYL_SOCKET:sock,
   DATA_DIR:dir,PORT:port,PUBLIC_URL:`http://127.0.0.1:${port}`,NATIVE_PORTS:'25565',NATIVE_BIND:'127.0.0.1'}
 const child=spawn(process.execPath,['--import',stub,'server.mjs'],{env})
 child.stderr.pipe(process.stderr)
 t.after(async()=>{if(child.exitCode===null){child.kill();await once(child,'exit')}api.close();rmSync(dir,{recursive:true,force:true})})
 let log=''
 for await(const part of child.stdout){log+=part;if(log.includes('Sysactyl ready'))break}
 const o=client(port),a=client(port),b=client(port),secret=randomBytes(24).toString('hex')
 await o.login(log.match(/password: (\w+)/)[1])
 for(const path of ['/servers','/request','/manage','/user/1','/nodes/1/configuration','/queue','/engine','/templates','/connections','/monitors']){
   const html=await o.send(path)
   assert.doesNotMatch(html,/href="\/(?:wallet|store|earn|campaigns)"|NaN|undefined/)
 }
 for(const path of ['/wallet','/earn','/campaigns','/orders','/prices','/store','/rewards/linkvertise'])await o.send(path,null,404)
 await o.act({do:'daily'},404)
 await o.act({do:'config',group:'policy',brand:'Test panel',signup:'on'})
 await a.send('/signup',{name:'first',password:secret})
 await b.send('/signup',{name:'second',password:secret})
 assert.equal(Object.values(kits).filter(k=>k.upstream).length+1,14)
 assert.match(await o.send('/templates'),/64 of 64/)
 assert.match(await o.send('/templates/3'),/Download JSON/)
 const profiles=[]
 for(let id=1;id<=64;id++){
   const entry=JSON.parse(await o.send('/downloads/egg/'+id))
   assert.equal(entry.format,'sysactyl.egg.v1')
   assert.ok(entry.image&&entry.entry&&Array.isArray(entry.command)&&entry.network.protocols.length)
   assert.ok(entry.requirements.memoryGiB>=1&&entry.requirements.diskGiB>=1)
   profiles.push(entry)
 }
 const consent=profiles.map((p,i)=>p.requirements.acceptEula?i+1:null).filter(Boolean)
 assert.equal(consent.length,16)
 const retired=profiles.findIndex(p=>p.profile==='mohist')+1
 assert.ok(retired)
 assert.doesNotMatch(await b.send('/request'),/>Mohist<\/option>/)
 await o.act({do:'template',id:retired})
 for(const template of consent){
   const response=await b.act({...request,template},400)
   assert.match(response,/accept the Minecraft EULA/)
 }
 await o.act({do:'template',id:retired})
 assert.ok(!calls.some(([op])=>op==='deploy'))
 assert.equal(profiles.filter(t=>t.standard).length,14)
 assert.equal(profiles.filter(t=>t.setup==='automatic').length,13)
 assert.deepEqual(JSON.parse(await o.send('/downloads/egg/paper')),profiles[2])
 await o.send('/downloads/egg/99999',null,404)
 await a.send('/templates/3',null,403)
 await a.send('/downloads/egg/paper',null,403)
 await a.act({...request,node:999},400)
 const nodeEdit=access=>o.act({do:'nodeEdit',id:1,...Object.fromEntries(['Local VPS','Local','worker.example.com','HTTPS','8080','2022','2048','10240','0','0','/data','16',access,'Direct','Off'].map((v,i)=>['f'+i,v]))})
 await nodeEdit('Private')
 assert.doesNotMatch(await a.send('/request'),/name="node"/)
 assert.match(await o.send('/request'),/name="node"/)
 await a.act({...request,node:1},400)
 await a.act(request,400)
 await nodeEdit('Public')
 await a.act({...request,template:5+Object.keys(kits).indexOf('vanilla'),ram:2,disk:5},400)
 await a.act({do:'nativeSettings',node:1},403)
 await a.send('/engine',null,403)
 await a.act({...request,template:3,ram:2},400)
 await a.act({...request,template:666},400)
 await a.act(request)
 await a.send('/servers/1/console',null,404)
 await a.node('logs',{},404)
 assert.match(await o.send('/queue'),/Approve/)
 await o.act({do:'nativeJob',id:1,op:'approve'})
 await until(async()=>/Open console/.test(await a.send('/servers/1')))
 assert.equal(calls[0][1].port,25565)
 for(const page of ['console','files','sftp','api','backups','startup','metrics','network']){
   const html=await a.send('/servers/1/'+page)
   assert.doesNotMatch(html,/undefined|NaN/)
   assert.ok(!html.includes(calls[0][1].key))
   await b.send('/servers/1/'+page,null,404)
 }
 assert.equal(JSON.parse(await a.send('/api/metrics/servers/1')).rows[0].cpu,16)
 await b.node('logs',{},404)
 await a.node('deploy',{},404)
 await a.node('remove',{},404)
 await a.node('delete',{path:'a'},400)
 await a.node('health',{},403,'node')
 await o.act({do:'nodeToggle',id:1})
 await a.node('start',{},409)
 await a.node('command',{line:'status'},409)
 await a.node('stop')
 await o.act({do:'nodeToggle',id:1})
 for(let i=0;i<5;i++)await a.node('backup')
 await a.node('backup',{},429)
 await o.act({do:'nodeRelease',id:1,expected:'1',portKey:'127.0.0.1|25565'},400)
 await o.act({do:'fulfill',id:1,state:'Retired'},400)
 await o.act({do:'nativeSettings',auto:'on',node:1})
 await b.act(request)
 await until(async()=>/free IPv4 port/.test(await b.send('/servers/2')))
 await b.act({do:'cancel',id:2})
 assert.equal(calls.filter(([k])=>k==='deploy').length,1)
 const key=(await a.node('issue')).value
 await b.node('start',{},200,1,key)
 await b.node('read',{},403,1,key)
 await b.node('start',{},403,2,key)
 await a.node('revoke')
 await b.node('start',{},403,1,key)
 await o.act({do:'nativeJob',op:'remove',id:1,confirm:'no'},400)
 await o.act({do:'nativeJob',op:'remove',id:1,confirm:'DELETE 1'})
 await until(async()=>/Retired/.test(await a.send('/servers/1')))
 await a.node('logs',{},404)
 await a.act(request)
 await until(async()=>/Open console/.test(await a.send('/servers/3')))
 assert.equal(calls.at(-1)[1].port,25565)
 const apiKey=(await a.node('issue',{},200,3)).value
 const manage={do:'manage',id:2,role:'Customer',slots:1,ram:2,disk:10}
 await o.act(manage)
 await until(async()=>calls.some(([op])=>op==='suspend'))
 await a.node('start',{},403,3,apiKey)
 await o.act({...manage,active:'on'})
 await a.node('start',{},403,3,apiKey)
 await a.login(secret,'first')
 await a.node('logs',{},200,3)

 // Reuse the released allocation. This test double never runs Minecraft.
 await o.act({do:'nativeJob',op:'remove',id:3,confirm:'DELETE 3'})
 await until(async()=>/Retired/.test(await a.send('/servers/3')))
 await o.act({do:'nativeSettings',node:1})
 const mc={...request,template:3,ram:2,disk:2,name:'Consent checks',eula:'on'}
 const grant=async (who,action,target,more={})=>(await who.node('consent',{action,target,accepted:true,...more},200,'node')).value
 await b.act(mc,428)
 await b.node('consent',{action:'request',target:3,accepted:false},400,'node')
 await b.node('consent',{action:'request',target:1,accepted:true},400,'node')
 const one=await grant(b,'request',3)
 await a.act({...mc,consent:one},428)
 await b.act({...mc,consent:one})
 await o.act({do:'nativeJob',op:'approve',id:4},428)
 const approve=await grant(o,'approve',4)
 await o.act({do:'nativeJob',op:'approve',id:4,consent:approve})
 await until(async()=>/Open console/.test(await b.send('/servers/4')))
 assert.ok(calls.some(([op,s])=>op==='deploy'&&s.runtime==='paper'&&s.eula))
 assert.match(await b.send('/servers/4/console'),/data-minecraft="Consent checks"/)
 assert.match(await o.send('/servers/4/console'),/data-minecraft="Consent checks"/)
 const starts=()=>calls.filter(([op])=>op==='start'||op==='restart').length
 const before=starts()
 await b.node('start',{eula:'on',confirm:'start'},428,4)
 await o.node('restart',{},428,4)
 await a.node('consent',{action:'start',target:4,accepted:true},404,'node')
 const access=(await b.node('issue',{},200,4)).value
 await b.node('start',{accepted:true},403,4,access)
 await b.node('consent',{action:'start',target:4,accepted:true},403,'node',access)
 const start=await grant(b,'start',4)
 await o.node('start',{consent:start},428,4)
 await b.node('restart',{consent:start},428,4)
 assert.equal(starts(),before)
 await b.node('start',{consent:start},200,4)
 await b.node('start',{consent:start},428,4)
 await o.node('restart',{consent:await grant(o,'restart',4)},200,4)
 assert.equal(starts(),before+2)
 await b.node('stop',{},200,4,access)
 const records=await o.send('/audit')
 assert.match(records,/Minecraft EULA accepted/)
 assert.doesNotMatch(records,new RegExp(start))
})

// Only the official push job or an explicit operator request may launch real containers.
const real=(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_EVENT_NAME==='push'&&
  process.env.GITHUB_REPOSITORY==='justweby-dev/sysactyl'&&process.env.GITHUB_REF==='refs/heads/main')||
  process.env.SYSACTYL_DOCKER_TEST==='1'
test('Docker VPS · deploy, reach service, inspect metrics, console, edit, restore, SFTP and delete',
 {skip:!real,timeout:520000},async t=>{
  const runId='sxci'+randomBytes(5).toString('hex'),tmp=mkdtempSync(join(tmpdir(),runId))
  const port=36000+Math.floor(Math.random()*5000),env={...process.env,DOMAIN:'cloud.example.com',
    COMPOSE_PROFILES:'proxy',NATIVE_PORTS:String(port),NATIVE_BIND:'127.0.0.1',SYSACTYL_CLOUD:'0'}
  const docker=(...args)=>execFileSync('docker',args,{env,encoding:'utf8',timeout:270000,maxBuffer:12*1024*1024,stdio:['pipe','pipe','pipe']})
  const compose=(...args)=>docker('compose','-p',runId,'-f','compose.yaml','-f','compose.native.yaml',...args)
  const o=client(3030,'https://cloud.example.com')
  let created=false
  t.after(async()=>{
    if(created)try{await o.act({do:'nativeJob',op:'remove',id:1,confirm:'DELETE 1'});await sleep(4000)}catch{}
    try{compose('down','--volumes','--timeout','5')}finally{rmSync(tmp,{recursive:true,force:true})}
  })
  try{
    compose('build','app','daemon')
    compose('up','-d','--wait','--wait-timeout','90','app')
    let password
    await until(()=>{password=compose('logs','--no-color','app').match(/Initial password: (\w+)/)?.[1];return password},20)
    await o.login(password)
    assert.ok((await o.node('health',{},200,'node')).version)
    await o.act(request);created=true
    await until(async()=>{
      const page=await o.send('/servers/1')
      if(/>Failed</.test(page))throw Error('Daemon deployment failed '+page.split('<main').pop().replace(/<[^>]+>/g,' ').slice(0,420))
      return page.includes('Open console')
    },160)
    await until(async()=>{try{return (await (await fetch('http://127.0.0.1:'+port)).text()).includes('Server online')}catch{return false}})
    await o.node('command',{line:'status'})
    await until(async()=> (await o.node('logs')).text.includes('Online for'))
    const metrics=JSON.parse(await o.send('/api/metrics/servers/1'))
    assert.equal(metrics.status,'running')
    assert.ok(metrics.rows[0].ram>0&&metrics.rows[0].disk>0&&metrics.rows[0].cpu>=0)
    const path='verification.txt'
    await o.node('write',{path,data:Buffer.from('original').toString('base64')})
    await o.node('read',{path:'../etc/passwd'},503)
    const {hash}=await o.node('read',{path})
    await o.node('stop')
    await o.node('backup')
    const backup=(await o.node('backups')).items[0].id
    await o.node('write',{path,hash,data:Buffer.from('modified').toString('base64')})
    await o.node('restore',{backup,confirm:'restore'})
    assert.equal((await o.node('read',{path})).hash,hash)
    await o.node('dropBackup',{backup,confirm:'dropBackup'})
    execFileSync('ssh-keygen',['-q','-t','ed25519','-N','','-f',tmp+'/identity'])
    const key=readFileSync(tmp+'/identity.pub','utf8')
    const ssh=await o.node('sftpOpen',{publicKey:key})
    assert.ok(ssh.active&&ssh.fingerprint.startsWith('SHA256:'))
    const answer=execFileSync('sftp',['-q','-oBatchMode=yes','-oConnectTimeout=10','-oStrictHostKeyChecking=accept-new',
      '-oUserKnownHostsFile='+tmp+'/hosts','-P',String(ssh.port),'-i',tmp+'/identity','-b','-','player@127.0.0.1'],
      {input:'pwd\nget verification.txt '+tmp+'/retrieved\n',encoding:'utf8',timeout:20000})
    assert.match(answer,/\/data/)
    assert.equal(readFileSync(tmp+'/retrieved','utf8'),'original')
    await o.node('sftpClose')
    await o.node('start')
    await o.node('restart')
    await o.act({do:'nativeJob',op:'remove',id:1,confirm:'DELETE 1'})
    await until(async()=>/Retired/.test(await o.send('/servers/1')),50)
    created=false
    await o.node('logs',{},404)
  }catch(err){
    if(process.env.GITHUB_ACTIONS==='true'){
      try{
        console.error(compose('ps','-a').slice(-1200),compose('logs','--tail','8','daemon').slice(-860))
        for(const id of docker('ps','-a','--filter','name=sysactyl-n-','--format','{{.Names}}').trim().split('\n')){
          if(/^sysactyl-n-[0-9a-f]{32}-sftp$/.test(id))execFileSync('docker',['logs','--tail','10',id],{stdio:'inherit'})
        }
      }catch{}
    }
    throw err
  }
})

// Use a clean checkout on the hosted build VM only. This test never runs on a customer's VPS.
test('Installer · kernel ENOSPC in a live tenant, restart, snapshots, curl and Cloud switches', {
  skip:!(real&&process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&
    process.env.GITHUB_REPOSITORY==='justweby-dev/sysactyl'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_REF==='refs/heads/main'),
  timeout:390000
},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sysactyl-install-'))
  const domain='cloud.example.com', owner=client(3030,'https://'+domain)
  const run=(cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8',cwd:dir,stdio:'pipe',timeout:180000,maxBuffer:12*1024*1024})
  let setup=false
  t.after(()=>{
    try{
      if(setup)run('sudo','-n','docker','compose','down','--volumes','--timeout','5')
    }finally{
      if(dir.startsWith(join(tmpdir(),'sysactyl-install-')))run('sudo','-n','rm','-rf','--',join(dir,'test-restic'))
      rmSync(dir,{recursive:true,force:true})
    }
  })
  run('git','clone','--quiet','--local',process.cwd(),'.')
  run('git','remote','set-url','origin','https://github.com/justweby-dev/sysactyl.git')
  for(const type of ['container','volume','network']){
    assert.equal(run('docker',type,'ls',...(type==='container'?['-a']:[]),'-q','--filter','label=com.docker.compose.project=sysactyl').trim(),'')
  }
  if(!run('sh','-c','command -v nft >/dev/null && command -v restic || true')){
    run('sudo','-n','apt-get','update','-qq')
    run('sudo','-n','apt-get','--no-remove','install','-y','nftables','restic')
  }
  const check=run('bash','-c','mkdir check && cd check && bash ../get.sh cloud.example.com --check')
  assert.ok(check.includes('/var/www/sysactyl'))
  assert.equal(run('sudo','-n','stat','-c','%U %a','/var/www/sysactyl').trim(),'root 750')
  let out
  try{
    out=run('bash','./get.sh',domain,'--proxy','--public')
    setup=true
  }catch(err){
    // Report only the failed step and installer errors. Keep all credentials out of CI.
    const step=String(err.stdout).split('\n').filter(v=>v.includes('/05]')).at(-1)
    const errors=(String(err.stderr)+'\n'+String(err.stdout)).split('\n').filter(v=>/^(Sysactyl:|Host command|Unexpected|Storage|A filesystem|Host protection|Error|failed to|.*\.sh: line \d+:|.*Permission denied|.*not permitted)/i.test(v))
    throw Error('Setup failed at '+step+' '+errors.slice(-2).join(' ').slice(0,400))
  }
  assert.ok(out.includes('OK · Local login page responded.')&&out.includes('OK · Hard quotas and tenant firewall active.'))
  const password=out.match(/Initial password: (\w+)/)?.[1]
  assert.ok(password)
  await owner.login(password)
  await owner.send('/engine',null,303)
  await owner.act(request,403)
  await enroll(owner,password)
  run('sudo','-n','bash','manage.sh','pair','2','127.0.0.1')
  for(const [path,uid] of [['ipc/peer-2.json',1000],['worker-2.json',0]]){
    assert.equal(run('sudo','-n','stat','-c','%u:%a','/var/lib/sysactyl-host/'+path).trim(),uid+':400')
  }
  run('sudo','-n','systemctl','start','sysactyl-backup.service')
  assert.equal(run('sudo','-n','systemctl','is-active','sysactyl-backup.timer').trim(),'active')
  const audit=run('bash','manage.sh','audit','--local')
  assert.match(audit,/Database integrity, staff enrollment/)
  assert.match(audit,/Latest local backup opened separately/)
  const recovered=run('sudo','-n','python3','-c',`
import gzip,pathlib,sqlite3
source=sorted(pathlib.Path('/var/backups/sysactyl').glob('panel-*.sqlite.gz'))[-1]
db=sqlite3.connect(':memory:')
db.deserialize(gzip.decompress(source.read_bytes()))
assert db.execute('pragma integrity_check').fetchone()[0]=='ok'
assert db.execute('select count(*) from auth_factors where session is null').fetchone()[0]==1
assert db.execute('select count(*) from sessions').fetchone()[0]==0
print('verified')`)
  assert.equal(recovered.trim(),'verified')
  assert.equal((await owner.node('health',{},200,'node')).protected,true)
  await owner.act(request)
  await until(async()=>{
    const page=await owner.send('/servers/1')
    if(page.includes('>Failed<')){
      const detail=page.split('<main').pop().replace(/<[^>]+>/g,' ').slice(0,600)
      throw Error('Protected deployment failed '+detail+' '+run('sudo','-n','journalctl','-u','sysactyl-host','-n','8','--no-pager').slice(-630))
    }
    return page.includes('Open console')
  },120)
  const container=run('docker','ps','--filter','label=lol.swyve.sysactyl','--format','{{.Names}}').trim()
  assert.match(container,/^sysactyl-n-[0-9a-f]{32}$/)
  const inspect=JSON.parse(run('docker','inspect',container))[0]
  assert.equal(inspect.HostConfig.ReadonlyRootfs,true)
  assert.equal((await owner.node('traffic')).mbps,100)
  assert.match(run('sudo','-n','nft','list','table','inet','sysactyl_meter'),/limit rate over/)
  assert.equal(inspect.HostConfig.Memory,1073741824)
  assert.equal(inspect.Mounts.find(m=>m.Destination==='/data').Type,'bind')
  assert.ok(inspect.Mounts.every(m=>!m.Destination.includes('docker.sock')))
  const gateway=Object.values(inspect.NetworkSettings.Networks)[0].Gateway
  const isolated=http.createServer((req,res)=>res.end('Host service'))
  isolated.listen(0,gateway)
  await once(isolated,'listening')
  try{
    const url='http://'+gateway+':'+isolated.address().port
    assert.equal(await (await fetch(url)).text(),'Host service')
    const test=spawn('docker',['exec',container,'node','-e',
      "fetch(process.argv[1],{signal:AbortSignal.timeout(1800)}).then(()=>console.log('reached')).catch(()=>console.log('blocked'))",url])
    let result=''
    test.stdout.on('data',part=>{result+=part})
    assert.equal((await once(test,'close'))[0],0)
    assert.equal(result.trim(),'blocked')
  }finally{isolated.close()}
  await until(async()=>{try{return (await (await fetch('http://127.0.0.1:'+inspect.NetworkSettings.Ports['3000/tcp'][0].HostPort)).text()).includes('Server online')}catch{return false}})
  assert.equal(inspect.Config.StdinOnce,false)
  assert.equal(inspect.Config.OpenStdin,true)
  for(const count of [1,2,3]){
    await owner.node('command',{line:'status'})
    await until(async()=>((await owner.node('logs')).text.match(/Online for /g)||[]).length===count)
  }
  let bounds
  try{bounds=run('docker','exec',container,'node','-e',`
    const fs=require('node:fs'),block=Buffer.alloc(4*1024*1024,42)
    const file=fs.openSync('/data/quota.probe','wx')
    try{for(let i=0;i<257;i++){
      fs.writeSync(file,block)
      if(i%8===7)fs.fdatasyncSync(file)
    }}
    catch(e){console.log(e.code)}
    finally{fs.closeSync(file);fs.unlinkSync('/data/quota.probe')}
  `).trim()
  }catch(error){
    console.error(run('docker','inspect','--format','{{json .State}}',container).slice(-400),
      run('sudo','-n','journalctl','-u','sysactyl-host','-n','8','--no-pager').slice(-630))
    throw error
  }
  assert.equal(bounds,'ENOSPC')
  await owner.node('write',{path:'persist.txt',data:Buffer.from('persistent').toString('base64')})
  await owner.node('stop')
  await owner.node('backup')
  const snapshots=(await owner.node('backups')).items
  assert.equal(snapshots.length,1)
  const pass=join(dir,'test.key'),repository=join(dir,'test-restic')
  writeFileSync(pass,randomBytes(32).toString('hex'),{mode:0o600})
  run('sudo','-n','chown','root:root',pass)
  const rest=(...args)=>run('sudo','-n','env','RESTIC_REPOSITORY='+repository,'RESTIC_PASSWORD_FILE='+pass,...args)
  rest('restic','init')
  rest('bash','native/offsite.sh','save')
  const recoveredId=JSON.parse(rest('restic','snapshots','--json'))[0].id
  const checkRestore=rest('bash','native/offsite.sh','recover',recoveredId)
  assert.match(checkRestore,/Verified archives: 2/)
  const original=await owner.node('read',{path:'persist.txt'})
  await owner.node('write',{path:'persist.txt',hash:original.hash,data:Buffer.from('changed').toString('base64')})
  await owner.node('restore',{backup:snapshots[0].id,confirm:'restore'})
  assert.equal((await owner.node('read',{path:'persist.txt'})).hash,original.hash)
  run('sudo','-n','systemctl','restart','sysactyl-host')
  await until(async()=>{try{return (await owner.node('health',{},200,'node')).protected}catch{return false}})
  assert.equal(Buffer.from((await owner.node('read',{path:'persist.txt'})).data,'base64').toString(),'persistent')
  await owner.node('start')
  assert.ok((await owner.node('metrics')).disk>0)
  await owner.act({do:'nativeJob',op:'remove',id:1,confirm:'DELETE 1'})
  await until(async()=>/Retired/.test(await owner.send('/servers/1')),60)
  assert.equal(run('sudo','-n','ls','-A','/var/lib/sysactyl-host/volumes').trim(),'')
  const staticID=5+Object.keys(kits).indexOf('static')
  await owner.act({do:'template',id:staticID,mbps:20})
  await owner.act({...request,name:'Preview',template:staticID})
  await until(async()=>/Open console/.test(await owner.send('/servers/2')),160)
  assert.equal((await owner.node('traffic',{},200,2)).mbps,20)
  const publicPort=inspect.NetworkSettings.Ports['3000/tcp'][0].HostPort
  await until(async()=>{try{return (await (await fetch('http://127.0.0.1:'+publicPort)).text()).includes('Server online')}catch{return false}})
  await owner.act({do:'nativeJob',op:'remove',id:2,confirm:'DELETE 2'})
  await until(async()=>/Retired/.test(await owner.send('/servers/2')),60)
  await owner.send('/store',null,404)
  for(const path of ['/','/install.sh']){
    assert.equal(run('curl','-fsS','-H','Host: '+domain,'http://127.0.0.1:3030'+path),readFileSync(join(dir,'get.sh'),'utf8'))
  }
  for(const [action,status] of [['cloud-on',200],['cloud-off',404]]){
    run('bash','manage.sh',action)
    await until(()=>{try{return !!run('curl','-fsS','-H','Host: '+domain,'http://127.0.0.1:3030/login')}catch{return false}})
    await owner.send('/store',null,status)
    assert.ok((await owner.node('health',{},200,'node')).version)
  }
})

test('Two-step sign-in · enrollment, session revocation, replay prevention and encrypted database', {timeout:35000},async t=>{
 const port=20000+Math.floor(Math.random()*3000),dir=mkdtempSync(join(tmpdir(),'sx-factor-'))
 const origin='https://panel.example.com'
 const env={...process.env,DATA_DIR:dir,PORT:port,PUBLIC_URL:origin,SYSACTYL_MFA_KEY:randomBytes(32).toString('hex')}
 const child=spawn(process.execPath,['server.mjs'],{env})
 t.after(async()=>{if(child.exitCode===null){child.kill();await once(child,'exit')}rmSync(dir,{recursive:true,force:true})})
 let log=''
 for await(const part of child.stdout){log+=part;if(log.includes('Sysactyl ready'))break}
 const a=client(port,origin),b=client(port,origin),c=client(port,origin)
 const password=log.match(/password: (\w+)/)[1]
 await a.login(password)
 await b.login(password)
 await until(()=>Date.now()%30000<28000)
 const {raw,code}=await enroll(a,password,-1)
 assert.match(await b.send('/account'),/Sign in/)
 const login={name:'owner',password}
 await c.send('/login',login,401)
 await c.send('/login',{...login,code},401)
 await c.send('/login',{...login,code:totp(raw,Math.floor(Date.now()/30000))},303)
 assert.match(await c.send('/account'),/Authenticator active/)
 for(const suffix of ['','-wal']){
    if(readFileSync(join(dir,'sysactyl.sqlite'+suffix)).includes(raw))throw Error('MFA key was stored without encryption')
 }
 assert.equal(totp(Buffer.from('12345678901234567890'),1),'287082')
})

test('Remote node · client certificate, pinned private CA and missing identity rejection',{timeout:20000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'sysactyl-pair-'))
 const worker=spawn('python3',['-u','-c',`
from http.server import BaseHTTPRequestHandler
from pathlib import Path
import json,sys
sys.path.insert(0,'native')
import peers
directory=Path(sys.argv[1])
client,server=peers.generate('12','127.0.0.1')
directory.joinpath('peer-12.json').write_text(json.dumps(client))
unrelated,_=peers.generate('13','127.0.0.1')
directory.joinpath('peer-13.json').write_text(json.dumps(unrelated))
class Hello(BaseHTTPRequestHandler):
    def do_POST(self):
        message=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({'ok':message['op']=='health'}).encode())
    def log_message(self,*args):pass
with peers.Listener(server,Hello) as svc:
    sys.stdout.write('ready\\n')
    svc.serve_forever()
`,dir])
 worker.stderr.pipe(process.stderr)
 t.after(async()=>{if(worker.exitCode===null){worker.kill();await once(worker,'exit')}rmSync(dir,{recursive:true,force:true})})
 const socket=join(dir,'control.sock')
 let ready=''
 for await(const part of worker.stdout.iterator({destroyOnReturn:false})){
   ready+=part.toString()
   if(ready.includes('\n'))break
 }
 assert.equal(ready.trim(),'ready')
 worker.stdout.resume()
 assert.ok((await nodeRequest(socket,'health',null,{},'12')).ok)
 await assert.rejects(async()=>nodeRequest(socket,'health',null,{},'13'))
 await assert.rejects(async()=>nodeRequest(socket,'health',null,{},'14'))
})

test('All catalog launch profiles produce fixed argument arrays and validated transport mappings',()=>{
 const script=`
import sys
sys.path.insert(0,'native')
import agent
for key,k in agent.KITS.items():
    s={'runtime':'kit','kit':key,'key':'a'*32,'inside':k['inside'],'ram':k['ram'],'disk':k['disk'],'cpu':100,'port':25000,
       'extra':[25000+i for i in range(1,len(k['ports']))],'ip':'127.0.0.1','entry':k['entry'],'eula':False}
    if k.get('eula'):
        try: agent.validate(s)
        except agent.Problem: continue
        raise AssertionError('Consent required')
    agent.validate(s)
    inside,flags,argv=agent.launch(s)
    assert flags.count('--publish')==sum(2 if p=='both' else 1 for p in k['ports'])
    assert all('{' not in p and '}' not in p for p in flags+argv)
    assert 'docker.sock' not in ' '.join(flags+argv)
    assert not k.get('auto') or k.get('env') or key in ('mumble','static')
print(len(agent.KITS))
`
 assert.equal(Number(execFileSync('python3',['-c',script])),60)
})

test('Concurrent panel reads on a disposable loopback installation',{timeout:90000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sx-load-'))
  const port=22000+Math.floor(Math.random()*2000)
  const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,DATA_DIR:dir,PORT:port,PUBLIC_URL:'http://127.0.0.1:'+port,
      SYSACTYL_NATIVE:'1',SYSACTYL_SOCKET:join(dir,'unconnected.sock'),SYSACTYL_CLOUD:'1'}})
  t.after(async()=>{if(child.exitCode===null){child.kill();await once(child,'exit')}rmSync(dir,{recursive:true,force:true})})
  let log=''
  for await(const part of child.stdout){log+=part;if(log.includes('Sysactyl ready'))break}
  const o=client(port)
  await o.login(log.match(/password: (\w+)/)[1])
  const paths=['/servers','/request','/account','/store','/templates','/queue','/manage','/wallet']
  const samples=[],start=performance.now()
  await Promise.all(Array.from({length:24},async(_,worker)=>{
    for(let i=0;i<64;i++){
      const t0=performance.now(),body=await o.send(paths[(i+worker)%paths.length])
      assert.match(body,/<main/)
      samples.push(performance.now()-t0)
    }
  }))
  const duration=performance.now()-start
  samples.sort((a,b)=>a-b)
  assert.equal(samples.length,1536)
  t.diagnostic(samples.length+' authenticated page requests, 24 concurrent, '+Math.round(samples.length*1000/duration)+' requests/s, p95 '+Math.ceil(samples[Math.floor(.95*samples.length)])+' ms')
})

test('Offline migration verifies copies, rejects unsafe entries and keeps the old database intact',()=>{
 const script=`
import sqlite3,sys,json,tempfile
from pathlib import Path
sys.path.insert(0,'native')
from migration_data import clone,plan,convert
with tempfile.TemporaryDirectory() as folder:
    base=Path(folder)
    old,new=base/'old',base/'new'
    old.mkdir()
    new.mkdir()
    db=sqlite3.connect(old/'sysactyl.sqlite')
    db.executescript("""
    CREATE TABLE native_jobs(sid INTEGER,phase TEXT,node TEXT,spec TEXT,error TEXT,updated INTEGER);
    CREATE TABLE servers(id INTEGER,state TEXT,ref TEXT,ram INTEGER,disk INTEGER);
    CREATE TABLE users(id INTEGER,role TEXT);
    CREATE TABLE audit(uid INTEGER,info TEXT,ts INTEGER);
    CREATE TABLE native_settings(id INTEGER,node TEXT,paused INTEGER,auto INTEGER);
    CREATE TABLE sessions(key TEXT);
    CREATE TABLE native_tokens(hash TEXT);
    INSERT INTO users VALUES(1,'Owner');
    INSERT INTO native_settings VALUES(1,'8',1,1);
    INSERT INTO sessions VALUES('session');
    INSERT INTO native_tokens VALUES('token');
    """)
    spec={'key':'a'*32,'disk':1,'ram':2,'ip':'127.0.0.1','port':29876}
    db.execute("INSERT INTO native_jobs VALUES(1,'Ready','8',?,'',0)",(json.dumps(spec),))
    db.execute("INSERT INTO servers VALUES(1,'Ready',?,2,1)",('native-'+spec['key'],))
    db.commit()
    expected=plan(db)
    db.close()
    (old/'world').mkdir()
    (old/'world'/'level.dat').write_bytes(b'verify me')
    clone(old,new)
    assert (new/'world'/'level.dat').read_bytes()==b'verify me'
    db=sqlite3.connect(new/'sysactyl.sqlite')
    try:
        convert(db,expected,{'1':'bad'})
        raise AssertionError()
    except ValueError:
        assert plan(db)==expected
    convert(db,expected,{'1':'b'*32})
    phase,raw=db.execute('SELECT phase,spec FROM native_jobs').fetchone()
    changed=json.loads(raw)
    assert phase=='Waiting' and changed['guarded'] and changed['migrated'] and changed['port']==29876
    assert db.execute('SELECT state FROM servers').fetchone()==('Queued',)
    assert not db.execute('SELECT * FROM sessions').fetchall()
    assert not db.execute('SELECT * FROM native_tokens').fetchall()
    assert plan(sqlite3.connect(old/'sysactyl.sqlite'))==expected
    links,copy=base/'links',base/'copy'
    links.mkdir()
    copy.mkdir()
    (links/'bad').symlink_to(old)
    try:
        clone(links,copy)
        raise AssertionError()
    except ValueError:
        pass
`
 execFileSync('python3',['-c',script])
})

test('Dedicated conversion · migrate a stopped container, its snapshot and its live database copy',{
 skip:!(real&&process.env.SYSACTYL_UPGRADE_TEST==='1'&&process.env.GITHUB_ACTIONS==='true'&&
        process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='justweby-dev/sysactyl'&&
        process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_REF==='refs/heads/main'),
 timeout:480000
},async()=>{
  const run=(...args)=>execFileSync(args[0],args.slice(1),{encoding:'utf8',stdio:'pipe',timeout:230000,maxBuffer:16*1024*1024})
  assert.equal(run('docker','volume','ls','-q','--filter','label=com.docker.compose.project=sysactyl').trim(),'')
  if(!run('sh','-c','command -v nft || true')){
    run('sudo','-n','apt-get','update','-qq')
    run('sudo','-n','apt-get','--no-remove','install','-y','nftables')
  }
  const domain='cloud.example.com'
  const initial=run('sudo','-n','bash','install.sh',domain,'--proxy','--private')
  const account=client(3030,'https://'+domain)
  const password=initial.match(/Initial password: (\w+)/)?.[1]
  assert.ok(password)
  await account.login(password)
  await account.act(request)
  await until(async()=>/Open console/.test(await account.send('/servers/1')),160)
  await account.node('write',{path:'world.txt',data:Buffer.from('persistent game data').toString('base64')})
  await account.node('stop')
  await account.node('backup')
  const snapshot=(await account.node('backups')).items[0].id
  const old=run('docker','volume','ls','-q','--filter','label=lol.swyve.sysactyl').trim().split('\n')
  assert.equal(old.length,2)
  try{
    execFileSync('script',['--quiet','--return','--command','sudo -n bash manage.sh migrate','/dev/null'],{
      encoding:'utf8',input:'MIGRATE\n',timeout:235000,maxBuffer:16*1024*1024,stdio:'pipe'})
  }catch(e){
    const lines=String(e.stdout).split('\n').filter(v=>/Error|failed|Failed|cannot|requires|Migration record|Copying|Traceback|insufficient|unexpected|[.]py", line|offline|Expected|Missing|mismatch|in use|volume.*first|\.sh: line/.test(v))
    throw Error('Migration step failed. '+lines.filter(v=>!/password|token|secret|key=/i.test(v)).slice(-7).map(v=>v.slice(0,210)).join(' '))
  }
  const fresh=client(3030,'https://'+domain)
  await fresh.login(password)
  await enroll(fresh,password)
  assert.equal((await fresh.node('health',{},200,'node')).protected,true)
  await until(async()=>/Open console/.test(await fresh.send('/servers/1')),100)
  assert.equal(Buffer.from((await fresh.node('read',{path:'world.txt'})).data,'base64').toString(),'persistent game data')
  assert.equal((await fresh.node('backups')).items[0].id,snapshot)
  assert.equal((await fresh.node('metrics')).status,'stopped')
  await fresh.node('start')
  await until(async()=> (await fresh.node('metrics')).status==='running')
  for(const item of [...old,'sysactyl_app_data'])assert.equal(run('docker','volume','inspect','--format','{{.Name}}',item).trim(),item)
})

test('Two hosts · protected panel and a separate Linux worker over private mTLS',{
  skip:!(real&&process.env.SYSACTYL_PAIR_TEST==='1'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'
    &&process.env.GITHUB_REPOSITORY==='justweby-dev/sysactyl'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_REF==='refs/heads/main'),
  timeout:750000
},async()=>{
  const owner=client(3030,'https://cloud.example.com')
  const password=readFileSync(process.env.SYSACTYL_LAB_LOG,'utf8').match(/Initial password: (\w+)/)?.[1]
  assert.ok(password)
  await owner.login(password)
  await enroll(owner,password)
  const fields=['Worker VM','Private lab','worker.example.com','HTTPS','9443','2022','2048','6144','0','0','/data','16','Public','Direct','Off']
  await owner.act({do:'nodeCreate',...Object.fromEntries(fields.map((v,i)=>['f'+i,v]))})
  await owner.act({do:'nodeAdd',id:2,ip:'192.168.247.2',alias:'worker.example.com',ports:'28070-28071'})
  const checkWorker=()=>owner.node('health',{worker:2},200,'node')
  assert.ok((await checkWorker()).protected)
  console.log('Verified worker identity, capacity and protected mode')
  await owner.act({...request,node:2})
  await until(async()=>{
    const page=await owner.send('/servers/1')
    if(/>Failed</.test(page))throw Error('Worker deployment failed '+page.split('<main').pop().replace(/<[^>]+>/g,' ').slice(0,420))
    return page.includes('Open console')
  },760)
  const remoteOnline=async()=>{
    try{
      const res=await fetch('http://192.168.247.2:28070/',{signal:AbortSignal.timeout(2200)})
      return res.ok&&(await res.text()).trim()==='Server online'
    }catch{return false}
  }
  const local=()=>execFileSync('docker',['ps','-aq','--filter','label=lol.swyve.sysactyl'],{encoding:'utf8'}).trim()
  await until(remoteOnline)
  assert.equal(local(),'')
  assert.equal((await owner.node('traffic')).mbps,100)
  const metrics=await owner.node('metrics')
  assert.equal(metrics.status,'running')
  assert.ok(metrics.ram>0&&metrics.disk>0)
  await owner.node('command',{line:'status'})
  await until(async()=> (await owner.node('logs')).text.includes('Online for'))
  console.log('Verified actual remote HTTP, metrics, bandwidth and console')
  await owner.act({do:'manage',id:1,ram:2,disk:4,slots:2})
  await owner.act({...request,template:2,name:'Panel host service',node:1})
  await until(async()=> (await owner.send('/servers/2')).includes('Open console'),340)
  const localId=local()
  assert.match(localId,/^[a-f0-9]+$/)
  const localUrl='http://127.0.0.1:25565/'
  const localOnline=async()=>{
    try{return (await (await fetch(localUrl,{signal:AbortSignal.timeout(2500)})).text()).trim()==='Server online'}catch{return false}
  }
  await until(localOnline)
  const maintenance=(op)=>execFileSync('sudo',['-n','bash','manage.sh',op,'--local'],{encoding:'utf8',stdio:'pipe',timeout:90000})
  maintenance('backup')
  assert.match(maintenance('verify'),/Verified 2 deployments across 1 remote workers/)
  const t0=performance.now()
  await Promise.all(Array.from({length:8},async()=>{
    for(let i=0;i<24;i++)assert.ok(await (i%2?localOnline():remoteOnline()))
  }))
  console.log('Verified simultaneous deployment on both hosts and 192 HTTP responses in '+Math.round(performance.now()-t0)+' ms')
  const path='remote.txt',data=Buffer.from('remote original').toString('base64')
  await owner.node('write',{path,data})
  const {hash}=await owner.node('read',{path})
  await owner.node('stop')
  await owner.node('backup')
  const backup=(await owner.node('backups')).items[0].id
  await owner.node('write',{path,hash,data:Buffer.from('modified').toString('base64')})
  await owner.node('restore',{backup,confirm:'restore'})
  assert.equal((await owner.node('read',{path})).hash,hash)
  await owner.node('dropBackup',{backup,confirm:'dropBackup'})
  await owner.node('start')
  await owner.node('restart')
  await until(remoteOnline)
  await owner.act({do:'nodeToggle',id:2})
  await owner.node('restart',{},409)
  await owner.act({do:'nodeToggle',id:2})
  console.log('Verified remote snapshots, power and maintenance mode')
  const link=state=>execFileSync('sudo',['ip','link','set','dev','sxlab0',state])
  try{
    link('down')
    await owner.node('health',{worker:2},503,'node')
    await owner.node('logs',{},503)
    assert.equal(local(),localId)
    assert.ok(await localOnline())
    assert.ok((await owner.node('health',{},200,'node')).protected)
  }finally{link('up')}
  await until(remoteOnline)
  assert.ok((await checkWorker()).protected)
  assert.equal((await owner.node('read',{path})).hash,hash)
  console.log('Verified outage handling, no local fallback, reconnect and data persistence')
  await owner.act({do:'nativeJob',op:'remove',id:1,confirm:'DELETE 1'})
  await until(async()=>/Retired/.test(await owner.send('/servers/1')),90)
  await owner.node('logs',{},404)
  await owner.act({do:'nodeRemove',id:2,ip:'192.168.247.2',ports:'28070-28071'})
  assert.equal(await remoteOnline(),false)
  assert.ok(await localOnline())
  await owner.act({do:'nativeJob',op:'remove',id:2,confirm:'DELETE 2'})
  await until(async()=>/Retired/.test(await owner.send('/servers/2')),90)
  assert.equal(local(),'')
})
