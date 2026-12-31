import http from 'node:http'
import https from 'node:https'
import {readFileSync,existsSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {isIPv4} from 'node:net'
import {NodeKit} from './nodekit.mjs'

export const kits=JSON.parse(readFileSync(new URL('./native/catalog.json',import.meta.url),'utf8'))
export const customJar=t=>t?.runtime==='jar'||['java8','java11','java17','java25'].includes(t?.kit)
const gameName=/\b(?:minecraft|paper(?:mc)?|craftbukkit|spigot|purpur|neoforge|bedrock|folia|mohist|arclight|pufferfish)\b/i
export const externalMinecraft=t=>!!t&&(t.minecraft===true||gameName.test(t.name)||/minecraft/i.test(t.image))
export const minecraftServer=t=>!!t&&(t.runtime==='paper'||!!kits[t.kit]?.eula||t.eula===true||
 (customJar(t)&&(!!t.minecraft||gameName.test(t.nest)||gameName.test(t.name))))
export const minecraftJob=(job,spec=JSON.parse(job.spec))=>minecraftServer(spec)||minecraftServer(JSON.parse(job.plan))
export const isDefaultEgg=t=>t.kit==='paper'||kits[t.kit]?.upstream===true

// The portable profile never exports customer files, secrets, assignments or shell installers.
export function exportEgg(t){
 const kit=kits[t.kit]
 const image=kit?.image||({node:'node:24-bookworm-slim',python:'python:3.12-slim-bookworm',paper:'eclipse-temurin:21-jre',jar:'eclipse-temurin:21-jre'})[t.runtime]
 return {
   format:'sysactyl.egg.v1',name:t.name,nest:t.nest,standard:isDefaultEgg(t),
   setup:kit?(kit.auto?'automatic':'upload'):t.runtime==='jar'?'upload':'automatic',
   runtime:t.runtime,profile:t.kit||t.runtime,image,version:t.version||null,entry:t.entry,
   command:kit?.cmd||({node:['node','--',t.entry],python:['python3','-u',t.entry]})[t.runtime]||['java','-Xms128M','-Xmx{heap}M','-jar',t.entry,'nogui'],
   requirements:{memoryGiB:kit?.ram||(t.runtime==='paper'?2:1),diskGiB:kit?.disk||1,acceptEula:minecraftServer(t)},
   network:{port:kit?.dynamic?'allocated':t.inside,protocols:kit?.ports||['tcp'],mbps:t.mbps},
   cpuPercent:t.cpu,restart:!!t.restart,instructions:kit?.tip||null
 }
}
export const runtimeTypes={node:'Node.js 24',python:'Python 3.12',paper:'Minecraft Java · Paper',jar:'Java 21 · bring your own JAR'}
export const cloudPages=['wallet','earn','store','cart','orders','history','prices','vouchers','transactions','campaigns','conversions']
export const cloudActions=['daily','redeem','cart','purchase','adjust','code','disable','linkStart','loadAds','earnConfig','creditReview']
export const nativeTabs=['console','files','backups','startup','sftp','api']
export const nativeInterval=6000
class NodeFault extends Error{}

function peerFile(socket,id){
 if(!/^[1-9][0-9]{0,8}$/.test(id))throw new NodeFault('Invalid worker ID.')
 return join(dirname(socket),'peer-'+id+'.json')
}
export function send(socketPath,op,server,args,peer=server?.peer){
  let options={socketPath}
  if(peer){
    const conf=JSON.parse(readFileSync(peerFile(socketPath,peer),'utf8'))
    if(conf.id!==peer||!isIPv4(conf.host))throw new NodeFault('Invalid pairing. Reconnect the worker.')
    options={host:conf.host,port:9443,ca:conf.ca,cert:conf.cert,key:conf.key,
      agent:false,minVersion:'TLSv1.3',rejectUnauthorized:true}
  }
  const payload=JSON.stringify({op,server,args:peer&&op==='health'?{worker:peer}:args})
  return new Promise((resolve,reject)=>{
    const r=(peer?https:http).request({...options,path:'/',method:'POST',headers:{
      'content-type':'application/json','content-length':Buffer.byteLength(payload)
    }},res=>{
      const parts=[]
      let size=0
      res.on('data',part=>{
        size+=part.length
        if(size>24*1024*1024)res.destroy(Error('Limit'))
        else parts.push(part)
      })
      res.on('error',reject)
      res.on('end',()=>{
        try{
          const v=JSON.parse(Buffer.concat(parts).toString())
          if(v.error)reject(new NodeFault(String(v.error).slice(0,230)))
          else if(res.statusCode!==200)reject(Error('Daemon unavailable'))
          else resolve(v)
        }catch(err){reject(err)}
      })
    })
    r.setTimeout(['deploy','backup','restore'].includes(op)?960000:100000,()=>r.destroy(Error('Timeout')))
    if(peer){
      const timer=setTimeout(()=>r.destroy(Error('Worker connection timeout')),10000)
      timer.unref()
      r.on('socket',sock=>sock.once('secureConnect',()=>clearTimeout(timer)))
      r.once('close',()=>clearTimeout(timer))
    }
    r.on('error',reject)
    r.end(payload)
  })
}

export function createNative(core,{host,enabled=process.env.SYSACTYL_NATIVE==='1',socket=process.env.SYSACTYL_SOCKET||'/run/sysactyl/control.sock'}){

 const guarded=process.env.SYSACTYL_HOST_GUARD==='1'
 const {db,all,get,run,tx,token,check,int,text,byId,permitted,notFound,limit,cfg,fromSession,fleet,machines,writeNode,digest}=core
 const paired=id=>guarded&&!!id&&existsSync(peerFile(socket,id))
 const rpc=(op,s=null,args={},peer=s?.peer)=>{
   if(!enabled)throw new NodeFault('Enable the native daemon first.')
   if(peer&&!paired(peer))throw new NodeFault('Worker identity missing. No request was sent.')
   return send(socket,op,s,args,peer)
 }
 db.exec(`CREATE TABLE IF NOT EXISTS native_jobs(
   sid INTEGER PRIMARY KEY REFERENCES servers, phase TEXT NOT NULL, plan TEXT NOT NULL,
   node TEXT, spec TEXT, error TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS native_settings(id INTEGER PRIMARY KEY, node TEXT, auto INTEGER, paused INTEGER);
   CREATE TABLE IF NOT EXISTS native_templates(id INTEGER PRIMARY KEY AUTOINCREMENT, nest TEXT, name TEXT, runtime TEXT,
      entry TEXT, inside INTEGER, cpu INTEGER, version TEXT, restart INTEGER, enabled INTEGER);
   CREATE TABLE IF NOT EXISTS native_tokens(sid INTEGER PRIMARY KEY REFERENCES servers, uid INTEGER, hash TEXT, expires INTEGER);`)
 if(!all('PRAGMA table_info(native_jobs)').some(col=>col.name==='close_ssh'))db.exec('ALTER TABLE native_jobs ADD COLUMN close_ssh INTEGER NOT NULL DEFAULT 0')
 if(!all('PRAGMA table_info(native_templates)').some(col=>col.name==='mbps'))db.exec('ALTER TABLE native_templates ADD COLUMN mbps INTEGER NOT NULL DEFAULT 100')
 if(!all('PRAGMA table_info(native_templates)').some(col=>col.name==='kit'))db.exec('ALTER TABLE native_templates ADD COLUMN kit TEXT')
 if(!all('PRAGMA table_info(native_templates)').some(col=>col.name==='minecraft'))db.exec('ALTER TABLE native_templates ADD COLUMN minecraft INTEGER NOT NULL DEFAULT 0')
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS native_kit ON native_templates(kit)')
 const settings=()=>get('SELECT * FROM native_settings WHERE id=1')
 const templates=()=>all('SELECT * FROM native_templates ORDER BY id')
 const job=id=>get('SELECT * FROM native_jobs WHERE sid=?',id)
 const live=id=>enabled&&job(id)?.phase==='Ready'
 const findServer=id=>get('SELECT * FROM servers WHERE id=?',id)
 const audit=(uid,msg)=>run('INSERT INTO audit(uid,info,ts) VALUES(?,?,?)',uid,msg,Date.now())
 const installTemplate=(...fields)=>run('INSERT INTO native_templates(nest,name,runtime,entry,inside,cpu,version,restart,enabled) VALUES(?,?,?,?,?,?,?,?,?)',...fields)
 if(!settings())tx(()=>{
   installTemplate('Applications','Node.js service','node','index.js',3000,100,'',1,1)
   installTemplate('Applications','Python service','python','app.py',8000,100,'',1,1)
   installTemplate('Minecraft','Paper 1.21.4','paper','server.jar',25565,100,'1.21.4',1,1)
   installTemplate('Java','Custom JAR','jar','server.jar',25565,100,'',0,1)
   run("INSERT INTO native_settings VALUES(1,'',0,0)")
 })
 tx(()=>{
   run("UPDATE native_templates SET kit='paper' WHERE id=3 AND runtime='paper' AND kit IS NULL")
   const add=db.prepare("INSERT OR IGNORE INTO native_templates(nest,name,runtime,entry,inside,cpu,version,restart,enabled,kit) VALUES(?,?,'kit',?,?,100,'',1,?,?)")
   run("UPDATE native_templates SET name=? WHERE kit='bedrock' AND name<>?",kits.bedrock.name,kits.bedrock.name)
   for(const [id,t] of Object.entries(kits)){
     if(!get('SELECT id FROM native_templates WHERE kit=?',id))add.run(t.nest,t.name,t.entry,t.inside,+!t.hidden,id)
   }
 })
 // Upgrades never take over existing allocations.
 if(enabled&&!settings().node&&!fleet().length&&!get("SELECT id FROM servers WHERE state IN ('Ready','Queued') LIMIT 1"))tx(()=>{
   const id=String(run("INSERT INTO infra(body) VALUES('{}')").lastInsertRowid)
   const alias=process.env.NATIVE_HOST||host
   const vals=['Local VPS','Local',alias,'HTTPS','8080','2022',
     process.env.NATIVE_RAM_MB||'2048',process.env.NATIVE_DISK_MB||'10240','0','0','/data','16','Public','Direct','Off']
   const nodes=[]
   NodeKit.change(nodes,[],{do:'nodeCreate',...Object.fromEntries(vals.map((x,i)=>['f'+i,x]))},id)
   NodeKit.change(nodes,[],{do:'nodeAdd',id,alias,ip:process.env.NATIVE_BIND||'0.0.0.0',ports:process.env.NATIVE_PORTS||'25565-25574'},'')
   writeNode(nodes[0])
   run('UPDATE native_settings SET node=? WHERE id=1',id)
 })
 function setPhase(id,phase,error=''){
   run('UPDATE native_jobs SET phase=?,error=?,updated=? WHERE sid=?',phase,error,Date.now(),id)
 }
 function protect(p){
   const n=fleet().find(v=>v.id===p.id)
   if(!n)return
   if(p.do==='nodeDelete')check(!paired(n.id)&&n.id!==settings().node,'Choose a different native node before deletion.')
   const a=n.ports.find(a=>NodeKit.key(a)===p.portKey)
   if(p.do==='nodePort'||p.do==='nodeRelease'){
     check(!(a?.server&&job(+a.server))&&!(p.server&&job(+p.server)),'Native allocations are managed by the deployment queue.')
   }
 }
 function choices(owner=false){
   return fleet().filter(n=>(owner||n.v[12]==='Public')&&n.v[14]!=='On'&&(n.id===settings().node||paired(n.id))&&
     (!cfg().wings?.enabled||cfg().wings.local!==n.id))
 }
 // A fresh, explicit decision is bound to one actor, session, action and target.
 // Nothing in this map survives sign-out, account changes or a panel restart as a usable grant.
 const confirmations=new Map()
 function issueConfirmation(u,key,args){
   const {action,accepted}=args
   check(accepted===true,'Read and accept the Minecraft EULA to continue.')
   const id=int(args.target)
   if(action==='external'){
     const profile=cfg().wings
     check(profile?.enabled&&externalMinecraft(profile)&&profile.egg===id,'Choose an active Minecraft plan.')
   }else if(action==='externalRetry'){
     permitted(u.role==='Owner')
     const j=get('SELECT * FROM wings_jobs WHERE sid=?',id)
     check(j&&!j.port&&(externalMinecraft(JSON.parse(j.profile))||externalMinecraft(cfg().wings)),'Check this deployment first.')
   }else if(action==='request'){
     permitted(enabled)
     const t=get('SELECT * FROM native_templates WHERE enabled=1 AND id=?',id)
     check(t&&(minecraftServer(t)||customJar(t)&&args.custom===true),'Choose an available Minecraft profile.')
   }else{
     permitted(enabled)
     const j=job(id),s=findServer(id)
     notFound(j&&s&&(s.uid===u.id||u.role==='Owner'))
     if(action==='start'||action==='restart'){
       notFound(s.state==='Ready'&&j.phase==='Ready'&&minecraftJob(j))
       check(!maintenance(j),'Node under maintenance.',409)
     }else{
       permitted(u.role==='Owner')
       check((action==='approve'&&j.phase==='Review'||action==='retry'&&j.phase==='Failed')&&
         minecraftServer(JSON.parse(j.plan)),'No Minecraft deployment awaiting confirmation.')
     }
   }
   const now=Date.now()
   for(const [k,record] of confirmations){
     if(record.expires<=now||record.key===key&&record.id===id&&record.action===action)confirmations.delete(k)
   }
   check(confirmations.size<4096,'Try again shortly.',429)
   const value=token(24)
   confirmations.set(digest(value),{uid:u.id,key,id,action,expires:now+60000})
   return {value}
 }
 function requireConfirmation(u,key,action,id,args){
   const hash=typeof args.consent==='string'&&/^[a-f0-9]{48}$/.test(args.consent)?digest(args.consent):null
   const grant=confirmations.get(hash)
   check(grant&&grant.key===key&&grant.uid===u.id&&grant.action===action&&grant.id===id&&grant.expires>Date.now(),
         'Open this action in the panel and confirm the Minecraft EULA again.',428)
   confirmations.delete(hash)
   audit(u.id,'Minecraft EULA accepted · '+action+' · '+(['request','external'].includes(action)?'egg':'server')+' #'+id)
 }
 function plan(id,eula,target,owner=false,actor,key,fields={}){
   check(enabled&&!settings().paused&&settings().node,'Native hosting is paused or needs a local node.')
   const t=get('SELECT * FROM native_templates WHERE id=? AND enabled=1',int(id))
   check(t,'Choose an available template.')
   if(customJar(t)&&fields.customMinecraft==='on')t.minecraft=1
   if(minecraftServer(t)){
     check(eula==='on','Read and accept the Minecraft EULA to run this game.')
     requireConfirmation(actor,key,'request',t.id,fields)
   }
   const node=String(target||settings().node)
   check(choices(owner).some(n=>n.id===node),'Choose a connected, available worker.')
   return {...t,placement:node,remote:node!==settings().node}
 }
 function enqueue(sid,template,owner){
   const s=findServer(sid)
   check(s.ram<=512&&s.disk<=8192,'Choose up to 512 GiB of RAM and 8192 GiB of storage.')
   check(template.runtime!=='paper'||s.ram>=2,'Paper requires at least 2 GiB of RAM on this plan.')
   const kit=kits[template.kit]
   if(kit)check(s.ram>=kit.ram&&s.disk>=kit.disk,'This egg requires at least '+kit.ram+' GiB RAM and '+kit.disk+' GiB disk.')
   const phase=owner||settings().auto?'Waiting':'Review'
   run('INSERT INTO native_jobs(sid,phase,plan,updated) VALUES(?,?,?,?)',sid,phase,JSON.stringify(template),Date.now())
   return phase
 }
 function cancel(id){
   const j=job(id)
   if(!j)return
   check(!j.spec&&['Review','Waiting'].includes(j.phase),'Deployment already started. Ask the owner to remove it.')
   setPhase(id,'Cancelled')
 }
 function revoke(uid){
   run('DELETE FROM native_tokens WHERE uid=?',uid)
   if(enabled)run(`UPDATE native_jobs SET close_ssh=1 WHERE phase='Ready'
      AND sid IN (SELECT id FROM servers WHERE uid=?)`,uid)
 }
 function suspendAccount(uid){
   if(!enabled)return
   run(`UPDATE native_jobs SET phase='Suspending',updated=0, error='' WHERE phase='Ready'
      AND sid IN (SELECT id FROM servers WHERE uid=?)`,uid)
 }
 function resumeAccount(uid){
   run(`UPDATE native_jobs SET phase='Ready',updated=?,error='' WHERE phase='Suspended'
      AND sid IN (SELECT id FROM servers WHERE uid=?)`,Date.now(),uid)
 }
 let removal=()=>{}
 function admin(p,user,key){
   permitted(user.role==='Owner'&&enabled)
   if(p.do==='nativeSettings'){
     const n=fleet().find(x=>x.id===p.node)
     check(n&&!paired(n.id),'Choose a local node in Nodes first.')
     check(n.id===settings().node||!get("SELECT 1 FROM native_jobs WHERE spec IS NOT NULL AND phase<>'Retired'"),'Active deployments are pinned to the current VPS.')
     check(!cfg().wings?.enabled||cfg().wings.local!==n.id,'Use separate nodes for legacy deployments.')
     run('UPDATE native_settings SET node=?,auto=?,paused=? WHERE id=1',p.node,+(p.auto==='on'),+(p.paused==='on'))
     audit(user.id,'Updated native deployment settings')
     return '/engine'
   }
   if(p.do==='template'){
     if(p.id&&p.mbps){
       check(run('UPDATE native_templates SET mbps=? WHERE id=?',int(p.mbps,1,10000),int(p.id)).changes,'Unknown template')
     }else if(p.id){
       check(run('UPDATE native_templates SET enabled=1-enabled WHERE id=?',int(p.id)).changes,'Unknown template')
     }else{
       check(templates().length<100,'Template limit reached')
       check(Object.hasOwn(runtimeTypes,p.runtime),'Unknown runtime')
       const paper=p.runtime==='paper',ver=paper?text(p.version,4,10):''
       if(paper)check(/^1\.21\.[0-9]{1,2}$/.test(ver),'Use a Paper 1.21.x version compatible with Java 21.')
       const entry=paper?'server.jar':text(p.entry,1,63)
       const ext=({node:'js',python:'py',jar:'jar',paper:'jar'})[p.runtime]
       check(/^[a-zA-Z0-9_][\w.-]{0,58}\.[a-z]+$/.test(entry)&&entry.endsWith('.'+ext),'Use a plain .'+ext+' filename.')
       const created=installTemplate(text(p.nest,1,40),text(p.name,1,60),p.runtime,entry,paper?25565:int(p.inside,1024,65535),int(p.cpu,10,6400),ver,+(p.restart==='on'),1)
       run('UPDATE native_templates SET mbps=?,minecraft=? WHERE id=?',int(p.mbps||100,1,10000),+(p.runtime==='jar'&&p.minecraft==='on'),created.lastInsertRowid)
     }
     audit(user.id,'Changed native templates')
     return '/templates'
   }
   const id=int(p.id),j=job(id),s=findServer(id)
   notFound(j&&s)
   if(['approve','retry'].includes(p.op)&&minecraftServer(JSON.parse(j.plan)))requireConfirmation(user,key,p.op,id,p)
   if(p.op==='approve'){
     check(j.phase==='Review','Already reviewed.')
     setPhase(id,'Waiting')
   }else if(p.op==='decline'){
     check(['Review','Waiting'].includes(j.phase)&&!j.spec,'Remove an allocated deployment from the node first.')
     setPhase(id,'Declined')
     run("UPDATE servers SET state='Declined' WHERE id=?",id)
   }else if(p.op==='retry'){
     check(j.phase==='Failed','Only failed deployments can be retried.')
     setPhase(id,'Waiting')
   }else{
     check(p.op==='remove'&&j.spec&&['Ready','Suspended','Failed','Removal failed'].includes(j.phase),'Wait for the current task.')
     check(p.confirm===`DELETE ${id}`,'Enter the exact deletion confirmation.')
     run('DELETE FROM native_tokens WHERE sid=?',id)
     setPhase(id,'Removing')
     removal(s)
   }
   audit(user.id,'Native server #'+id+' · '+p.op)
   return '/queue'
 }


 function reserve(id){
   const s=findServer(id),j=job(id),plan=JSON.parse(j.plan)
   check(s?.state==='Queued'&&j.phase==='Waiting','Request already processed.')
   check(byId(s.uid)?.active,'Customer account suspended')
   const nodes=fleet(),node=nodes.find(n=>n.id===(j.node||plan.placement||settings().node))
   check(node&&(plan.remote?paired(node.id):node.id===settings().node),'Deployment target unavailable. Check the worker connection.')
   check(!cfg().wings?.enabled||cfg().wings.local!==node.id,'This node is reserved for external deployments.')
   check(node&&node.v[14]!=='On','The native node is missing or undergoing maintenance.')
   if(!j.spec)check(node.v[12]==='Public'||byId(s.uid)?.role==='Owner','This node is private. Ask the host to move this request.')
   if(j.spec){setPhase(id,'Deploying');return JSON.parse(j.spec)}
   const used=NodeKit.usage(node,machines(nodes))
   check(NodeKit.fits(node,used.ram+s.ram*1024,used.disk+s.disk*1024),'Waiting for RAM or storage capacity')
   if(guarded)check(used.ram+s.ram*1024<=Math.min(+node.v[6],plan.remote?Infinity:Number(process.env.NATIVE_RAM_MB||2048))&&
     used.disk+s.disk*1024<=Math.min(+node.v[7],plan.remote?Infinity:Number(process.env.NATIVE_DISK_MB||8192)),'Protected node capacity exceeded. Overcommit is disabled.')
   const free=node.ports.filter(a=>!a.server&&!a.ip.includes(':')&&a.port>=1024&&![2022,2375,2376,3030,8080,9443].includes(a.port)
     &&!node.ports.some(b=>b.server&&b.port===a.port&&(a.ip==='0.0.0.0'||b.ip==='0.0.0.0')))
   const kit=kits[plan.kit],count=kit?.ports.length||1
   const port=free.find(a=>Array.from({length:count},(_,i)=>i).every(i=>free.some(b=>b.ip===a.ip&&b.port===a.port+i)))
   check(port,count===1?'Waiting for a free IPv4 port in Nodes':'Waiting for '+count+' consecutive free IPv4 ports in Nodes')
   const ports=Array.from({length:count},(_,i)=>free.find(b=>b.ip===port.ip&&b.port===port.port+i))
   const spec={key:token(16),...(guarded?{guarded:true,mbps:plan.mbps||100}:{}),...(plan.remote?{peer:node.id}:{}),ip:port.ip,port:port.port,ram:s.ram,disk:s.disk,
    runtime:plan.runtime,entry:plan.entry,inside:plan.inside,cpu:plan.cpu,version:plan.version,
    restart:!!plan.restart,eula:minecraftServer(plan),
    ...(plan.kit==='bedrock'?{nethernet:true,...(isIPv4(port.alias||'')?{advertise:port.alias}:{})}:{}),
    ...(kit?{kit:plan.kit,extra:ports.slice(1).map(a=>a.port)}:{})}
   for(const a of ports)a.server=String(id)
   writeNode(node)
   run('UPDATE native_jobs SET spec=?,node=? WHERE sid=?',JSON.stringify(spec),node.id,id)
   setPhase(id,'Deploying')
   return spec
 }
 let busy=false
 async function tick(){
   if(!enabled||busy)return
   busy=true
   try{
     const pending=get(`SELECT * FROM native_jobs WHERE
       (phase='Suspending' OR (phase='Ready' AND close_ssh=1)) AND updated<? ORDER BY phase DESC,updated LIMIT 1`,Date.now()-1000)
     if(pending){
       const stopping=pending.phase==='Suspending'
       try{
         await rpc(stopping?'suspend':'sftpClose',JSON.parse(pending.spec))
         tx(()=>{
           run('UPDATE native_jobs SET close_ssh=0 WHERE sid=?',pending.sid)
           if(stopping&&job(pending.sid).phase==='Suspending'){
             const s=findServer(pending.sid)
             setPhase(s.id,byId(s.uid)?.active?'Ready':'Suspended')
           }
         })
       }catch{
         run("UPDATE native_jobs SET updated=?,error='Shutdown pending. Check the daemon.' WHERE sid=? AND phase=?",Date.now()+10000,pending.sid,pending.phase)
       }
       return
     }
     const j=get(`SELECT * FROM native_jobs WHERE phase='Removing' OR
      (phase='Waiting' AND ?=0 AND (error='' OR updated<?)) ORDER BY phase='Removing' DESC,sid LIMIT 1`,settings().paused,Date.now()-20000)
     if(!j)return
     const id=j.sid,removing=j.phase==='Removing'
     let spec
     try{spec=removing?JSON.parse(j.spec):tx(()=>reserve(id))}
     catch(e){setPhase(id,'Waiting',e.status?e.message:'Check node capacity.');return}
     try{
       const result=await rpc(removing?'remove':'deploy',spec)
       if(!(removing?result.removed:result.created))throw Error('Unconfirmed')
       tx(()=>{
         if(removing){
           for(const n of fleet()){
             const used=n.ports.filter(a=>a.server===String(id))
             if(used.length){for(const a of used)a.server='';writeNode(n)}
           }
           run("UPDATE servers SET state='Retired',ref=NULL WHERE id=?",id)
           setPhase(id,'Retired')
         }else{
           run("UPDATE servers SET state='Ready',ref=? WHERE id=?",'native-'+spec.key,id)
           setPhase(id,byId(findServer(id).uid)?.active?'Ready':'Suspending')
         }
         audit(findServer(id).uid,'Daemon · server #'+id+(removing?' removed':' provisioned'))
       })
     }catch(e){
       setPhase(id,removing?'Removal failed':'Failed',e instanceof NodeFault?e.message:'Daemon unavailable or timed out. Check the node and retry.')
     }
   }finally{busy=false}
 }
 function start(onRemove){
   removal=onRemove
   if(!enabled)return
   for(const {uid} of all('SELECT id AS uid FROM users WHERE active=0'))suspendAccount(uid)
   run("UPDATE native_jobs SET phase='Waiting',error='' WHERE phase='Deploying'")
   setInterval(()=>tick().catch(e=>console.error('Deployment queue',e.name)),1000).unref()
 }
 async function metrics(s){
   const j=job(s.id)
   check(j?.phase==='Ready','No active server.')
   const r=await rpc('metrics',JSON.parse(j.spec))
   return {status:r.status,raw:{cpu:r.cpu,ram:r.ram,disk:r.disk,rx:r.rx,tx:r.tx,uptime:r.since?Math.max(0,Date.now()-Date.parse(r.since)):0}}
 }
 function maintenance(j){
   const n=fleet().find(v=>v.id===j?.node)
   return !n||n.v[14]==='On'
 }
 async function command(id,line){
   const j=job(id)
   check(j?.phase==='Ready','No active server')
   check(!maintenance(j),'Node under maintenance.',409)
   return rpc('command',JSON.parse(j.spec),{line})
 }
 const allowed=new Set(['traffic','logs','stop','start','restart','kill','command','read','list','delete','write','mkdir','rename','backups','backup','dropBackup','restore','sftp','sftpOpen','sftpClose','issue','revoke','metrics'])
 const reads=new Set(['traffic','logs','read','list','backups','sftp','metrics'])
 const apiOps=new Set(['metrics','start','stop','restart'])
 let pending=0, transfers=0
 async function api(req,path,key,u,origin){
   const m=/^\/api\/native\/([1-9]\d*|node)\/([a-zA-Z]+)$/.exec(path)
   notFound(m)
   const op=m[2],bearer=req.headers.authorization
   const id=m[1]==='node'?0:int(m[1])
   const authorize=()=>{
     if(bearer){
       permitted(id&&apiOps.has(op)&&/^Bearer sx_[a-f0-9]{64}$/.test(bearer))
       const account=get('SELECT uid FROM native_tokens WHERE sid=? AND hash=? AND expires>?',id,digest(bearer.slice(7)),Date.now())
       permitted(account)
       u=byId(account.uid)
     }else{
       permitted(u&&fromSession(key)?.uid===u.id&&byId(u.id)?.pass===u.pass)
       u=byId(u.id)
     }
     permitted(u?.active)
     if(!id){permitted(!bearer&&(op==='consent'||enabled&&u.role==='Owner'&&op==='health'));return null}
     const s=findServer(id)
     notFound(s?.state==='Ready'&&live(id)&&(s.uid===u.id||u.role==='Owner'&&!bearer))
     if(!reads.has(op)&&!['stop','kill','revoke','sftpClose'].includes(op))check(!maintenance(job(id)),'Node under maintenance.',409)
     return s
   }
   const s=authorize()
   check(req.method==='POST'&&(bearer||req.headers.origin===origin)&&/^application\/json(?:;|$)/i.test(req.headers['content-type']||''),'Use JSON POST',403)
   notFound(id?allowed.has(op):op==='health'||op==='consent')
   limit('node:'+u.id,140,60000)
   if(!reads.has(op))limit('changes:'+u.id,35,60000)
   if(['backup','restore'].includes(op))limit('archive:'+id,5,300000)
   if(['start','stop','restart','kill'].includes(op))limit('power:'+id,12,60000)
   const transfer=op==='read'||op==='write'
   check(pending<10&&(!transfer||transfers<2),'Node busy, retry shortly.',429)
   if(transfer)transfers++
   pending++
   try{
     let size=0,chunks=[]
     for await(const part of req){
       size+=part.length
       check(size<=(op==='write'?23*1024*1024:8192),'Request too large',413)
       chunks.push(part)
     }
     let args
     try{args=JSON.parse(Buffer.concat(chunks).toString()||'{}')}catch{check(false,'Invalid JSON.')}
     check(args&&Object.getPrototypeOf(args)===Object.prototype)
     authorize()
     if(id&&op==='sftpOpen')check(!job(id)?.close_ssh,'Wait for the previous session to close.')
     if(!id){
       if(op==='consent')return issueConfirmation(u,key,args)
       const peer=args.worker?String(int(args.worker)):undefined
       if(peer)check(paired(peer)&&peer!==settings().node&&fleet().some(n=>n.id===peer),'Pair this worker first.')
       const result=await rpc('health',null,{},peer)
       check(!guarded||result.protected===true,'Protected node unavailable.',503)
       return result
     }
     const spec=JSON.parse(job(id).spec)
     if((op==='start'||op==='restart')&&minecraftJob(job(id),spec)){
       check(!bearer,'Start Minecraft from the panel to confirm the EULA.',403)
       requireConfirmation(u,key,op,id,args)
       args={}
     }
     if(['delete','dropBackup','restore','kill'].includes(op))check(args.confirm===op,'Confirmation required.')
     if(!reads.has(op))audit(u.id,`Native server #${id} · ${op}`)
     if(op==='issue'||op==='revoke'){
       permitted(u.id===s.uid)
       run('DELETE FROM native_tokens WHERE sid=?',id)
       if(op==='revoke')return {}
       const value='sx_'+token(),expires=Date.now()+30*86400000
       run('INSERT INTO native_tokens VALUES(?,?,?,?)',id,u.id,digest(value),expires)
       return {value,expires}
     }
     const result=await rpc(op,spec,args)
     authorize()
     return result
   }catch(e){
     if(e.status)throw e
     check(false,e instanceof NodeFault?e.message:'Native daemon unavailable. Verify the node and try again.',503)
   }finally{pending--;if(transfer)transfers--}
 }
 return {enabled,guarded,paired,choices,revoke,suspendAccount,resumeAccount,settings,templates,job,live,protect,plan,requireConfirmation,enqueue,cancel,admin,start,metrics,command,api}

}
