import {factors} from './auth.mjs'
import {isIP} from 'node:net'
import {createNative,externalMinecraft,exportEgg,cloudActions,cloudPages} from './native.mjs'
import {createMonitor} from './monitor.mjs'
import {provisioning} from './provisioning.mjs'
import {telemetry} from './telemetry.mjs'
import {rewards} from './rewards.mjs'
import {NodeKit} from './nodekit.mjs'
import {fileURLToPath} from 'node:url'
import http from 'node:http'
import {readFileSync, mkdirSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createHash, randomBytes, scrypt, scryptSync, timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {Legal,Players} from './features.mjs'
import {render, signIn, problem,publicLegal,showGuide} from './views.mjs'
import {defaults, roles, departments, priorities, states, items} from './shared.mjs'

process.umask(0o077)
const port=Number(process.env.PORT||3030)
const base=new URL(process.env.PUBLIC_URL||`http://127.0.0.1:${port}`)
const tls=base.protocol==='https:'
if(base.href!==base.origin+'/'||(!tls && !['http://127.0.0.1:'+port,'http://localhost:'+port].includes(base.origin)))throw Error('Use an HTTPS origin without a path or leave PUBLIC_URL unset')
const favicon=readFileSync(new URL('./public/icon.png',import.meta.url))
const installer=readFileSync(new URL('./get.sh',import.meta.url))
const css=Object.fromEntries(['app','assets','nodes','features','integrations','workspace','native'].map(n=>['/'+n+'.css',readFileSync(new URL('./public/'+n+'.css',import.meta.url))]))
const dir=process.env.DATA_DIR||fileURLToPath(new URL('./data',import.meta.url))
mkdirSync(dir,{recursive:true,mode:0o700})
const db=new DatabaseSync(dir+'/sysactyl.sqlite')
db.exec(`
PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY, settings TEXT);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT COLLATE NOCASE UNIQUE NOT NULL, role TEXT NOT NULL, pass TEXT NOT NULL, active INTEGER DEFAULT 1, credits INTEGER DEFAULT 0 CHECK(credits BETWEEN 0 AND 1000000000), slots INTEGER NOT NULL, ram INTEGER NOT NULL, disk INTEGER NOT NULL, lastDaily TEXT);
CREATE TABLE IF NOT EXISTS infra(id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS preferences(uid INTEGER PRIMARY KEY REFERENCES users, skin TEXT NOT NULL, pattern TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, uid INTEGER REFERENCES users, expires INTEGER, flash TEXT);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users, delta INTEGER, balance INTEGER, reason TEXT, actor INTEGER REFERENCES users, ts INTEGER);
CREATE TABLE IF NOT EXISTS cart(uid INTEGER REFERENCES users, sku TEXT, qty INTEGER CHECK(qty BETWEEN 1 AND 20), PRIMARY KEY(uid,sku));
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users, summary TEXT, total INTEGER, ts INTEGER);
CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY, amount INTEGER, remaining INTEGER, expires INTEGER);
CREATE TABLE IF NOT EXISTS redemptions(uid INTEGER REFERENCES users, code TEXT REFERENCES codes, PRIMARY KEY(uid,code));
CREATE TABLE IF NOT EXISTS servers(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users, name TEXT, game TEXT, ram INTEGER, disk INTEGER, state TEXT, ref TEXT, ts INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS service_ref ON servers(ref) WHERE state='Ready';
CREATE TABLE IF NOT EXISTS policies(id INTEGER PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS player_records(sid INTEGER PRIMARY KEY REFERENCES servers, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users, subject TEXT, department TEXT, priority TEXT, state TEXT, server INTEGER REFERENCES servers, assignee INTEGER REFERENCES users, updated INTEGER);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, tid INTEGER REFERENCES tickets, uid INTEGER REFERENCES users, body TEXT, private INTEGER, ts INTEGER);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users, info TEXT, ts INTEGER);
`)
const get=(sql,...a)=>db.prepare(sql).get(...a)
const run=(sql,...a)=>db.prepare(sql).run(...a)
const all=(sql,...a)=>db.prepare(sql).all(...a)
const nativeEnabled=process.env.SYSACTYL_NATIVE==='1'
const protectedHost=process.env.SYSACTYL_HOST_GUARD==='1'
if(protectedHost&&(!nativeEnabled||!tls))throw Error('The public host requires HTTPS and native hosting.')
const auth=factors({db,get,run,check,required:protectedHost,config:process.env.SYSACTYL_MFA_KEY})
const cloudEnabled=nativeEnabled?process.env.SYSACTYL_CLOUD==='1':process.env.SYSACTYL_CLOUD!=='0'
const cfg=()=>({...defaults,...JSON.parse(get('SELECT settings FROM config WHERE id=1')?.settings||'{}'),cloud:cloudEnabled,native:nativeEnabled,...(cloudEnabled?{}:{starting:0,store:false})})
const token=(n=32)=>randomBytes(n).toString('hex')
const digest=s=>createHash('sha256').update(s).digest('hex')
const hash=promisify(scrypt)
const params={N:32768,r:8,p:1,maxmem:64*1024*1024}
const dummy=token(16)+':'+token()
const byId=id=>get('SELECT * FROM users WHERE id=?',id)
const isTeam=u=>u.role!=='Customer'
const change=(id,amount,reason,actor)=>{
 const before=byId(id).credits
 check(Number.isSafeInteger(amount)&&amount+before>=0&&amount+before<=1e9,'Balance would be outside the allowed range.')
 run('UPDATE users SET credits=credits+? WHERE id=?',amount,id)
 run('INSERT INTO ledger(uid,delta,balance,reason,actor,ts) VALUES(?,?,?,?,?,?)',id,amount,before+amount,reason,actor,Date.now())
}
function create(name,role,pass,c){
 check(!get('SELECT id FROM users WHERE name=?',name),'Choose another username.')
 const id=run('INSERT INTO users(name,role,pass,slots,ram,disk) VALUES(?,?,?,?,?,?)',name,role,pass,c.freeSlots,c.freeRam,c.freeDisk).lastInsertRowid
 if(c.starting)change(id,c.starting,'Welcome credits',id)
 return id
}
const tx=fn=>{
 db.exec('BEGIN IMMEDIATE')
 try{let v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}
}
function initOwner(){
 const pass=token(15),salt=token(16)
 const encoded=salt+':'+scryptSync(pass,salt,32,params).toString('hex')
 tx(()=>{
   const owner=get("SELECT id FROM users WHERE role='Owner'")
   if(owner){
     run('DELETE FROM sessions WHERE uid=?',owner.id)
     run('DELETE FROM auth_factors WHERE uid=?',owner.id)
     if(get("SELECT 1 FROM sqlite_master WHERE name='native_tokens'"))run('DELETE FROM native_tokens WHERE uid=?',owner.id)
     run('UPDATE users SET pass=? WHERE id=?',encoded,owner.id)
   }else create('owner','Owner',encoded,cfg())
 })
 console.log('Owner login: owner\nInitial password: '+pass+'\nChange it in Account after signing in.')
}
if(process.argv[2]==='reset-owner'){initOwner();process.exit(0)}
if(!get('SELECT id FROM users LIMIT 1')){
 if(protectedHost&&process.argv[2]!=='setup')throw Error('Run the interactive installer first. No owner account is configured.')
 initOwner()
}
if(process.argv[2]==='setup')process.exit(0)
class InputError extends Error{constructor(message,status=400){super(message);this.status=status}}
function check(ok,msg='Invalid form values.',status=400){if(!ok)throw new InputError(msg,status)}
const notFound=ok=>check(ok,'Page unavailable.',404)
const permitted=ok=>check(ok,'Access denied.',403)
const text=(s,min=1,max=128)=>{
 s=s?.trim()||''
 check(s.length>=min&&s.length<=max&&!s.includes('\0'),`Enter between ${min} and ${max} characters.`)
 return s
}
const choice=(v,list)=>{check(list.includes(v));return v}
const int=(s,min=1,max=1e6)=>{
 check(/^\d+$/.test(s)&&Number.isSafeInteger(+s)&&+s>=min&&+s<=max,`Use a whole number from ${min} to ${max}.`)
 return +s
}
const userName=s=>{check(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,29}$/.test(s||''),'Use 3–30 letters, digits, dots, dashes or underscores.');return s}
const codeValue=s=>{const v=text(s,3,32).toUpperCase();check(/^[A-Z0-9-]+$/.test(v),'Use letters, numbers and dashes in a code.');return v}
function capacity(u){
 const used=get("SELECT count(*) AS slots,coalesce(sum(ram),0) AS ram,coalesce(sum(disk),0) AS disk FROM servers WHERE uid=? AND state IN ('Queued','Ready')",u.id)
 return {slots:u.slots-used.slots,ram:u.ram-used.ram,disk:u.disk-used.disk}
}
const cartFor=(uid,c)=>{
 const lines=all('SELECT * FROM cart WHERE uid=? ORDER BY sku',uid).map(x=>({...x,name:items[x.sku][0],cost:x.qty*c[x.sku]}))
 return {lines,total:lines.reduce((a,b)=>a+b.cost,0),key:digest(JSON.stringify(lines))}
}
function fleet(){
 return all('SELECT body FROM infra ORDER BY id').map(r=>JSON.parse(r.body))
}
function machines(nodes){
 const ownerOf=new Map()
 for(const n of nodes)for(const a of n.ports)if(a.server)ownerOf.set(a.server,n.id)
 return all("SELECT s.id,s.name,s.ram,s.disk,u.name owner FROM servers s JOIN users u ON u.id=s.uid WHERE s.state='Ready' OR (s.state='Queued' AND (EXISTS(SELECT 1 FROM wings_jobs j WHERE j.sid=s.id AND j.port IS NOT NULL) OR EXISTS(SELECT 1 FROM native_jobs j WHERE j.sid=s.id AND j.spec IS NOT NULL)))").map(row=>({...row,id:String(row.id),node:ownerOf.get(String(row.id))}))
}
function writeNode(node){
 run('UPDATE infra SET body=? WHERE id=?',JSON.stringify(node),+node.id)
}


const lawState=()=>JSON.parse(get('SELECT body FROM policies WHERE id=1')?.body||'{}')
const directory=id=>JSON.parse(get('SELECT body FROM player_records WHERE sid=?',id)?.body||'null')||Players.empty()
const writeDirectory=(id,data)=>run('INSERT OR REPLACE INTO player_records VALUES(?,?)',id,JSON.stringify(data))
// Command access is opt-in per external server and per local server assignment.
// Only use a trusted operator-supplied URL. Never accept a destination from a player form.
const bridge=(s,c)=>native.live(s.id)||!!(process.env.REMOTE_PLAYER_KEY&&c.panel&&process.env.REMOTE_PLAYER_URL===c.panel&&/^https:\/\/[^/]+$/.test(c.panel)
 &&(process.env.REMOTE_PLAYER_BINDINGS||'').split(',').includes(`${s.id}=${s.ref}`))
const assigned=(id,uid)=>{
 const server=get("SELECT * FROM servers WHERE id=? AND uid=? AND state='Ready'",id,uid)
 notFound(server)
 return server
}
async function dispatchPlayer(u,p,key){
 const id=int(p.serverId)
 limit('command:'+id+':'+u.id,10,60000)
 const task=tx(()=>{
   const current=byId(u.id),server=assigned(id,u.id),c=cfg()
   permitted(fromSession(key)&&current.active&&current.pass===u.pass&&bridge(server,c))
   const state=directory(id)
   check(state.pending&&!state.pending.sent&&String(state.rev)===p.rev,'Refresh your review first.')
   // Commit a send marker first, including on timeouts. Never retry a command automatically.
   state.pending.sent=true
   state.rev++
   writeDirectory(id,state)
   run('INSERT INTO audit(uid,info,ts) VALUES(?,?,?)',u.id,`Console dispatch requested · #${id} · ${state.pending.kind}`,Date.now())
   return {local:native.live(id),url:`${c.panel}/api/client/servers/${server.ref}/command`,command:state.pending.command}
 })
 let status='Delivery uncertain. Check the game console before taking further action.'
 try{
  if(task.local){
   await native.command(id,task.command)
   status='Sent to the native server. Check the console for the result.'
  }else{
  const response=await fetch(task.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{
   'Authorization':`Bearer ${process.env.REMOTE_PLAYER_KEY}`,'Content-Type':'application/json',Accept:'application/json'
  },body:JSON.stringify({command:task.command})})
  if(response.status===204)status='Command accepted by the panel. Check the game console for its result.'
  else status='Unexpected response from the panel. Verify the console and the connection settings.'
  await response.body?.cancel()
  }
 }catch{}
 run('UPDATE sessions SET flash=? WHERE key=?',status,key)
 return `/servers/${id}/players`
}


function action(u,p,c,key,encoded){
 const a=p.do,uid=u.id,now=Date.now(),owner=u.role==='Owner',team=isTeam(u)
 const audit=msg=>run('INSERT INTO audit(uid,info,ts) VALUES(?,?,?)',uid,msg,now)
 const done=(url,msg)=>{run('UPDATE sessions SET flash=? WHERE key=?',msg,key);return url}




 if(['nativeSettings','nativeJob','template'].includes(a))return done(native.admin(p,u,key),'Native settings or deployment updated.')
 if(a==='linkStart'){
   earn.start(u,key)
   return done('/earn','Task opened for 30 minutes. Follow the link below and return in this browser.')
 }
 if(a==='liveDisconnect'){
   const id=int(p.serverId);assigned(id,u.id)
   live.remove(id)
   return done(`/servers/${id}/players`,'Feed key revoked. Manual roster enabled.')
 }
 if(['wingsSave','wingsUser','wingsRetry','earnConfig','creditReview'].includes(a)){
   permitted(owner)
   if(a==='wingsSave'){check(!native.enabled||!p.local||(p.local!==native.settings().node&&!native.paired(p.local)),'Use a separate node for legacy deployments.');wings.save(p,c)}
   if(a==='wingsUser')wings.map(p)
   if(a==='wingsRetry'){
     const j=wings.job(int(p.id))
     if(j&&!j.port&&p.reset!=='yes'&&externalMinecraft(p.latest==='yes'?c.wings:JSON.parse(j.profile)))
       native.requireConfirmation(u,key,'externalRetry',j.sid,p)
     wings.retry(p)
   }
   if(a==='earnConfig')earn.configure(p,c)
   if(a==='creditReview')earn.review(int(p.id))
   audit(({wingsSave:'Updated provisioning',wingsUser:'Updated account mapping',wingsRetry:'Reviewed deployment',earnConfig:'Updated reward settings',creditReview:'Released verified reward'})[a]+(p.id?' #'+String(p.id).slice(0,12):''))
   if(a==='wingsUser')return done('/user/'+p.id,'Remote account mapping saved.')
   return done(a.startsWith('wings')?'/automation':'/campaigns',a.endsWith('Retry')?'Deployment review saved.':'Changes saved.')
 }

 if(a==='legal'){
   permitted(owner)
   const state=lawState()
   choice(p.type,['identity','restore','draft','previous','publish'])
   let msg
   try{msg=Legal.publish(state,p)}catch(err){check(false,err.message)}
   run('INSERT OR REPLACE INTO policies VALUES(1,?)',JSON.stringify(state))
   const doc=p.type==='identity'?'profile':p.doc
   audit(`Policies · ${doc} · ${p.type}`)
   return done('/policies/'+doc,msg)
 }
 if(a==='player'){
   const id=int(p.serverId)
   assigned(id,uid)
   const {state,feed}=live.read(id)
   check(!feed||p.op!=='import','Disconnect live stats before replacing the roster.')
   check(!feed||feed.fresh||!['prepare'].includes(p.op),'Wait for a fresh snapshot.')
   let msg
   try{msg=Players.mutate(state,p)}catch(err){check(false,err.message)}
   writeDirectory(id,live.compact(state,id))
   audit(`Server #${id} · players · ${p.op}`)
   return done(`/servers/${id}/players`,msg)
 }


 if(a==='appearance'){
   const settings=NodeKit.style(p)
   run('INSERT OR REPLACE INTO preferences VALUES(?,?,?)',uid,settings.skin,settings.pattern)
   return done('/appearance','Appearance saved to your account.')
 }
 if(['mfaStart','mfaConfirm','mfaDisable'].includes(a)){
   if(a==='mfaStart'){
     auth.begin(uid,key)
     return done('/account','Enter the setup key in your authenticator and confirm within 10 minutes.')
   }
   if(a==='mfaConfirm')auth.confirm(uid,key,p.code)
   else{
     permitted(!auth.mandatory(u)&&auth.enabled(uid))
     auth.verify(uid,p.code)
     run('DELETE FROM auth_factors WHERE uid=?',uid)
   }
   run('DELETE FROM sessions WHERE uid=? AND key<>?',uid,key)
   native.revoke(uid)
   audit(a==='mfaConfirm'?'Enabled two-step sign-in':'Disabled two-step sign-in')
   return done('/account','Sign-in settings updated. Other sessions and API keys were revoked.')
 }
 if(a==='password'){
   check(encoded)
   run('UPDATE users SET pass=? WHERE id=?',encoded,uid)
   run('DELETE FROM sessions WHERE uid=? AND key<>?',uid,key)
   native.revoke(uid)
   audit('Changed own password')
   return done('/account','Password updated. Other sessions signed out.')
 }
 if(a==='daily'){
   let date=new Date(now).toISOString().slice(0,10)
   check(c.daily>0&&date!==u.lastDaily,'Daily reward unavailable. The next day starts at midnight UTC.')
   run('UPDATE users SET lastDaily=? WHERE id=?',date,uid)
   change(uid,c.daily,'Daily reward',uid)
   return done('/wallet',`Added ${c.daily} credits.`)
 }
 if(a==='redeem'){
   const code=codeValue(p.code)
   const record=get('SELECT * FROM codes WHERE code=? AND expires>? AND remaining>0',code,now)
   check(record&&!get('SELECT * FROM redemptions WHERE uid=? AND code=?',uid,code),'Code unavailable or already used.')
   run('INSERT INTO redemptions VALUES(?,?)',uid,code)
   run('UPDATE codes SET remaining=remaining-1 WHERE code=?',code)
   change(uid,record.amount,'Voucher redeemed',uid)
   return done('/wallet',`Added ${record.amount} credits.`)
 }
 if(a==='cart'){
   const sku=choice(p.sku,Object.keys(items)),qty=int(p.qty,0,20)
   if(qty){
     check(c.store,'Store paused.')
     run('INSERT INTO cart VALUES(?,?,?) ON CONFLICT(uid,sku) DO UPDATE SET qty=excluded.qty',uid,sku,qty)
   }else run('DELETE FROM cart WHERE uid=? AND sku=?',uid,sku)
   return done('/cart','Cart updated.')
 }
 if(a==='purchase'){
   const {lines,total,key:version}=cartFor(uid,c)
   check(c.store&&lines.length&&version===p.version,'Cart or prices changed. Review the cart again.')
   check(u.credits>=total,'You need more credits.')
   const inc={slot:0,ram:0,disk:0}
   for(let line of lines)inc[line.sku]=line.qty*items[line.sku][2]
   check(u.slots+inc.slot<=10000&&u.ram+inc.ram<=100000&&u.disk+inc.disk<=1000000,'This order exceeds account limits.')
   const order=run('INSERT INTO orders(uid,summary,total,ts) VALUES(?,?,?,?)',uid,lines.map(x=>`${x.qty} × ${x.name}`).join(', '),total,now).lastInsertRowid
   change(uid,-total,'Order #'+order,uid)
   run('UPDATE users SET slots=slots+?,ram=ram+?,disk=disk+? WHERE id=?',inc.slot,inc.ram,inc.disk,uid)
   run('DELETE FROM cart WHERE uid=?',uid)
   return done('/orders','Order #'+order+' complete. Resources are available to request a server.')
 }
 if(a==='request'){
   const free=capacity(u),ram=int(p.ram),disk=int(p.disk),name=text(p.name,1,50)
   check(c.queue,'New requests are paused.')
   check(free.slots&&ram<=free.ram&&disk<=free.disk,'Not enough available resources.')
   check(!get("SELECT id FROM servers WHERE uid=? AND name=? COLLATE NOCASE AND state IN ('Queued','Ready')",uid,name),'Choose another server name.')
   const local=p.mode==='native'
   const template=local?native.plan(p.template,p.eula,p.node,owner,u,key,p):null
   const auto=p.mode==='auto'
   check(local||!native.enabled||c.panel,'Choose a native server template.')
   if(auto){
     check(wings.ready(),'This plan is paused.')
     if(externalMinecraft(c.wings))native.requireConfirmation(u,key,'external',c.wings.egg,p)
   }
   const id=run("INSERT INTO servers(uid,name,game,ram,disk,state,ts) VALUES(?,?,?,?,?,'Queued',?)",uid,name,local?template.name:auto?c.wings.name:text(p.game,1,70),ram,disk,now).lastInsertRowid
   if(local){
     const phase=native.enqueue(id,template,owner)
     audit('Native server #'+id+' requested · '+template.name)
     return done('/servers/'+id,phase==='Review'?'Waiting for host approval. Resources are reserved.':'Queued for deployment on the selected node.')
   }
   if(auto){wings.enqueue(id);return done('/servers/'+id,'Provisioning queued. Your resources are reserved.')}
   return done('/servers/'+id,'Request queued. Resources are reserved until staff review.')
 }
 if(a==='cancel'){
   let id=int(p.id)
   notFound(get("SELECT id FROM servers WHERE id=? AND uid=? AND state='Queued'",id,uid))
   native.cancel(id)
   wings.manual(id)
   check(run("UPDATE servers SET state='Cancelled' WHERE id=? AND uid=? AND state='Queued'",id,uid).changes,'This request is no longer pending.')
   return done('/servers','Request cancelled. Resources released.')
 }
 if(a==='open'){
   check(c.tickets,'New tickets are paused.')
   check(get("SELECT count(*) AS n FROM tickets WHERE uid=? AND state<>'Closed'",uid).n<c.ticketLimit,'Open ticket limit reached.')
   const server=p.server?int(p.server):null
   if(server)permitted(get('SELECT id FROM servers WHERE uid=? AND id=?',uid,server))
   const tid=run('INSERT INTO tickets(uid,subject,department,priority,state,server,updated) VALUES(?,?,?,?,?,?,?)',uid,text(p.subject,1,110),choice(p.department,departments),choice(p.priority,priorities),states[0],server,now).lastInsertRowid
   run('INSERT INTO messages(tid,uid,body,private,ts) VALUES(?,?,?,0,?)',tid,uid,text(p.body,1,4000),now)
   return done('/ticket/'+tid,'Ticket created.')
 }
 if(['reply','close','reopen','assign'].includes(a)){
   const tid=int(p.id),t=get('SELECT * FROM tickets WHERE id=?',tid)
   notFound(t&&(team||t.uid===uid))
   let state=t.state,msg='Ticket updated.'
   if(a==='assign'){
     permitted(team)
     const who=p.assignee?int(p.assignee):null
     if(who)check(byId(who)?.active&&isTeam(byId(who)))
     run('UPDATE tickets SET assignee=?,department=?,priority=? WHERE id=?',who,choice(p.department,departments),choice(p.priority,priorities),tid)
     if(state===states[0]&&who)state=states[1]
     audit('Routed ticket #'+tid)
   }else if(a==='reply'){
     check(t.state!=='Closed','Reopen this ticket before replying.')
     const note=p.note==='yes'
     permitted(!note||team)
     run('INSERT INTO messages(tid,uid,body,private,ts) VALUES(?,?,?,?,?)',tid,uid,text(p.body,1,4000),+note,now)
     if(!note)state=team?states[2]:states[0]
     msg=note?'Staff note saved.':'Reply sent.'
   }else if(a==='close'){state='Closed';msg='Ticket closed.'}
   else {
     permitted(team||c.reopen)
     check(state==='Closed')
     if(!team)check(get("SELECT count(*) AS n FROM tickets WHERE uid=? AND state<>'Closed'",uid).n<c.ticketLimit,'Open ticket limit reached.')
     state=states[0];msg='Ticket reopened.'
   }
   run('UPDATE tickets SET state=?,updated=? WHERE id=?',state,now,tid)
   return done('/ticket/'+tid,msg)
 }
 permitted(owner)
 if(NodeKit.operations.includes(a)){
   native.protect(p)
   wings.protectNode(p)
   const nodes=fleet(),servers=machines(nodes)
   const next=a==='nodeCreate'?String(run("INSERT INTO infra(body) VALUES('{}')").lastInsertRowid):''
   const result=NodeKit.change(nodes,servers,p,next)
   if(a==='nodeDelete')run('DELETE FROM infra WHERE id=?',+p.id)
   else writeNode(nodes.find(n=>n.id===result.id))
   audit('Node #'+(result.id||p.id)+' · '+result.message)
   return done(result.id?'/nodes/'+result.id+'/'+result.tab.toLowerCase():'/nodes',result.message)
 }
 if(a==='fulfill'){
   const id=int(p.id),v=get('SELECT * FROM servers WHERE id=?',id)
   notFound(v)
   check(!native.job(id),'Use the native deployment controls for this server.')
   const state=choice(p.state,['Ready','Declined','Retired'])
   check(v.state==='Queued'&&state!=='Retired'||v.state==='Ready'&&state==='Retired','Request already processed.')
   if(state==='Retired'){
     check(!wings.job(id)||p.confirm===v.ref,'Verify the remote server is removed before retiring the local link.')
     monitor.forget(v)
     live.remove(id)
   }else wings.manual(id)
   let ref=null
   if(state==='Ready'){
     check(c.panel&&/^[a-f0-9]{8}$/i.test(p.ref||''),'Set the panel URL and enter an eight-character external server ID.')
     ref=p.ref.toLowerCase()
     check(!get("SELECT id FROM servers WHERE state='Ready' AND ref=?",ref),'That server is already assigned.')
   }
   run('UPDATE servers SET ref=?,state=? WHERE id=?',ref,state,id)
   if(state==='Retired')for(const n of fleet()){
     const used=n.ports.filter(a=>a.server===String(id))
     if(used.length){for(const a of used)a.server='';writeNode(n)}
   }
   audit('Server #'+id+' · '+state)
   return done('/queue','Server #'+id+' · '+state)
 }
 if(a==='reset'){
   const target=byId(int(p.id))
   notFound(target)
   permitted(target.id!==u.id&&target.role!=='Owner'&&!!encoded)
   run('UPDATE users SET pass=? WHERE id=?',encoded,target.id)
   run('DELETE FROM sessions WHERE uid=?',target.id)
   native.revoke(target.id)
   if(p.clearFactor==='on')run('DELETE FROM auth_factors WHERE uid=?',target.id)
   audit('Reset password for '+target.name+(p.clearFactor==='on'?' and cleared authenticator':''))
   return done('/user/'+target.id,'Password reset. All sessions for this account were closed.')
 }
 if(a==='adjust'){
   const target=byId(int(p.id)),reason=text(p.reason,1,140)
   notFound(target)
   check(target.credits===int(p.before,0,1e9),'Balance changed. Reload before adjusting.')
   const kind=choice(p.kind,['Add','Set','Deduct']),n=int(p.amount,kind==='Set'?0:1)
   const delta=kind==='Set'?n-target.credits:kind==='Deduct'?-n:n
   check(delta!==0,'Balance already set.')
   change(target.id,delta,reason,uid);audit(`${kind} · ${target.name} · ${target.credits} to ${target.credits+delta}`)
   return done('/user/'+target.id,'New balance · '+(target.credits+delta)+' credits.')
 }
 if(a==='manage'){
   const target=byId(int(p.id));notFound(target)
   const free=capacity(target),ram=int(p.ram,0,100000),disk=int(p.disk,0),slots=int(p.slots,0,10000)
   check(ram>=target.ram-free.ram&&disk>=target.disk-free.disk&&slots>=target.slots-free.slots,'Resources are already reserved.')
   let role=target.id===uid?'Owner':choice(p.role,roles.slice(0,2)),active=target.id===uid?1:+(p.active==='on')
   run('UPDATE users SET role=?, active=?, ram=?, disk=?, slots=? WHERE id=?',role,active,ram,disk,slots,target.id)
   if(!active||role!==target.role){
     run('DELETE FROM sessions WHERE uid=?',target.id)
     native.revoke(target.id)
   }
   if(!active)native.suspendAccount(target.id)
   else if(!target.active)native.resumeAccount(target.id)
   if(role==='Customer'||!active)run('UPDATE tickets SET assignee=NULL WHERE assignee=?',target.id)
   audit(`Updated ${target.name} · ${role} · ${active?'active':'suspended'} · ${ram} GB memory · ${disk} GB storage · ${slots} slots`)
   return done('/user/'+target.id,'Account updated.')
 }
 if(a==='create'){
   const id=create(userName(p.name),choice(p.role,roles.slice(0,2)),encoded,c)
   audit('Created '+p.role+' · '+p.name)
   return done('/user/'+id,'Account created. Ask them to change their password on first login.')
 }
 if(a==='code'){
   const code=codeValue(p.code)
   check(!get('SELECT * FROM codes WHERE code=?',code),'Code already exists.')
   run('INSERT INTO codes VALUES(?,?,?,?)',code,int(p.amount),int(p.count),now+int(p.days,1,365)*86400000)
   audit('Created voucher');return done('/vouchers','Voucher created.')
 }
 if(a==='disable'){
   run('UPDATE codes SET remaining=0 WHERE code=?',codeValue(p.code))
   audit('Disabled voucher');return done('/vouchers','Voucher disabled.')
 }
 if(a==='config'){
   const group=choice(p.group,['policy','prices','hosting','desk'])
   for(let key of {policy:['signup'],prices:['store'],hosting:['queue'],desk:['tickets','reopen']}[group])c[key]=p[key]==='on'
   if(group==='policy'){c.brand=text(p.brand,1,30);c.message=text(p.message,0,300)}
   if(group==='prices')for(let k of ['starting','daily','slot','ram','disk'])c[k]=int(p[k],0)
   if(group==='desk')c.ticketLimit=int(p.ticketLimit,1,100)
   if(group==='hosting'){
     for(let k of ['freeRam','freeDisk','freeSlots'])c[k]=int(p[k],0,10000)
     c.uptime=text(p.uptime,1,65)
     check(!p.panel||/^https:\/\/[a-z0-9.-]+(:[0-9]{1,5})?\/?$/i.test(p.panel)&&URL.canParse(p.panel),'Use an HTTPS panel URL without a path.')
     const origin=p.panel?new URL(p.panel).origin:''
     check(origin===c.panel||!get("SELECT 1 FROM wings_jobs j JOIN servers s ON j.sid=s.id WHERE s.state IN ('Queued','Ready')"),'Resolve active automated deployments before changing the panel origin.')
     c.panel=origin
   }
   run('INSERT OR REPLACE INTO config VALUES(1,?)',JSON.stringify(c));audit('Updated settings · '+group)
   return done('/'+group,'Settings saved.')
 }
 notFound(false)
}


// Keep session tokens out of the database. Request origins must match the configured public origin.
const cname=tls?'__Host-sysactyl':'sysactyl'
const cookie=(value,age)=>`${cname}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${tls?'; Secure':''}`
const attempts=new Map()
function address(req){
 const raw=process.env.SYSACTYL_TRUST_PROXY==='1'
   ? String(req.headers['x-forwarded-for']||'').split(',').at(-1).trim()
   : req.socket.remoteAddress
 return isIP(raw)?raw:'direct'
}
setInterval(()=>{
 const now=Date.now()
 run('DELETE FROM sessions WHERE expires<?',now)
 for(const [k,v] of attempts)if(v.end<now)attempts.delete(k)
},60000).unref()
function limit(k,max,ms){
 let v=attempts.get(k)
 if(!v||v.end<Date.now()){
   check(v||attempts.size<30000,'Busy. Retry shortly.',429)
   attempts.set(k,v={n:0,end:Date.now()+ms})
 }
 check(++v.n<=max,'Too many attempts. Try again in a few minutes.',429)
}
let running=0
async function secret(pass,existing){
 check(pass?.length>=12&&pass.length<=128,'Use a password of 12–128 characters.')
 check(running<4,'Sign in is busy. Try again shortly.',429)
 const [salt,prior]=(existing||token(16)).split(':')
 running++
 try{
   const value=await hash(pass,salt,32,params)
   if(existing)check(timingSafeEqual(value,Buffer.from(prior,'hex')),'Check your username and password.',401)
   return salt+':'+value.toString('hex')
 }finally{running--}
}
async function body(req){
 let chunks=[],size=0
 for await(let chunk of req){
   size+=chunk.length
   check(size<=196608,'Form too large.',413)
   chunks.push(chunk)
 }
 return Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))
}
const fromSession=key=>get('SELECT * FROM sessions WHERE key=? AND expires>?',key,Date.now())


const shared={notFound,db,run,get,all,tx,cfg,byId,change,check,permitted,int,text,token,digest,limit,fromSession,fleet,machines,writeNode,assigned,directory}
const wings=provisioning(shared),live=telemetry(shared),earn=rewards(shared)
const native=createNative(shared,{host:base.hostname})
const monitor=createMonitor({dir,cfg,wings,native})
const scripts=Object.fromEntries(['motion','graphs','native'].map(name=>['/'+name+'.js',readFileSync(new URL('./public/'+name+'.js',import.meta.url))]))
const plugin=readFileSync(new URL('./paper/SysactylLive.jar',import.meta.url))
const refreshJS=readFileSync(new URL('./public/roster.js',import.meta.url))
async function jsonBody(req){
 check(/^application\/json(?:;|$)/i.test(req.headers['content-type']||''),'JSON required.',415)
 let size=0,parts=[]
 for await(const chunk of req){
   size+=chunk.length;check(size<=196608,'Request too large.',413)
   parts.push(chunk)
 }
 let value
 try{value=JSON.parse(Buffer.concat(parts).toString())}catch{}
 check(value&&typeof value==='object'&&!Array.isArray(value),'Invalid JSON.')
 return value
}
wings.start()
native.start(s=>{monitor.forget(s);live.remove(s.id)})

async function metrics(path,url,key,u){
  permitted(u?.active)
  const parts=/^\/api\/metrics\/(panel|servers\/([1-9]\d*))$/.exec(path)
  notFound(parts)
  const minutes=Number(url.searchParams.get('minutes')||5)
  check([1,5,15,60].includes(minutes))
  limit('charts:'+u.id,120,60000)
  if(parts[1]==='panel'){
    permitted(u.role==='Owner')
    return monitor.app(minutes)
  }
  const id=int(parts[2])
  const authorized=()=>{
    const session=fromSession(key),current=byId(u.id)
    permitted(session?.uid===u.id&&current?.active)
    const row=get("SELECT * FROM servers WHERE id=? AND state='Ready'",id)
    notFound(row&&(row.uid===u.id||current.role==='Owner'))
    return row
  }
  const v=authorized(), data=await monitor.game(v,minutes)
  const latest=authorized()
  notFound(latest.uid===v.uid&&latest.ref===v.ref&&(data.error==='unlinked'||monitor.linked(latest)))
  return data
}

const service=http.createServer({maxHeaderSize:16384,headersTimeout:10000,requestTimeout:30000},async(req,res)=>{
 const redirect=where=>{res.writeHead(303,{Location:where});res.end()}
 res.setHeader('Content-Type','text/html; charset=utf-8')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()')
 res.setHeader('Cross-Origin-Opener-Policy','same-origin')
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 if(tls)res.setHeader('Strict-Transport-Security','max-age=31536000')
 // Preserve Origin on same-site form posts. Keep cross-origin referrers private.
 res.setHeader('Referrer-Policy','same-origin')
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; font-src 'self' data:; script-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
 try{
   check(req.headers.host===base.host,'Unexpected hostname.',400)
   if(protectedHost)limit('source:'+address(req),900,60000)
   check(!req.headers['content-encoding']&&Number(req.headers['content-length']||0)<=24*1024**2,'Unsupported or oversized request.',413)
   check(req.url.length<=4096,'Address too long.',414)
   const url=new URL(req.url,base),path=url.pathname
   if(path==='/')res.setHeader('Vary','User-Agent')
   if((path==='/install.sh'||path==='/'&&/^curl\//i.test(req.headers['user-agent']||''))&&['HEAD','GET'].includes(req.method)){
     res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'})
     return res.end(req.method==='GET'?installer:undefined)
   }
   if(Object.hasOwn(scripts,path)&&req.method==='GET'){
     res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'public, max-age=3600'})
     return res.end(scripts[path])
   }
   if(Object.hasOwn(css,path)){res.writeHead(200,{'Content-Type':'text/css','Cache-Control':'public, max-age=3600'});return res.end(css[path])}
   if(path==='/favicon.ico'){res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=86400'});return res.end(favicon)}
   const sessionCookie=(req.headers.cookie||'').split(/;\s*/).find(v=>v.startsWith(cname+'='))
   const key=digest(sessionCookie?.slice(cname.length+1)||''),session=fromSession(key)
   const u=session?byId(session.uid):null,c=cfg()
   const enroll=u?.active&&auth.needs(u)
   if(enroll&&path!=='/action'&&path!=='/account'){
     if(req.method==='GET'&&!path.startsWith('/api/'))return redirect('/account')
     permitted(false)
   }


   if(path.startsWith('/api/native/')){
     res.setHeader('Content-Type','application/json; charset=utf-8')
     try{return res.end(JSON.stringify(await native.api(req,path,key,u,base.origin)))}
     catch(err){
       const known=err instanceof InputError
       res.statusCode=known?err.status:500
       return res.end(JSON.stringify({error:known?err.message:'Native operation unavailable'}))
     }
   }
   if(!cloudEnabled)notFound(!path.startsWith('/rewards/')&&!cloudPages.includes(path.split('/')[1]))
   if(path.startsWith('/api/metrics/')){
     res.setHeader('Content-Type','application/json; charset=utf-8')
     try{
       check(req.method==='GET','Method unavailable.',405)
       const result=await metrics(path,url,key,u)
       return res.end(JSON.stringify(result))
     }catch(err){
       res.statusCode=err instanceof InputError?err.status:500
       return res.end(JSON.stringify({error:'Metrics unavailable'}))
     }
   }
   if(path==='/rewards/lootably'&&req.method==='POST'){
     earn.authorize(req)
     earn.webhook(req,await jsonBody(req))
     res.writeHead(204);return res.end()
   }
   if(req.method==='POST'&&/^\/live\/\d+$/.test(path)){
     const id=int(path.split('/')[2])
     live.verify(id,req)
     live.push(id,req,await jsonBody(req))
     res.writeHead(204);return res.end()
   }
   if(req.method==='GET'&&path==='/rewards/linkvertise'){
     const msg=await earn.redeem(u,key,url)
     run('UPDATE sessions SET flash=? WHERE key=?',msg,key)
     return redirect('/earn')
   }
   if(req.method==='GET'&&path.startsWith('/downloads/egg/')){
     permitted(u?.active&&u.role==='Owner')
     const id=path.slice('/downloads/egg/'.length)
     const template=native.templates().find(t=>String(t.id)===id||t.kit===id)
     notFound(template)
     res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="sysactyl-egg-'+template.id+'.json"'})
     return res.end(JSON.stringify(exportEgg(template),null,2))
   }
   if(req.method==='GET'&&path==='/downloads/SysactylLive.jar'){
     res.writeHead(200,{'Content-Type':'application/java-archive','Content-Disposition':'attachment; filename="SysactylLive.jar"'})
     return res.end(plugin)
   }
   if(req.method==='GET'&&path==='/roster.js'){
     res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'})
     return res.end(refreshJS)
   }

   if(req.method==='POST'){
     permitted(req.headers.origin===base.origin&&/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type']||''))
     const p=await body(req)
     if(enroll)permitted(['mfaStart','mfaConfirm','logout','password'].includes(p.do))
     if(!cloudEnabled)notFound(!cloudActions.includes(p.do)&&!(p.do==='config'&&p.group==='prices'))
     if(path==='/login'||path==='/signup'){
       limit('auth-source:'+address(req),35,300000)
       const name=userName(p.name)
       limit('global',100,60000)
       limit('auth:'+name.toLowerCase(),10,300000)
       let id
       if(path==='/signup'){
         permitted(c.signup)
         limit('signup',25,3600000)
         if(protectedHost)limit('signup-source:'+address(req),4,3600000)
         const pass=await secret(p.password)
         permitted(cfg().signup)
         id=tx(()=>create(name,'Customer',pass,cfg()))
       }else{
         const account=get('SELECT * FROM users WHERE name=?',name)
         await secret(p.password,account?.pass||dummy)
         check(account?.active&&byId(account.id)?.pass===account.pass&&byId(account.id)?.active,'Sign-in unavailable.',401)
         auth.verify(account.id,p.code)
         id=account.id
       }
       const sid=token()
       run('DELETE FROM sessions WHERE key=?',key)
       run('INSERT INTO sessions(key,uid,expires) VALUES(?,?,?)',digest(sid),id,Date.now()+43200000)
       run('DELETE FROM sessions WHERE uid=? AND key IN (SELECT key FROM sessions WHERE uid=? ORDER BY expires DESC, rowid DESC LIMIT -1 OFFSET 8)',id,id)
       res.setHeader('Set-Cookie',cookie(sid,43200))
       attempts.delete('auth:'+name.toLowerCase())
       return redirect('/')
     }
     permitted(u?.active&&path==='/action')
     if(p.do==='logout'){
       run('DELETE FROM sessions WHERE key=?',key)
       res.setHeader('Set-Cookie',cookie('',0));return redirect('/login')
     }
     limit('user:'+u.id,100,60000)


     if(p.do==='liveRotate'){
       const conf=tx(()=>{
         permitted(fromSession(key)&&byId(u.id)?.active)
         return live.rotate(u,p,base.origin)
       })
       res.writeHead(200,{'Content-Type':'text/plain','Content-Disposition':'attachment; filename="settings.properties"'})
       return res.end(conf)
     }
     if(p.do==='loadAds'){
       const msg=await earn.loadAds(req,u,key)
       run('UPDATE sessions SET flash=? WHERE key=?',msg,key)
       return redirect('/earn')
     }

     if(p.do==='player'&&p.op==='send')return redirect(await dispatchPlayer(u,p,key))
     let encoded
     if(['mfaStart','mfaConfirm','mfaDisable'].includes(p.do)){
       limit('factor:'+u.id,10,300000)
       if(p.do!=='mfaConfirm')await secret(p.current,u.pass)
     }
     if(p.do==='password'||p.do==='create'||p.do==='reset'){
       if(p.do==='reset')permitted(u.role==='Owner')
       if(p.do==='password'||p.do==='reset'){limit('pass:'+u.id,10,300000);await secret(p.current,u.pass)}
       else permitted(u.role==='Owner')
       encoded=await secret(p.password)
     }
     return redirect(tx(()=>{
       const fresh=byId(u.id)
       permitted(fromSession(key)?.uid===u.id&&fresh?.active&&fresh.pass===u.pass&&fresh.role===u.role)
       return action(fresh,p,cfg(),key,encoded)
     }))
   }
   check(req.method==='GET','Method unavailable.',405)
   res.setHeader('Content-Security-Policy',res.getHeader('Content-Security-Policy').replace("script-src 'none'","script-src 'self'"))
   if(path==='/guide'||path.startsWith('/guide/')){
     notFound(/^\/guide(?:\/(?:[1-9]|1[0-9]|20))?\/?$/.test(path))
     return res.end(showGuide(path.replace(/\/$/,''),url))
   }
   if(path.startsWith('/legal/')){
     const k=path.slice(7)
     notFound(Legal.valid(k))
     const laws=lawState()
     return res.end(publicLegal(laws,laws.profile||Legal.base(c.brand,base.origin),k))
   }
   if(!u?.active)return res.end(signIn(c,path==='/signup'&&c.signup,auth.available))
   if(['/login','/signup'].includes(path))return redirect('/')
   if(!cloudEnabled&&path==='/')return redirect('/servers')
   const html=render({factor:path==='/account'?auth.state(u,key):null,native,monitor,wings,live,earn,key,lawState,directory,bridge,origin:base.origin,fleet,machines,u,c,path,url,all,get,capacity,cartFor,notFound,permitted,flash:session.flash})
   if(session.flash)run('UPDATE sessions SET flash=NULL WHERE key=?',key)
   res.end(html)
 }catch(err){
   const known=err instanceof InputError||err instanceof NodeKit.Notice
   if(!known)console.error('Request failed',err.code||err.name)
   res.statusCode=known?(err.status||400):500
   res.end(problem(known?err.message:'Request failed. Please try again.'))
 }
})
monitor.attach(service)
service.maxRequestsPerSocket=150
service.maxConnections=512
service.setTimeout(120000)
service.listen(port,process.env.SYSACTYL_CONTAINER==='1'?'0.0.0.0':'127.0.0.1',()=>console.log('Sysactyl ready at '+base.origin))

