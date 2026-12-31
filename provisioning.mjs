// Optional external panel connector. The database is the work queue.
export function provisioning({db,get,run,all,tx,cfg,check,int,text,byId,fleet,machines,writeNode,token}){


 db.exec(`
 CREATE TABLE IF NOT EXISTS wings_users(uid INTEGER PRIMARY KEY REFERENCES users,remote INTEGER UNIQUE NOT NULL,origin TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS wings_jobs(sid INTEGER PRIMARY KEY REFERENCES servers,external TEXT NOT NULL UNIQUE,
 phase TEXT NOT NULL,profile TEXT NOT NULL,remote INTEGER,port TEXT,detail TEXT NOT NULL,due INTEGER,tries INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS wings_next ON wings_jobs(due);`)
 const {REMOTE_APP_URL:origin,REMOTE_APP_KEY:key}=process.env
 const configured=()=>!!(key&&origin&&origin===cfg().panel&&/^https:\/\/[^/]+$/.test(origin))
 const job=id=>get('SELECT * FROM wings_jobs WHERE sid=?',id)
 const binding=id=>get('SELECT * FROM wings_users WHERE uid=? AND origin=?',id,origin||'')
 const profile=()=>cfg().wings
 const endpoint=a=>`${a.ip}|${a.port}`
 const ready=()=>configured()&&profile()?.origin===origin&&profile().enabled
 const update=(id,phase,detail,delay=null)=>run('UPDATE wings_jobs SET phase=?,detail=?,due=? WHERE sid=?',phase,detail,delay===null?null:Date.now()+delay,id)
 let active=0
 function save(p,c){
   if(p.pause==='yes'){
    if(c.wings)c.wings.enabled=false
   }else{
    check(configured(),'Set the application URL and key on the VPS. Match the URL in Free plan & uptime.')
    const local=String(int(p.local))
    check(fleet().some(v=>v.id===local),'Choose a local node.')
    const image=text(p.image,3,250),startup=text(p.startup,1,2000)
    check(/^[a-zA-Z0-9][\w./:@-]+$/.test(image),'Enter an image from your trusted egg.')
    let environment
    try{environment=JSON.parse(text(p.environment,2,12000))}catch{}
    check(environment&&Object.getPrototypeOf(environment)===Object.prototype&&Object.entries(environment).every(([k,v])=>/^[A-Z][A-Z0-9_]*$/.test(k)&&typeof v==='string'&&v.length<=2048),'Enter a JSON object of variable names and string values.')
    c.wings={local,node:int(p.node),egg:int(p.egg),cpu:int(p.cpu,1,10000),name:text(p.name,1,60),image,startup,environment,
     origin,enabled:p.enabled==='on',start:p.start==='on',minecraft:p.minecraft==='on'}
   }
   run('INSERT OR REPLACE INTO config VALUES(1,?)',JSON.stringify(c))
 }
 function map(p){
   const uid=int(p.id)
   check(byId(uid),'Account missing.')
   check(!get("SELECT 1 FROM wings_jobs j JOIN servers s ON s.id=j.sid WHERE s.uid=? AND s.state IN ('Ready','Queued') AND j.remote IS NOT NULL",uid),'An active deployment uses this account.')
   if(p.remove==='yes')run('DELETE FROM wings_users WHERE uid=?',uid)
   else{
    check(configured()&&p.verified==='on','Confirm this account belongs to the customer and connect the external panel first.')
    const remote=int(p.remote)
    check(!get('SELECT uid FROM wings_users WHERE uid<>? AND remote=?',uid,remote),'That account is already linked.')
    run('INSERT INTO wings_users VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET remote=excluded.remote,origin=excluded.origin',uid,remote,origin)
    run(`UPDATE wings_jobs SET due=?,phase='Waiting',tries=0 WHERE remote IS NULL AND sid IN (SELECT id FROM servers WHERE uid=? AND state='Queued')`,Date.now(),uid)
   }
 }
 function enqueue(id){
   check(ready(),'Automatic provisioning is unavailable.')
   run('INSERT INTO wings_jobs(sid,external,phase,profile,detail,due) VALUES(?,?,?,?,?,?)',id,'sys-'+token(15),'Waiting',JSON.stringify(profile()),'Waiting for installation',Date.now())
   wake()
 }
 function locked(id){return !!job(id)?.port}
 function manual(id){
   check(!locked(id),'A deployment is reserved. Inspect it in Provisioning first.')
   run('DELETE FROM wings_jobs WHERE sid=?',id)
 }
 function protectNode(p){
   if(p.do!=='nodeRelease')return
   const item=fleet().find(n=>n.id===p.id)?.ports.find(a=>endpoint(a)===p.portKey)
   const j=item?.server&&job(+item.server)
   check(!j||JSON.parse(j.port||'null')?.key!==p.portKey,'This primary allocation is managed by a deployment.')
 }
 const queued=id=>get("SELECT * FROM servers WHERE id=? AND state='Queued'",id)
 function retry(p){
   const id=int(p.id),j=job(id),s=queued(id)
   check(j&&s&&id!==active,'Wait for the current request to finish.')
   if(p.reset==='yes'){
     check(j.phase==='Review'&&p.confirm===j.external,'Verify there is no remote server and enter the exact external ID.')
     if(j.port){
       const n=fleet().find(n=>n.id===JSON.parse(j.profile).local)
       const a=n?.ports.find(a=>a.server===String(id)&&endpoint(a)===JSON.parse(j.port).key)
       if(a){a.server='';writeNode(n)}
     }
     run('DELETE FROM wings_jobs WHERE sid=?',id)
     return
   }
   if(!j.port&&p.latest==='yes'){
     check(ready()&&s.game===profile().name,'Check your selected template.')
     run('UPDATE wings_jobs SET profile=? WHERE sid=?',JSON.stringify(profile()),id)
   }
   run('UPDATE wings_jobs SET due=?,tries=0,phase=? WHERE sid=?',Date.now(),j.port?'Checking':'Waiting',id)
   wake()
 }
 class Fault extends Error{
   constructor(message,status=0){super(message);this.status=status}
 }
 async function api(path,payload){
   if(!configured())throw new Fault('Check the pinned URL and API key.')
   const res=await fetch(origin+'/api/application'+path,{redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json',Accept:'application/json'},
    method:payload?'POST':'GET',body:payload?JSON.stringify(payload):undefined})
   if(!res.ok){
     await res.body?.cancel()
     throw new Fault(`The external panel returned HTTP ${res.status}. Check permissions, egg variables, allocation and capacity.`,res.status)
   }
   return res.json()
 }
 function localCheck(s,p){
   const n=fleet().find(n=>n.id===p.local)
   if(!n||n.v[14]==='On')throw new Fault('Node missing or in maintenance.')
   const used=machines([n]).filter(x=>x.node===n.id)
   for(const [k,index] of [['ram',6],['disk',7]]){
     const need=1024*(s[k]+used.reduce((sum,v)=>sum+v[k],0))
     if(need>Number(n.v[index])*(1+n.v[index+2]/100))throw new Fault('Local node capacity reached.')
   }
   return n
 }
 async function choose(s,p){
   const user=binding(s.uid)
   if(!user)throw new Fault('Waiting for the owner to link an external user.')
   const customer=(await api('/users/'+user.remote)).attributes
   if(customer?.id!==user.remote||customer.root_admin!==false)throw new Fault('Link a verified non-admin account.')
   const available=new Set(localCheck(s,p).ports.filter(a=>!a.server).map(endpoint))
   if(!available.size)throw new Fault('Add free allocations on this node.')
   for(let page=1;page<=100;page++){
     const list=await api(`/nodes/${p.node}/allocations?per_page=100&page=${page}`)
     const a=list.data.map(x=>x.attributes).find(x=>x.assigned===false&&Number.isSafeInteger(x.id)&&available.has(endpoint(x)))
     if(a)return {key:endpoint(a),allocation:a.id,user:user.remote}
     if(!(page<list.meta?.pagination?.total_pages))break
   }
   throw new Fault('No free IP and port matches the local inventory on that node.')
 }
 function payload(s,p,port,external){
   return {external_id:external,name:s.name,user:port.user,egg:p.egg,docker_image:p.image,
    startup:p.startup,environment:p.environment,start_on_completion:p.start,skip_scripts:false,
    limits:{memory:s.ram*1024,swap:0,disk:s.disk*1024,io:500,cpu:p.cpu},
    feature_limits:{databases:0,allocations:0,backups:0},allocation:{default:port.allocation}}
 }


 function settle(j,s,p,port,data){
   const a=data?.attributes
   if(!a||a.external_id!==j.external||a.user!==port.user||a.node!==p.node||a.egg!==p.egg||a.allocation!==port.allocation||
      !/^[0-9a-f]{8}$/.test(a.identifier||'')||a.limits?.memory!==s.ram*1024||a.limits?.disk!==s.disk*1024)
     return update(s.id,'Review','Remote identity, allocation or limits do not match. Review the remote record.')
   if(a.suspended||['install_failed','suspended','restore_failed'].includes(a.status))return update(s.id,'Review','The remote host reported a failed or suspended server. Check the provider console.')
   if(a.status||![1,true].includes(a.container?.installed)){
     return update(s.id,j.tries>=120?'Review':'Installing','Waiting for the remote host to finish installation.',j.tries>=120?null:15000)
   }
   tx(()=>{
    if(!queued(s.id)||binding(s.uid)?.remote!==a.user||!byId(s.uid)?.active||cfg().panel!==p.origin||
      get("SELECT id FROM servers WHERE ref=? AND state='Ready'",a.identifier)||
      !fleet().find(n=>n.id===p.local)?.ports.some(x=>x.server===String(s.id)&&endpoint(x)===port.key))
       return update(s.id,'Review','Check local account, duplicate console ID or primary allocation.')
    run("UPDATE servers SET ref=?,state='Ready' WHERE id=?",a.identifier,s.id)
    update(s.id,'Ready','Installation complete.')
    run('INSERT INTO audit(uid,info,ts) VALUES(?,?,?)',s.uid,`Remote installation completed for server #${s.id}`,Date.now())
   })
 }
 async function tick(){
   if(active||!ready())return
   const j=get(`SELECT j.* FROM wings_jobs j JOIN servers s ON s.id=j.sid WHERE s.state='Queued' AND j.due<=? ORDER BY j.due,j.sid LIMIT 1`,Date.now())
   if(!j)return
   active=j.sid
   const id=j.sid
   try{
     const s=queued(id),p=JSON.parse(j.profile)
     if(!byId(s.uid).active||p.origin!==origin)throw new Fault('Check account status and panel URL.')
     run('UPDATE wings_jobs SET tries=tries+1 WHERE sid=?',id)
     if(j.port){
       const remote=await api('/servers/external/'+encodeURIComponent(j.external))
       settle(j,s,p,JSON.parse(j.port),remote)
     }else{
       const port=await choose(s,p)
       const claimed=tx(()=>{
         if(!queued(id)||job(id)?.external!==j.external||!ready()||binding(s.uid)?.remote!==port.user||!byId(s.uid).active)return false
         const n=localCheck(s,p),a=n.ports.find(x=>endpoint(x)===port.key&&!x.server)
         if(!a)throw new Fault('Selected allocation is no longer free.')
         a.server=String(id)
         writeNode(n)
         run("UPDATE wings_jobs SET remote=?,port=?,phase='Checking',detail='Creation submitted. Checking the remote record.',due=?,tries=0 WHERE sid=?",port.user,JSON.stringify(port),Date.now()+15000,id)
         return true
       })
       if(!claimed)return
       // Persist the reservation before posting. Never repeat a POST on uncertain delivery.
       const response=await api('/servers',payload(s,p,port,j.external))
       settle({...j,tries:0},s,p,port,response)
     }
   }catch(e){
     const current=job(id)
     if(current?.external===j.external){
       const why=e instanceof Fault?e.message:'Cannot confirm delivery. Check the network and remote service.'
       const stop=current.tries>=6||[401,403,422].includes(e.status)
       update(id,stop?'Review':current.port?'Checking':'Waiting',why,stop?null:Math.min(120000,5000*2**current.tries))
     }
   }finally{active=0}
 }
 const wake=()=>setImmediate(()=>tick().catch(()=>console.error('Provisioning worker unavailable')))
 return {configured,ready,save,map,job,binding,enqueue,locked,manual,retry,protectNode,
  start(){setInterval(wake,3000).unref()}}

}
