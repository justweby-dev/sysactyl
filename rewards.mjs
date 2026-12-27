import { timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'

export function rewards({db,run,get,all,cfg,tx,change,byId,check,permitted,int,token,digest,limit,fromSession}){


 const env=process.env, day=86400000
 db.exec(`
 CREATE TABLE IF NOT EXISTS ad_members(uid INTEGER PRIMARY KEY REFERENCES users, opaque TEXT UNIQUE NOT NULL);
 CREATE TABLE IF NOT EXISTS link_visits(uid INTEGER PRIMARY KEY REFERENCES users, session_key TEXT NOT NULL, issued INTEGER, expires INTEGER, amount INTEGER, campaign TEXT);
 CREATE TABLE IF NOT EXISTS conversions(id INTEGER PRIMARY KEY, provider TEXT NOT NULL, event TEXT NOT NULL,
 uid INTEGER REFERENCES users,amount INTEGER NOT NULL, status TEXT NOT NULL, ts INTEGER, credited INTEGER, UNIQUE(provider,event));
 CREATE INDEX IF NOT EXISTS credit_claims ON conversions(uid,credited);
 `)
 const settings=()=>cfg().earn||{link:false,ads:false,points:10,cooldown:15,cap:500}
 const offers=new Map(),verifying=new Set()
 const linkOK=()=>{
   try{
     const u=new URL(env.LINKVERTISE_URL)
     return !!env.LINKVERTISE_TOKEN&&u.protocol==='https:'&&['linkvertise.com','www.linkvertise.com','linkvertise.net','link-to.net','link-hub.net','direct-link.net','link-center.net','link-target.net'].includes(u.hostname)&&!u.username&&!u.password&&!u.port&&u.pathname.length>1
   }catch{return false}
 }
 const adsOK=()=>!!(env.LOOTABLY_PLACEMENT_ID&&env.LOOTABLY_API_KEY&&env.LOOTABLY_WEBHOOK_SECRET?.length>=16)
 const today=uid=>get("SELECT coalesce(sum(amount),0) n FROM conversions WHERE uid=? AND credited>=?",uid,Math.floor(Date.now()/day)*day).n
 const latest=uid=>get("SELECT max(credited) t FROM conversions WHERE uid=? AND provider='Linkvertise'",uid).t||0
 const delay=uid=>Math.max(0,latest(uid)+60000*settings().cooldown-Date.now())
 function configure(p,c){
  const opt={link:p.link==='on',ads:p.ads==='on',points:int(p.points,1,100000),cooldown:int(p.cooldown,1,1440),cap:int(p.cap,1,1000000)}
  check(!opt.link||linkOK(),'Set a valid Linkvertise campaign and Anti-Bypass token in the VPS environment.')
  check(!opt.ads||adsOK(),'Set the Lootably placement, Offers API key and webhook secret on the VPS.')
  check(!opt.link||opt.points<=opt.cap,'The daily limit must cover at least one reward.')
  c.earn=opt
  run('INSERT OR REPLACE INTO config VALUES(1,?)',JSON.stringify(c))
 }
 function post(id,automatic=true){
   const item=get('SELECT * FROM conversions WHERE id=?',id)
   check(item?.status==='Review'&&!item.credited,'Reward already processed or unverified.')
   const user=byId(item.uid)
   if(!user.active||user.credits+item.amount>1e9||today(item.uid)+item.amount>settings().cap){
     if(automatic)return false
     check(false,'Check account status, available balance or daily limit. Try after midnight UTC.')
   }
   change(item.uid,item.amount,`${item.provider} · reward #${id}`,item.uid)
   run("UPDATE conversions SET status='Credited',credited=? WHERE id=?",Date.now(),id)
   return true
 }
 function start(u,key){
   const opt=settings()
   check(opt.link&&linkOK(),'This campaign is offline.')
   check(!delay(u.id)&&today(u.id)+opt.points<=opt.cap,'Check your cooldown and daily limit.')
   const now=Date.now()
   run('INSERT OR REPLACE INTO link_visits VALUES(?,?,?,?,?,?)',u.id,key,now,now+30*60000,opt.points,digest(env.LINKVERTISE_URL))
 }
 const visit=(uid,key)=>get('SELECT * FROM link_visits WHERE uid=? AND session_key=? AND expires>?',uid,key,Date.now())
 async function redeem(u,key,url){
   permitted(u?.active&&settings().link&&linkOK())
   limit('proof:'+u.id,10,60000)
   const hash=url.searchParams.get('hash')||'',v=visit(u.id,key)
   check(v&&v.campaign===digest(env.LINKVERTISE_URL)&&!delay(u.id),'Start the Linkvertise task in Earn credits using this browser.')
   check(url.searchParams.getAll('hash').length===1&&/^[\w.+/=-]{8,1024}$/.test(hash),'Missing or invalid Linkvertise return code.')
   const event=digest(hash)
   const seen=()=>get("SELECT 1 FROM conversions WHERE provider='Linkvertise' AND event=?",event)
   check(!seen()&&!verifying.has(event),'This return code has already been used.')
   verifying.add(event)
   try{
    const target=new URL('https://publisher.linkvertise.com/api/v1/anti_bypassing')
    target.searchParams.set('token',env.LINKVERTISE_TOKEN)
    target.searchParams.set('hash',hash)
    let ok=false
    try{
      const response=await fetch(target,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000)})
      ok=response.status===200&&(await response.text()).trim().toLowerCase()==='true'
    }catch{}
    check(ok,'Linkvertise did not confirm this completion. No credits were added. Try again from Earn credits.')
    return tx(()=>{
     const current=visit(u.id,key)
     permitted(current&&v.issued===current.issued&&fromSession(key)?.uid===u.id&&byId(u.id).active&&settings().link)
     check(!seen()&&!delay(u.id),'Reward already claimed.')
     const id=run("INSERT INTO conversions(provider,event,uid,amount,status,ts) VALUES('Linkvertise',?,?,?,'Review',?)",event,u.id,v.amount,Date.now()).lastInsertRowid
     run('DELETE FROM link_visits WHERE uid=?',u.id)
     return post(id)?`Linkvertise confirmed · ${v.amount} credits added.`:'Completion recorded for owner review.'
    })
   }finally{verifying.delete(event)}
 }
 async function loadAds(req,u,key){
   check(settings().ads&&adsOK(),'Video rewards are paused.')
   limit('ads:'+u.id,10,60000)
   check(today(u.id)<settings().cap,'Daily reward limit reached.')
   const ip=String(env.SYSACTYL_TRUST_PROXY==='1'?req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()||'':req.socket.remoteAddress||'').replace(/^::ffff:/,'')
   check(isIP(ip),'Check your trusted proxy forwarding settings.')
   run('INSERT OR IGNORE INTO ad_members VALUES(?,?)',u.id,token(16))
   const userID=get('SELECT opaque FROM ad_members WHERE uid=?',u.id).opaque
   const body={placementID:env.LOOTABLY_PLACEMENT_ID,apiKey:env.LOOTABLY_API_KEY,categories:['video'],
    userData:{userID,userAgentHeader:String(req.headers['user-agent']||'').slice(0,1024),ipAddress:ip}}
   let data
   try{
    const r=await fetch('https://api.lootably.com/api/v2/offers/get',{method:'POST',body:JSON.stringify(body),
     headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(8500)})
    if(r.ok)data=await r.json()
   }catch{}
   check(data?.success===true&&Array.isArray(data.data?.offers),'Ads could not be loaded. Check the provider connection and try again.')
   const items=[]
   for(const a of data.data.offers.slice(0,80)){
     if(!a?.categories?.includes('video')||typeof a.link!=='string'||!URL.canParse(a.link)||a.type!=='singlestep')continue
     const url=new URL(a.link.replaceAll('{userID}',userID))
     if(url.protocol!=='https:'||url.username||url.password||a.link.length>4096)continue
     if(a.currencyReward!=='variable'&&(!Number.isSafeInteger(a.currencyReward)||a.currencyReward<=0||a.currencyReward+today(u.id)>settings().cap))continue
     items.push({title:String(a.name).slice(0,120),description:String(a.description||'').slice(0,700),url:url.href,amount:a.currencyReward})
     if(items.length===12)break
   }
   permitted(fromSession(key)?.uid===u.id&&byId(u.id).active)
   offers.set(key,{until:Date.now()+600000,items})
   return items.length?'Choose a video below. Rewards require approval from Lootably.':'No eligible videos are available for this device and region right now.'
 }
 function authorize(req){
   const secret=String(req.headers['x-lootably-webhook-secret']||'')
   permitted(adsOK()&&timingSafeEqual(Buffer.from(digest(secret)),Buffer.from(digest(env.LOOTABLY_WEBHOOK_SECRET))))
 }
 function webhook(req,{event,data}){
   authorize(req)
   check(['approved','pending','rejected'].includes(event)&&req.headers['x-lootably-webhook-type']===event,'Invalid event.')
   check(data?.placementID===env.LOOTABLY_PLACEMENT_ID&&typeof data.transactionID==='string'&&/^[\w.:-]{1,160}$/.test(data.transactionID)&&/^[a-f0-9]{32}$/.test(data.userID),'Invalid conversion.')
   const uid=get('SELECT uid FROM ad_members WHERE opaque=?',data.userID)?.uid
   check(uid,'Unknown reward account.')
   const amount=data.currencyReward
   check(Number.isSafeInteger(amount)&&amount>=0&&amount<=1e9&&(event!=='approved'||amount>0),'Configure whole credits in your placement.')
   return tx(()=>{
    const raw=data.transactionID
    const prior=get("SELECT * FROM conversions WHERE provider='Lootably' AND event=?",raw)
    check(!prior||prior.uid===uid,'Transaction mismatch.')
    if(prior?.credited){
     if(event==='rejected')run("UPDATE conversions SET status='Disputed' WHERE id=?",prior.id)
     return
    }
    if(prior&&(prior.status==='Rejected'||event==='pending'||prior.status==='Review'&&event==='approved'))return
    const status=event==='approved'?'Review':event==='pending'?'Pending':'Rejected'
    run(`INSERT INTO conversions(provider,event,uid,amount,status,ts) VALUES('Lootably',?,?,?,?,?)
     ON CONFLICT(provider,event) DO UPDATE SET amount=excluded.amount,status=excluded.status`,raw,uid,amount,status,Date.now())
    if(event==='approved')post(get("SELECT id FROM conversions WHERE provider='Lootably' AND event=?",raw).id)
   })
 }
 function dashboard(u,key){
   return {spent:today(u.id),wait:delay(u.id),offers:offers.get(key)?.until>Date.now()?offers.get(key).items:null,
    href:settings().link&&linkOK()&&visit(u.id,key)?env.LINKVERTISE_URL:''}
 }
 setInterval(()=>{
   for(const [k,v] of offers)if(v.until<=Date.now())offers.delete(k)
   run('DELETE FROM link_visits WHERE expires<?',Date.now())
 },60000).unref()
 return {configure,settings,linkOK,adsOK,dashboard,start,redeem,loadAds,authorize,webhook,review:id=>post(id,false)}

}
