
'use strict'
;(()=>{
  const body=document.body
  body.classList.add('ready')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const dialog=document.querySelector('.sx-find')
  const touchMenu=document.querySelector('header details')
  let navTimer
  function openFinder(){
    if(!dialog)return
    if(touchMenu)touchMenu.open=false
    const field=dialog.querySelector('input')
    field.value=''
    field.dispatchEvent(new Event('input'))
    dialog.showModal()
    field.focus()
  }
  if(dialog){
    const hint=document.querySelector('[data-find] kbd')
    if(hint&&/Mac|iPhone|iPad/.test(navigator.platform))hint.textContent='⌘ K'
    const input=dialog.querySelector('input')
    const choices=Array.from(dialog.querySelectorAll('a'))
    document.querySelector('[data-find]').addEventListener('click',openFinder)
    dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close())
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()})
    input.addEventListener('input',()=>{
      const q=input.value.trim().toLowerCase()
      for(const a of choices)a.hidden=!a.textContent.trim().toLowerCase().includes(q)
      dialog.querySelector('p').hidden=choices.some(a=>!a.hidden)
    })
    document.addEventListener('keydown',e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault()
        dialog.open?dialog.close():openFinder()
      }else if(e.key==='Escape'&&touchMenu)touchMenu.open=false
      else if(e.key==='Enter'&&e.target===input){
        e.preventDefault();choices.find(a=>!a.hidden)?.click()
      }
    })
    const selected=document.querySelector('aside nav [aria-current=page]')
    if(selected){
      const list=selected.parentNode
      if(selected.offsetTop>list.clientHeight)list.scrollTop=selected.offsetTop-list.clientHeight/2
    }
  }
  function leaving(){
    if(reduced.matches)return
    body.classList.add('moving')
    clearTimeout(navTimer)
    navTimer=setTimeout(()=>body.classList.remove('moving'),8000)
  }
  document.addEventListener('click',e=>{
    if(touchMenu&&!touchMenu.contains(e.target))touchMenu.open=false
    const a=e.target.closest('a[href]')
    if(a&&!a.download&&!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&a.origin===location.origin&&!a.target&&!a.href.includes('/downloads/'))leaving()
  })
  document.addEventListener('submit',e=>{if(!e.defaultPrevented&&!e.target.querySelector('[value=liveRotate]'))leaving()})
  window.addEventListener('pageshow',()=>body.classList.remove('moving'))
  if(!reduced.matches){
    try{
      if(!sessionStorage.getItem('sx-booted')){
        sessionStorage.setItem('sx-booted','1')
        body.classList.add('splash')
        setTimeout(()=>body.classList.remove('splash'),760)
      }
    }catch{}
    if('IntersectionObserver' in window){
      const reveal=new IntersectionObserver(entries=>{
        let order=0
        for(const x of entries){
          if(!x.isIntersecting)continue
          reveal.unobserve(x.target)
          const node=x.target
          node.classList.add('rise')
          node.style.animationDelay=Math.min(210,order++*40)+'ms'
          node.addEventListener('animationend',()=>{node.classList.remove('rise');node.style.removeProperty('animation-delay')},{once:true})
        }
      },{rootMargin:'0px 0px -4% 0px'})
      for(const n of document.querySelectorAll('main>section,main>.grid>section,.meter,.server-tile,.admin-count,.quota,.nk-card,main .row,.sx-person,.sx-chapters a,.setting-row'))reveal.observe(n)
    }
  }
  // The server illustration is the same vector in each theme.
  if(body.dataset.skin!=='ember'&&document.querySelector('.hero.panel,.mini-art')){
    const css=getComputedStyle(body),data=css.getPropertyValue('--server').match(/base64,([A-Za-z0-9+\/=]+)/)
    const color=css.getPropertyValue('--t-hot').trim()
    if(data&&/^#[\da-f]{6}$/i.test(color)){
      const artwork=atob(data[1]).replaceAll('#ff6936',color)
      body.style.setProperty('--t-summit','url(data:image/svg+xml;base64,'+btoa(artwork)+')')
    }
  }
  const canvas=document.getElementById('dotfield')
  if(!canvas)return
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const pointer={x:-500,y:-500}
  let frame=0,last=0,w=0,h=0,accent,pattern
  function setup(){
    cancelAnimationFrame(frame)
    const ratio=Math.min(1.6,devicePixelRatio||1)
    w=innerWidth;h=innerHeight
    canvas.width=w*ratio;canvas.height=h*ratio;ctx.scale(ratio,ratio)
    pattern=document.querySelector('[name=pattern]:checked')?.value||body.dataset.pattern
    accent=getComputedStyle(body).getPropertyValue('--t-hot').trim()
    if(pattern!=='none'&&!reduced.matches&&!document.hidden)frame=requestAnimationFrame(paint)
  }
  function paint(t){
    frame=requestAnimationFrame(paint)
    if(t-last<40)return
    last=t
    const bold=pattern==='bold',step=bold?17:21,phase=t/1600
    ctx.clearRect(0,0,w,h)
    const pos=(scrollY*.17)%step
    for(let y=6-pos;y<h+step;y+=step){
      const wave=Math.sin(y/116+phase)*2
      const ydiff=(pointer.y-y)**2
      for(let x=5;x<w+step;x+=step){
        const dx=x-pointer.x,dy=y-pointer.y
        const pull=Math.max(0,1-(dx*dx+ydiff)/25000)
        const band=.5+.5*Math.cos(x/132+y/170-phase)
        const tilt=wave+Math.sin(x/110-phase)*1.65
        ctx.globalAlpha=(bold?.25:.15)+band*(bold?.2:.15)+pull*.49
        ctx.fillStyle=pull>.05||band>.88?accent:'#b3b5be'
        ctx.beginPath()
        ctx.arc(x+dx*pull*.14,y+tilt+dy*pull*.14,(bold?1.33:1.05)+pull*.94,0,Math.PI*2)
        ctx.fill()
      }
    }
    ctx.globalAlpha=1
  }
  addEventListener('pointermove',e=>{pointer.x=e.clientX;pointer.y=e.clientY},{passive:true})
  document.addEventListener('pointerleave',()=>{pointer.x=pointer.y=-500})
  addEventListener('resize',setup)
  document.addEventListener('visibilitychange',setup)
  document.addEventListener('change',e=>{if(['skin','pattern'].includes(e.target.name))setup()})
  reduced.addEventListener('change',setup)
  setup()
})()
