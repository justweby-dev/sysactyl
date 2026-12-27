export function telemetry({db,get,run,check,permitted,assigned,int,digest,token,limit,directory}){


 db.exec(`CREATE TABLE IF NOT EXISTS player_feeds(sid INTEGER PRIMARY KEY REFERENCES servers,hash TEXT NOT NULL);`)
 const feeds=new Map()
 const registered=id=>get('SELECT hash FROM player_feeds WHERE sid=?',id)
 function rotate(u,p,origin){
   const id=int(p.serverId)
   assigned(id,u.id)
   const seed=token()
   run('INSERT OR REPLACE INTO player_feeds VALUES(?,?)',id,digest(seed))
   feeds.delete(id)
   return `url=${origin}/live/${id}\ntoken=${seed}\n`
 }
 function remove(id){run('DELETE FROM player_feeds WHERE sid=?',id);feeds.delete(id)}
 function verify(id,req){
   const raw=req.headers.authorization||''
   permitted(/^Bearer [0-9a-f]{64}$/.test(raw)&&get(`SELECT 1 FROM player_feeds f JOIN servers s ON f.sid=s.id
     JOIN users u ON u.id=s.uid WHERE s.state='Ready' AND u.active=1 AND f.sid=? AND f.hash=?`,id,digest(raw.slice(7))))
 }
 function push(id,req,data){
   verify(id,req)
   limit('roster:'+id,45,60000)
   const {time,players,max,tps}=data
   const now=Date.now()
   check(Number.isSafeInteger(time)&&Math.abs(now-time)<45000&&time>(feeds.get(id)?.time||0),'Stale update.')
   check(Array.isArray(players)&&players.length<=500&&Number.isInteger(max)&&max>=0&&max<=1000000&&Number.isFinite(tps)&&tps>=0&&tps<100,'Invalid stats.')
   const names=new Set()
   const rows=players.map(r=>{
     check(r&&typeof r.name==='string'&&/^[a-zA-Z0-9_]{1,16}$/.test(r.name)&&!names.has(r.name.toLowerCase())&&
      typeof r.world==='string'&&r.world.length<=80&&Number.isSafeInteger(r.ms)&&r.ms>=0&&r.ms<=1000000&&
      Number.isInteger(r.minutes)&&r.minutes>=0&&r.minutes<=1e7&&['survival','creative','adventure','spectator'].includes(r.mode),'Invalid player.')
     names.add(r.name.toLowerCase())
     return {name:r.name,world:r.world,ms:r.ms,minutes:r.minutes,mode:r.mode,online:true}
   })
   feeds.set(id,{time,received:now,max,rows,tps})
 }
 function read(id){
   const state=directory(id)
   if(!registered(id))return {state,feed:null}
   const last=feeds.get(id),fresh=!!last&&Date.now()-last.received<30000
   const feed={fresh,max:last?.max,tps:last?.tps,at:last?.received}
   const roster=new Map(state.rows.map(r=>[r.name.toLowerCase(),{...r,online:false}]))
   if(fresh)for(const r of last.rows){
     const k=r.name.toLowerCase()
     roster.set(k,{...roster.get(k),...r,seen:new Date(last.received).toISOString().slice(0,19).replace('T',' ')+' UTC'})
   }
   state.rows=[...roster.values()].sort((a,b)=>Number(b.online)-Number(a.online))
   return {state,feed}
 }
 // Live packets stay in memory. Persist only profiles explicitly managed by the server owner.
 function compact(state,id){
   if(!registered(id))return state
   const original=new Set(directory(id).rows.map(r=>r.name.toLowerCase()))
   const tracked=new Set(state.events.slice(0,100).map(e=>e.name))
   state.rows=state.rows.filter(r=>r.banned||r.allowed||tracked.has(r.name)||state.pending?.name===r.name||original.has(r.name.toLowerCase())&&!r.online)
    .map(r=>({name:r.name,allowed:!!r.allowed,banned:!!r.banned,online:false,seen:r.seen}))
   check(state.rows.length<=500,'Forget inactive profiles first.')
   return state
 }
 setInterval(()=>{for(const [k,v] of feeds)if(Date.now()-v.received>=30000)feeds.delete(k)},10000).unref()
 return {rotate,remove,verify,push,read,compact,registered}

}
