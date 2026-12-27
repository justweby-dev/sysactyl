// Poll the authenticated, server-rendered roster without interrupting unsaved actions.
let pending=false
async function refresh(){
 const old=document.querySelector('.sx-players[data-feed]')
 const idle=()=>!document.hidden&&!old?.querySelector('details[open],.sx-review,:focus')&&!document.querySelector('.sx-setup[open]')
 if(!old||pending||!idle())return
 pending=true
 try{
   const response=await fetch(location.href,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6500)})
   if(!response.ok)throw Error()
   const next=new DOMParser().parseFromString(await response.text(),'text/html').querySelector('.sx-players[data-feed]')
   if(!next)throw Error()
   if(idle())old.replaceWith(next)
 }catch{
   const title=old.querySelector('.sx-top small')
   if(title)title.textContent='Connection lost · Last known values. Refresh to reconnect.'
 }finally{pending=false}
}
setInterval(refresh,5000)
document.addEventListener('visibilitychange',refresh)
