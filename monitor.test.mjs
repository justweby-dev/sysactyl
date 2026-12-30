import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {createMonitor,GAME_INTERVAL} from './monitor.mjs'

const panel='https://games.example.com'
const server={id:7,uid:4,state:'Ready',ref:'abc123de'}
function setup(){
  let time=1700000000000, origin=panel
  const calls=[]
  const data={cpu_absolute:127.05, memory_bytes:2000,disk_bytes:10000,network_rx_bytes:1,network_tx_bytes:50,uptime:8000}
  const body={attributes:{current_state:'running',resources:data}}
  let response=()=>Response.json(body)
  const monitor=createMonitor({
    dir:'.',cfg:()=>({panel:origin}),wings:{job:()=>null},
    env:{REMOTE_METRICS_URL:panel,REMOTE_METRICS_KEY:'client',REMOTE_METRICS_BINDINGS:'7=abc123de'},
    now:()=>time,clock:()=>time,
    request:async(url,options)=>{calls.push({url,options});return response()}
  })
  return {monitor,calls,data,change:v=>{origin=v},reply:v=>{response=v},advance:(t=GAME_INTERVAL)=>{time+=t;data.uptime+=t}}
}
test('One request per interval, counter rates, restart and time-window trimming',async()=>{
  const {monitor,calls,data,advance}=setup()
  const [a,b]=await Promise.all([monitor.game(server),monitor.game(server)])
  assert.deepEqual(a,b)
  assert.equal(calls.length,1)
  assert.equal(calls[0].url,panel+'/api/client/servers/abc123de/resources')
  assert.equal(calls[0].options.headers.Authorization,'Bearer client')
  assert.equal(calls[0].options.redirect,'error')
  assert.deepEqual(a.rows[0],{at:a.now,cpu:127.05,ram:2000,disk:10000,rx:null,tx:null,gap:false})
  advance(GAME_INTERVAL-1)
  await monitor.game(server)
  assert.equal(calls.length,1)
  advance(1)
  data.network_rx_bytes+=100000
  data.network_tx_bytes+=4000
  const rate=(await monitor.game(server)).rows.at(-1)
  assert.equal(rate.rx,5000)
  assert.equal(rate.tx,200)
  advance()
  data.network_tx_bytes=0
  const reset=(await monitor.game(server)).rows.at(-1)
  assert.ok(reset.gap&&reset.tx===null&&reset.rx===null)
  advance()
  data.uptime=1
  assert.equal((await monitor.game(server)).rows.at(-1).rx,null)
  advance()
  assert.equal((await monitor.game(server,1)).rows.length,4)
  assert.equal((await monitor.game(server,5)).rows.length,5)
  advance(3600001)
  const later=await monitor.game(server,60)
  assert.ok(later.rows.length===1&&later.rows[0].gap)
  monitor.forget(server)
  assert.equal((await monitor.game(server)).rows[0].gap,false)
})
test('No requests for unlinked, retired, mismatched or unsafe targets',async()=>{
  const {monitor,calls,change}=setup()
  for(const s of [{id:5},{ref:'abc123ff'},{state:'Retired'},{ref:'../token'}]){
    assert.equal((await monitor.game({...server,...s})).error,'unlinked')
  }
  change('https://other.example')
  assert.equal((await monitor.game(server)).error,'unlinked')
  assert.equal(calls.length,0)
})
test('Permissions, errors and invalid readings are never zero-filled',async()=>{
  const {monitor,calls,advance,reply}=setup()
  for(const [status,error] of [[403,'denied'],[404,'missing'],[429,'busy'],[500,'unavailable'],[200,'unavailable']]){
    advance()
    reply(()=>Response.json({attributes:{current_state:'running',resources:{cpu_absolute:-2}}},{status}))
    const v=await monitor.game(server)
    assert.equal(v.error,error)
    assert.equal(v.uptime,null)
    assert.deepEqual(v.rows,[])
    assert.doesNotMatch(JSON.stringify(v),/client|https:/)
  }
  assert.equal(calls.length,5)
})

test('Browser chart client polls the live endpoint and draws all five series across four graphs',async()=>{
  const noop=()=>{}
  const element=(children={})=>({
    dataset:{},textContent:'',querySelector:k=>children[k]||null,querySelectorAll:()=>[],
    append(s){this.textContent+=s.textContent},replaceChildren(){this.textContent=''},
    setAttribute(k,v){this[k]=v},addEventListener(k,v){this[k]=v}
  })
  const sections=['cpu','memory','traffic','storage'].map(graph=>{
    const dots=[]
    const pen={scale:noop,setLineDash:noop,beginPath:noop,moveTo:noop,lineTo:noop,closePath:noop,
      stroke:noop,fill:noop,arc(x,y){dots.push([x,y])}}
    const plot=element({canvas:{clientWidth:400,clientHeight:118,getContext:()=>pen},'.chart-blank':element(),'.chart-tip':element()})
    const s=element({'.plot':plot,'.meter-number':element(),'[data-extent]':element(),'[data-peak]':element()})
    s.dataset.graph=graph
    s.dots=dots
    return s
  })
  const root=element({'.graph-status':element(),'[data-pause]':element(),'[data-export]':element(),'[data-up]':element()})
  root.dataset.metrics='/api/metrics/panel'
  root.querySelectorAll=k=>k==='[data-graph]'?sections:[]
  const document=element({'[data-metrics]':root})
  document.createElement=()=>element()
  const paths=[]
  const payload={source:'panel',status:'running',now:9000,interval:3000,uptime:9000,rows:[
    {at:3000,cpu:18,ram:120000,disk:100000,rx:null,tx:null},
    {at:6000,cpu:12,ram:130000,disk:100000,rx:250,tx:360},
    {at:9000,cpu:14,ram:150000,disk:100000,rx:350,tx:150}
  ]}
  const context={document,window:element(),AbortController,devicePixelRatio:1,
    ResizeObserver:class{observe(){}},getComputedStyle:()=>({getPropertyValue:()=>'#ff6936'}),
    setTimeout:noop,clearTimeout:noop,fetch:async p=>{paths.push(p);return Response.json(payload)}}
  runInNewContext(readFileSync(new URL('./public/graphs.js',import.meta.url),'utf8'),context)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(paths,['/api/metrics/panel?minutes=5'])
  assert.match(root.querySelector('.graph-status').textContent,/Live/)
  assert.deepEqual(sections.map(s=>s.dots.length),[1,1,2,1])
  assert.ok(sections.flatMap(s=>s.dots.flat()).every(Number.isFinite))
  assert.match(sections[2].querySelector('.meter-number').textContent,/350 B\/s.*150 B\/s/)
  root.querySelector('[data-pause]').click()
  assert.match(root.querySelector('.graph-status').textContent,/Paused/)
})
