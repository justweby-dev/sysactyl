
'use strict'
;(()=>{
  const root=document.querySelector('[data-metrics]')
  if(!root||!root.dataset.metrics)return
  const find=(s,p=root)=>p.querySelector(s)
  const all=s=>Array.from(root.querySelectorAll(s))
  const names={cpu:['cpu'],memory:['ram'],storage:['disk'],traffic:['rx','tx']}
  const colors={cpu:'--t-hot',ram:'--signal-blue',disk:'--signal-lilac',rx:'--signal-green',tx:'--signal-gold'}
  const time=t=>new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
  const unit=(v,k,short=false)=>{
    if(!Number.isFinite(v))return '—'
    if(k==='cpu')return (v===0?'0':v<0.01?'<0.01':Number(v.toFixed(v<1?2:1)))+'%'
    let i=0
    while(v>=1024&&i<4){v/=1024;i++}
    return Number(v.toFixed(short||i===0?0:2))+' '+['B','KiB','MiB','GiB','TiB'][i]+(['rx','tx'].includes(k)?'/s':'')
  }
  const fmtDuration=ms=>{
    const sec=Math.floor(ms/1000)
    return [sec>=86400?Math.floor(sec/86400)+'d':'',sec>=3600?Math.floor(sec/3600)%24+'h':'',sec>=60?Math.floor(sec/60)%60+'m':'',sec%60+'s'].filter(Boolean).join(' ')
  }
  const status=find('.graph-status'),pause=find('[data-pause]'),save=find('[data-export]'), detail=root.dataset.detail
  const messages={unlinked:'Metrics disconnected',unavailable:'Feed unavailable',denied:'Client API access denied',missing:'Server unavailable',busy:'Provider busy',expired:'Session ended. Sign in again.'}
  let view=5,payload=null,paused=false,timer,abort,busy=false,failed='',plots=[],selection=null
  // The published walkthrough can display a timestamped recording. The installed service always reads its own API.
  const recording=root.querySelector('script[type="application/json"][data-capture]')
  const recorded=recording?JSON.parse(recording.textContent):null
  if(recorded)pause.hidden=true
  const ruler=(v,key)=>v<=0?1:key==='cpu'&&v<=100?Math.max(1,Math.ceil(v*1.12*10)/10):v*1.12
  const startTime=(points,now)=>points.length>1?Math.max(now-view*60000,points[0].at):now-view*60000
  function draw(graph){
    const {canvas,plot,keys,points,tip,blank}=graph
    const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio||1,2)
    if(w<40||h<20)return
    const {now,interval}=payload, from=startTime(points,now)
    const ctx=canvas.getContext('2d')
    canvas.width=Math.floor(w*ratio);canvas.height=Math.floor(h*ratio)
    ctx.scale(ratio,ratio)
    const style=getComputedStyle(root)
    const values=points.flatMap(p=>keys.map(k=>p[k])).filter(Number.isFinite)
    const peak=Math.max(0,...values)
    const low=Math.min(...values)
    const floor=(keys[0]==='ram'||keys[0]==='disk')&&peak>0&&low<peak?Math.max(0,low-Math.max(peak*0.006,(peak-low)*0.14)):0
    const high=floor?ruler(peak-floor,'cpu')+floor:low===peak&&peak>0?peak*1.75:ruler(peak,keys[0])
    const l=5,r=w-6,top=14,bt=h-12
    const x=p=>l+Math.max(0,Math.min(1,(p.at-from)/(now-from)))*(r-l)
    const y=n=>bt-(n-floor)/(high-floor)*(bt-top)
    ctx.lineWidth=1
    ctx.strokeStyle=style.getPropertyValue('--plot-line').trim()||'#393a3c'
    ctx.setLineDash([2,4])
    for(let i=0;i<5;i++){
      const pos=top+Math.round(i*(bt-top)/4)+0.5
      ctx.beginPath();ctx.moveTo(l,pos);ctx.lineTo(r,pos);ctx.stroke()
    }
    ctx.setLineDash([])
    if(!values.length){
      blank.hidden=false
      blank.textContent=failed?'No recent readings':keys.length===2&&points.length?'Waiting for next counter':'Waiting for measurements'
      tip.hidden=true
      return
    }
    blank.hidden=true
    const selected=points.find(p=>p.at===selection)
    for(const key of keys){
      const color=style.getPropertyValue(colors[key]).trim()
      ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineJoin='round';ctx.lineCap='round'
      let prev=null
      function paint(){
        if(!prev)return
        ctx.lineWidth=2.15;ctx.stroke()
        ctx.lineTo(x(prev),bt);ctx.lineTo(start,bt);ctx.closePath()
        ctx.globalAlpha=keys.length===1?.095:.06;ctx.fill();ctx.globalAlpha=1
        ctx.beginPath();ctx.arc(x(prev),y(prev[key]),3,0,Math.PI*2);ctx.fill()
      }
      let start=0
      for(const p of points){
        if(!Number.isFinite(p[key])){paint();prev=null;continue}
        if(!prev||p.gap||p.at-prev.at>interval*2.5){
          paint()
          ctx.beginPath();start=x(p);ctx.moveTo(start,y(p[key]))
        }else ctx.lineTo(x(p),y(p[key]))
        prev=p
      }
      paint()
      if(selected&&Number.isFinite(selected[key])){
        ctx.beginPath();ctx.arc(x(selected),y(selected[key]),4.5,0,Math.PI*2);ctx.fill()
      }
    }
    tip.hidden=!selected
    if(selected){
      const cursor=x(selected)
      ctx.strokeStyle='#aaa';ctx.lineWidth=1;ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(cursor,top);ctx.lineTo(cursor,bt);ctx.stroke()
      tip.textContent=time(selected.at)+'  ·  '+keys.map(k=>(k==='rx'?'In ':k==='tx'?'Out ':'')+unit(selected[k],k)).join(' / ')
      tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,cursor+8))+'px'
    }
  }
  function statusLine(){
    const last=payload.rows.at(-1)
    const waiting=!last&&!failed
    const state=recorded?'Recorded · '+new Date(payload.now).toLocaleString():paused?'Paused':failed?(messages[failed]||messages.unavailable):waiting?'Collecting first reading':payload.status==='running'?'Live':payload.status
    const stamp=last&&!recorded?' · '+(failed?'Last reading ':'')+time(last.at):''
    status.textContent=state+stamp
    status.dataset.state=recorded||paused?'idle':failed?'error':waiting?'waiting':payload.status
    find('[data-up]').textContent=!failed&&payload.uptime!=null?'Uptime · '+fmtDuration(payload.uptime):''
  }
  function refresh(){
    if(!payload)return
    statusLine()
    const rows=payload.rows.filter(p=>p.at>=payload.now-view*60000)
    save.disabled=!rows.length
    const latest=failed?null:rows.at(-1)
    for(const plot of plots){
      const {section,keys}=plot
      plot.points=rows
      const num=find('.meter-number',section)
      num.replaceChildren()
      for(const k of keys){
        const label=document.createElement('span')
        label.className='value-'+k
        label.textContent=(k==='rx'?'↓ ':k==='tx'?'↑ ':'')+unit(latest?.[k],k)
        num.append(label)
      }
      const max=keys.map(k=>Math.max(-1,...rows.map(p=>p[k]??-1)))
      const period=rows.length>1?time(rows[0].at)+' – '+time(rows.at(-1).at):rows.length?time(rows[0].at):'—'
      find('[data-extent]',section).textContent=period
      find('[data-peak]',section).textContent=max[0]<0?'':`Peak ${max.map((n,i)=>unit(n,keys[i])).join(' / ')}`
      plot.plot.setAttribute('aria-label',`${section.dataset.graph} graph. ${num.textContent}. Use arrow keys to inspect readings.`)
      draw(plot)
    }
    if(detail){
      const list=find('.reading-list');list.replaceChildren()
      for(const p of rows.slice(-12).reverse()){
        const row=document.createElement('div')
        for(const value of [time(p.at),...names[detail].map(k=>(k==='rx'?'Down ':k==='tx'?'Up ':'')+unit(p[k],k))]){
          const el=document.createElement('span');el.textContent=value;row.append(el)
        }
        list.append(row)
      }
      if(!rows.length)list.textContent='No readings in this interval.'
    }
  }
  const redraw=()=>{if(payload)plots.forEach(draw)}
  for(const section of all('[data-graph]')){
    const plot=find('.plot',section)
    const g={plot,section,points:[],keys:names[section.dataset.graph],canvas:find('canvas',plot),blank:find('.chart-blank',plot),tip:find('.chart-tip',plot)}
    plots.push(g)
    plot.addEventListener('pointermove',e=>{
      if(!g.points.length)return
      const box=plot.getBoundingClientRect(), start=startTime(g.points,payload.now)
      const t=start+(payload.now-start)*(e.clientX-box.left-5)/Math.max(1,box.width-11)
      const next=g.points.reduce((a,b)=>Math.abs(a.at-t)<Math.abs(b.at-t)?a:b).at
      if(selection!==next){selection=next;redraw()}
    })
    for(const ev of ['pointerleave','blur'])plot.addEventListener(ev,()=>{selection=null;redraw()})
    plot.addEventListener('keydown',e=>{
      if(e.key==='Escape'){selection=null;redraw();return}
      if(!g.points.length||!['ArrowLeft','ArrowRight'].includes(e.key))return
      e.preventDefault()
      const i=g.points.findIndex(p=>p.at===selection)
      selection=g.points[i===-1?g.points.length-1:Math.max(0,Math.min(g.points.length-1,i+(e.key==='ArrowLeft'?-1:1)))].at
      redraw()
    })
    new ResizeObserver(redraw).observe(plot)
  }
  const period=Number(root.dataset.interval)||(root.dataset.metrics.endsWith('/panel')?3000:20000)
  async function poll(){
    if(recorded){payload=recorded;refresh();return}
    if(paused||document.hidden)return
    clearTimeout(timer)
    if(busy)return
    busy=true
    const own=abort=new AbortController()
    const timeout=setTimeout(()=>own.abort('timeout'),11000)
    try{
      const res=await fetch(root.dataset.metrics+'?minutes='+view,{signal:own.signal,cache:'no-store',redirect:'error'})
      if(!res.ok)throw Error([401,403,404].includes(res.status)?'expired':'unavailable')
      const result=await res.json()
      if(own.signal.aborted)return
      failed=result.error
      payload=result
    }catch(e){
      if(own.signal.aborted&&own.signal.reason!=='timeout')return
      failed=e.message==='expired'?'expired':'unavailable'
      if(!payload||failed==='expired')payload={rows:[],interval:period,now:Date.now()}
      else payload.now+=period
    }finally{
      clearTimeout(timeout)
      if(abort===own){
        busy=false;abort=null
        refresh()
        if(!document.hidden&&!paused&&failed!=='expired')timer=setTimeout(poll,period)
      }
    }
  }
  function stop(){clearTimeout(timer);abort?.abort();abort=null;busy=false}
  for(const button of all('[data-span]'))button.addEventListener('click',()=>{
    view=Number(button.dataset.span);selection=null
    all('[data-span]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
    refresh();if(!paused){stop();poll()}
  })
  pause.addEventListener('click',()=>{
    paused=!paused;pause.textContent=paused?'Resume':'Pause'
    if(paused){stop();if(payload)statusLine();else status.textContent='Paused'}else poll()
  })
  save.addEventListener('click',()=>{
    const csv=['time_utc,cpu_percent,ram_bytes,disk_bytes,received_bytes_per_second,sent_bytes_per_second',
      ...payload.rows.filter(p=>p.at>=payload.now-view*60000).map(p=>[new Date(p.at).toISOString(),p.cpu,p.ram,p.disk,p.rx,p.tx].join(','))]
    const a=document.createElement('a')
    a.download=`sysactyl-${payload.source}-${payload.now}.csv`
    a.href=URL.createObjectURL(new Blob([csv.join('\r\n')],{type:'text/csv'}))
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  })
  document.addEventListener('visibilitychange',()=>document.hidden?stop():poll())
  window.addEventListener('pagehide',stop)
  window.addEventListener('pageshow',e=>{if(e.persisted)poll()})
  poll()
})()
