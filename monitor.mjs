import {nativeInterval} from './native.mjs'
import { statSync } from 'node:fs'
import { performance } from 'node:perf_hooks'

// Native readings use a monotonic clock. Wall time is for display only.
export const SYSTEM_INTERVAL = 3000
export const GAME_INTERVAL = 20000
const HOUR = 3600000
const valid = n => typeof n === 'number' && Number.isFinite(n) && n >= 0
const bytes = n => Number.isSafeInteger(n) && n >= 0
const rounded = n => Math.round(n * 1000) / 1000

function reading(series, raw, interval, now, mono){
  const last = series.last
  const ms = last ? mono - last.clock : 0
  const fresh = last && ms > 0 && ms <= interval * 2.5 &&
    Math.abs(now-last.time-ms) < interval && raw.uptime >= last.uptime
  // Byte counters restart when a server restarts. Unknown rates are gaps, never zero.
  const rates = fresh && raw.rx >= last.rx && raw.tx >= last.tx
  const point = {
    at:now, cpu:raw.cpu, ram:raw.ram, disk:raw.disk,
    rx:rates ? rounded((raw.rx-last.rx)*1000/ms) : null,
    tx:rates ? rounded((raw.tx-last.tx)*1000/ms) : null,
    gap:!!last && (!fresh || !rates)
  }
  if(last && now <= last.time) series.rows=[]
  series.last={...raw,time:now,clock:mono}
  series.rows.push(point)
  while(series.rows[0]?.at < now-HOUR || series.rows.length > Math.ceil(HOUR/interval)+1)series.rows.shift()
}

function summarize(series,interval,kind,now,window){
  return {
    source:kind, interval, now, status:series.status, error:series.error || '',
    uptime:series.error ? null : series.last?.uptime ?? null,
    rows:series.rows.filter(p=>p.at>=now-window*60000)
  }
}

function appSampler(dir){
  let clock=performance.now(), cpu=process.cpuUsage()
  const sockets=new Set()
  let received=0,sent=0
  const series={rows:[],status:'running'}
  const sizes=()=>{
    let total=0
    for(const suffix of ['','-wal','-shm']){
      const s=statSync(dir+'/sysactyl.sqlite'+suffix,{throwIfNoEntry:false})
      if(s)total+=s.size
      else if(!suffix)throw Error('Database unavailable')
    }
    return total
  }
  const sample=()=>{
    try {
      let rx=received,tx=sent
      for(const socket of sockets){rx+=socket.bytesRead;tx+=socket.bytesWritten}
      const t=performance.now(), load=process.cpuUsage(), delta=t-clock
      if(delta<=0)return
      const used=load.user+load.system-cpu.user-cpu.system
      const raw={rx,tx,disk:sizes(),ram:process.memoryUsage.rss(),cpu:rounded(used/(delta*10)),uptime:Math.floor(process.uptime()*1000)}
      reading(series,raw,SYSTEM_INTERVAL,Date.now(),t)
      series.error=''
      clock=t;cpu=load
    }catch{series.error='unavailable'}
  }
  return {
    attach(service){
      service.on('connection', socket=>{
        sockets.add(socket)
        socket.once('close',()=>{received+=socket.bytesRead;sent+=socket.bytesWritten;sockets.delete(socket)})
      })
      const timer=setInterval(sample,SYSTEM_INTERVAL)
      timer.unref()
      service.once('close',()=>clearInterval(timer))
    },
    read(window){return summarize(series,SYSTEM_INTERVAL,'panel',Date.now(),window)}
  }
}

function decode(body){
  const a=body?.attributes,r=a?.resources
  if(!a || !r || !valid(r.cpu_absolute) || ![r.uptime,r.network_rx_bytes,r.network_tx_bytes,r.memory_bytes,r.disk_bytes].every(bytes))
    throw Error('Invalid metrics')
  if(!['offline','stopped','running','starting','stopping'].includes(a.current_state))throw Error('Invalid state')
  return {
    status:a.is_suspended?'suspended':a.current_state,
    raw:{cpu:rounded(r.cpu_absolute),ram:r.memory_bytes,disk:r.disk_bytes,rx:r.network_rx_bytes,tx:r.network_tx_bytes,uptime:r.uptime}
  }
}

// Reuse in-flight requests across tabs. Never carry metrics over to a reassigned server.
function createMonitor({dir,cfg,wings,native,env=process.env,request=fetch,now=Date.now,clock=()=>performance.now()}){
  const app=appSampler(dir), cache=new Map()
  const url=env.REMOTE_METRICS_URL, key=env.REMOTE_METRICS_KEY
  const bindings=new Set((env.REMOTE_METRICS_BINDINGS||'').split(',').map(x=>x.trim()))
  const ready=()=>!!(key && url && cfg().panel===url && /^https:\/\/[^/?#@]+$/.test(url))
  function linked(s){
    if(s?.ref?.startsWith('native-'))return s.state==='Ready'&&native?.live(s.id)
    if(!ready()||s?.state!=='Ready'||!/^[0-9a-f]{8}$/.test(s.ref))return false
    if(bindings.has(`${s.id}=${s.ref}`))return true
    const job=wings.job(s.id)
    if(job?.phase!=='Ready'||!Number.isSafeInteger(job.remote)||job.remote<1)return false
    const binding=wings.binding(s.uid)
    return binding?.origin===url && binding.remote===job.remote && JSON.parse(job.profile).origin===url
  }
  const id=s=>`${s.id}:${s.uid}:${s.ref}`
  function prune(){
    for(const [key,v] of cache)if(!v.pending&&clock()-v.checked>HOUR)cache.delete(key)
  }
  async function collect(series,server,interval){
    const ref=server.ref
    let failure='unavailable'
    try{
      if(ref.startsWith('native-')){
        const {raw,status}=await native.metrics(server)
        if(!Object.values(raw).every(valid))throw Error('Invalid native measurements')
        reading(series,raw,interval,now(),clock())
        series.status=status
        series.error=''
        return
      }
      const res=await request(`${url}/api/client/servers/${ref}/resources`,{
        headers:{Accept:'application/json', Authorization:'Bearer '+key},
        redirect:'error',signal:AbortSignal.timeout(7000)
      })
      if(!res.ok){
        failure=({401:'denied',403:'denied',404:'missing',429:'busy'})[res.status]||failure
        await res.body?.cancel()
        throw Error('No readings')
      }
      const {raw,status}=decode(await res.json())
      reading(series,raw,GAME_INTERVAL,now(),clock())
      series.status=status
      series.error=''
    }catch{
      series.status='unavailable'
      series.error=failure
    }finally{series.checked=clock()}
  }
  async function game(server,window=5){
    if(!linked(server))return summarize({rows:[],status:'unlinked',error:'unlinked'},GAME_INTERVAL,'server',now(),window)
    const interval=server.ref.startsWith('native-')?nativeInterval:GAME_INTERVAL
    const cacheKey=id(server)
    let series=cache.get(cacheKey)
    if(!series){
      prune()
      if(cache.size>=512){
        const first=[...cache].find(([,value])=>!value.pending)
        if(!first)return summarize({rows:[],status:'unavailable',error:'busy'},GAME_INTERVAL,'server',now(),window)
        cache.delete(first[0])
      }
      series={rows:[],checked:-Infinity}
      cache.set(cacheKey,series)
    }
    if(!series.pending&&clock()-series.checked>=interval){
      series.pending=collect(series,server,interval).finally(()=>{series.pending=null})
    }
    if(series.pending)await series.pending
    return summarize(series,interval,'server',now(),window)
  }
  return {
    game,ready,linked,app:app.read,forget:s=>cache.delete(id(s)),
    attach(service){
      app.attach(service)
      const cleanup=setInterval(prune,300000)
      cleanup.unref()
      service.once('close',()=>clearInterval(cleanup))
    }
  }
}

export {createMonitor}
