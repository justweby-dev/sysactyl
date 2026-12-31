// Fixed loopback targets and fresh database. No configurable production endpoints.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import https from 'node:https'
import http from 'node:http'
import {once} from 'node:events'
import {availableParallelism,totalmem} from 'node:os'

assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
assert.equal(process.env.GITHUB_REPOSITORY,'justweby-dev/sysactyl')
const ca=readFileSync(process.argv[2]),host='load.example.com'
// A loopback TLS terminator overwrites the host and source headers.
const proxy=https.createServer({key:readFileSync(process.argv[3]),cert:ca},(req,res)=>{
 const upstream=http.request({host:'127.0.0.1',port:3030,method:req.method,path:req.url,headers:{
  ...req.headers,host,'x-forwarded-for':'127.0.0.1','x-forwarded-proto':'https'
 }},reply=>{res.writeHead(reply.statusCode,reply.headers);reply.pipe(res)})
 upstream.on('error',()=>{res.writeHead(502);res.end()})
 req.pipe(upstream)
})
proxy.listen(18443,'127.0.0.1')
await once(proxy,'listening')
const count=50,rounds=60,interval=5000
const sessions=Array.from({length:count},()=>randomBytes(32).toString('hex'))
const hashes=sessions.map(x=>createHash('sha256').update(x).digest('hex'))
const compose=(...args)=>execFileSync('sudo',['-n','docker','compose',...args],{encoding:'utf8'}).trim()
const sql=source=>execFileSync('sudo',['-n','docker','compose','exec','-T','app','node','--input-type=module'],{
 input:`import {DatabaseSync} from 'node:sqlite'
 import assert from 'node:assert/strict'
 assert.equal(process.env.PUBLIC_URL,'https://load.example.com')
 assert.equal(process.env.SYSACTYL_HOST_GUARD,'1')
 assert.equal(process.env.SYSACTYL_CLOUD,'1')
 const db=new DatabaseSync('/app/data/sysactyl.sqlite')
 db.exec('PRAGMA busy_timeout=5000;PRAGMA foreign_keys=ON')
 const one=q=>db.prepare(q).get()
 `+source,stdio:['pipe','pipe','inherit'],encoding:'utf8'}).trim()
sql(`assert.equal(one('select count(*) n from users').n,1)
 assert.equal(one('select count(*) n from servers').n,0)
 db.exec('BEGIN IMMEDIATE')
 const node=JSON.parse(one('select body from infra where id=1').body)
 for(const a of node.ports)a.ip='127.0.0.1'
 db.prepare('UPDATE infra SET body=? WHERE id=1').run(JSON.stringify(node))
 db.exec('UPDATE native_settings SET auto=1')
 const user=db.prepare("INSERT INTO users(name,role,pass,credits,slots,ram,disk) SELECT ?,'Customer',pass,1000,1,1,1 FROM users WHERE id=1")
 const session=db.prepare('INSERT INTO sessions(key,uid,expires) VALUES(?,?,?)')
 const sessionHashes=${JSON.stringify(hashes)}
 sessionHashes.forEach((key,i)=>{
   const uid=user.run('Visitor'+String(i).padStart(3,'0')).lastInsertRowid
   session.run(key,uid,Date.now()+900000)
 })
 db.exec('COMMIT')`)
const id=compose('ps','-q','app')
const pid=execFileSync('docker',['inspect','--format','{{.State.Pid}}',id],{encoding:'utf8'}).trim()
const group=readFileSync('/proc/'+pid+'/cgroup','utf8').match(/^0::(.+)$/m)?.[1]
const value=file=>Number(readFileSync('/sys/fs/cgroup'+group+'/'+file,'utf8').trim())
const memoryLimit=value('memory.max')
assert.equal(memoryLimit,768*1024**2)
const reqs=[],edge=new https.Agent({keepAlive:true,maxSockets:count+4})
async function send(i,path='/',p=null,record=true){
 const json=path.startsWith('/api/')
 const data=p?(json?JSON.stringify(p):new URLSearchParams(p).toString()):''
 const begin=performance.now()
 const body=await new Promise((ok,fail)=>{
  const req=https.request({hostname:'127.0.0.1',servername:host,ca,agent:edge,port:18443,path,method:p?'POST':'GET',
   headers:{Host:host,Origin:'https://'+host,Cookie:'__Host-sysactyl='+sessions[i],
    'Content-Type':json?'application/json':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(data)}},res=>{
     let body=''
     res.setEncoding('utf8')
     res.on('error',fail)
     res.on('data',c=>{body+=c})
     res.on('end',()=>{
       const bad=res.statusCode!==(p&&!json?303:200)||!p&&(!body.includes('<main')||!body.includes('Visitor'+String(i).padStart(3,'0')))
       if(bad)return fail(Error(path+' HTTP '+res.statusCode+' unexpected response or identity'))
       ok(body)
     })
  })
  req.setTimeout(10000,()=>req.destroy(Error('Timed out '+path)))
  req.on('error',fail)
  req.end(data)
 })
 if(record)reqs.push({ms:performance.now()-begin,kind:json?'metrics':p?'writes':'pages'})
 return body
}
for(let i=0;i<2;i++){
 await send(i,'/action',{do:'request',mode:'native',template:1,name:'Lab '+i,ram:1,disk:1},false)
}
for(let n=0;n<90;n++){
 if(sql(`console.log(one("SELECT count(*) n FROM native_jobs WHERE phase='Ready'").n)`)==='2')break
 if(n===89)throw Error('Worker not ready')
 await wait(1000)
}
for(let i=0;i<2;i++){
 const m=JSON.parse(await send(i,'/api/native/'+(i+1)+'/metrics',{},false))
 assert.equal(m.status,'running')
}
const start=performance.now()
async function browse(i){
 let version
 for(let r=0;r<rounds;r++){
  // A full simultaneous page visit once a minute. Spread other visits across the interval.
  const at=start+r*interval+(r%12===0?0:i*interval/count)
  await wait(Math.max(0,at-performance.now()))
  const visit=(path,p)=>send(i,path,p)
  if(r===2)await visit('/action',{do:'cart',sku:'disk',qty:1})
  else if(r===3){
   const page=await visit('/cart')
   version=page.match(/name="version" value="([a-f0-9]{64})"/)?.[1]
   assert.ok(version)
  }else if(r===4)await visit('/action',{do:'purchase',version})
  else if(r===9)await visit('/action',{do:'open',department:'Technical support',priority:'Normal',subject:'Lab '+i,body:'Test receipt for '+i})
  else if(i<2&&r%4===1){
    const res=JSON.parse(await visit('/api/native/'+(i+1)+'/metrics',{}))
    assert.ok(res.status==='running'&&res.ram>0)
  }else await visit(['/','/servers','/wallet','/support','/orders','/account','/store','/history'][(i+r)%8])
 }
}
await Promise.all(sessions.map((_,i)=>browse(i)))
edge.destroy()
proxy.close()
const elapsed=performance.now()-start
const state=JSON.parse(sql(`console.log(JSON.stringify({
 integrity:one('PRAGMA integrity_check').integrity_check,
 orderCount:one('SELECT count(*) n FROM orders WHERE total=100').n,
 ticketCount:one('SELECT count(*) n FROM tickets').n,
 correct:one("SELECT count(*) n FROM users u WHERE role='Customer' AND credits=900 AND disk=6 AND (SELECT count(*) FROM orders WHERE uid=u.id)=1 AND (SELECT count(*) FROM ledger WHERE uid=u.id AND delta=-100)=1 AND (SELECT count(*) FROM tickets WHERE uid=u.id)=1").n,
 empty:one('SELECT count(*) n FROM cart').n
}))`))
assert.deepEqual(state,{integrity:'ok',orderCount:count,ticketCount:count,correct:count,empty:0})
function summarize(kind){
 const a=reqs.filter(x=>!kind||x.kind===kind).map(x=>x.ms).sort((a,b)=>a-b)
 const p=q=>Math.ceil(a[Math.ceil(a.length*q)-1])
 return {requests:a.length,p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)}
}
const result={commit:process.env.GITHUB_SHA,sessions:count,seconds:Math.round(elapsed/1000),activeServices:2,
 vcpu:availableParallelism(),hostMiB:Math.round(totalmem()/1048576),limitMiB:memoryLimit/1048576,
 peakMiB:Math.round(value('memory.peak')/1048576),errors:0,total:summarize(),pages:summarize('pages'),writes:summarize('writes'),metrics:summarize('metrics'),state}
console.log('LOAD',JSON.stringify(result))
writeFileSync('load.json',JSON.stringify(result,null,2))
assert.equal(result.total.requests,count*rounds)
assert.ok(result.pages.p95<1000&&result.writes.p95<1000&&result.metrics.p95<8000,'Response budget exceeded')
