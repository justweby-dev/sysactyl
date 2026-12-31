'use strict'
// The dialog is independent from the deployment and console forms. Cancel never posts an action.
const minecraftPrompt=(()=>{
 const dialog=document.querySelector('dialog.mc-agreement')
 if(!dialog)return ()=>Promise.reject(Error('Reload the panel to confirm the Minecraft EULA.'))
 const form=dialog.querySelector('form'),choice=form.elements.eula
 const submit=form.querySelector('[data-mc-submit]'),error=form.querySelector('[data-mc-error]')
 let current=null
 function reset(){
   choice.checked=false
   submit.disabled=true
   submit.textContent='Continue'
   error.hidden=true
   error.textContent=''
 }
 function finish(value=null){
   const pending=current
   current=null
   pending?.controller.abort()
   if(dialog.open)dialog.close()
   reset()
   pending?.resolve(value)
 }
 dialog.querySelectorAll('[data-mc-close],[data-mc-cancel]').forEach(b=>b.addEventListener('click',()=>finish()))
 dialog.addEventListener('cancel',e=>{e.preventDefault();finish()})
 dialog.addEventListener('close',()=>{if(!dialog.open&&current)finish()})
 window.addEventListener('pagehide',()=>finish())
 choice.addEventListener('change',()=>{submit.disabled=!choice.checked||!!current?.busy})
 form.addEventListener('submit',async event=>{
   event.preventDefault()
   const pending=current
   if(!pending||pending.busy||!choice.checked)return
   pending.busy=true
   submit.disabled=true
   choice.disabled=true
   submit.textContent='Confirming…'
   error.hidden=true
   try{
     const response=await fetch('/api/native/node/consent',{method:'POST',redirect:'error',cache:'no-store',
       headers:{'Content-Type':'application/json'},signal:pending.controller.signal,
       body:JSON.stringify({...pending.scope,accepted:true})})
     const data=await response.json()
     if(!response.ok||!data.value)throw Error(data.error||'Confirmation failed. Try again.')
     if(current===pending)finish(data.value)
   }catch(e){
     if(current!==pending)return
     pending.busy=false
     submit.textContent=pending.button
     choice.disabled=false
     choice.checked=false
     error.textContent=e.message||'Try again.'
     error.hidden=false
     choice.focus()
   }
 })
 return ({name,detail,button,action,target,custom=false})=>new Promise((resolve,reject)=>{
   if(current||dialog.open){resolve(null);return}
   reset()
   choice.disabled=false
   current={resolve,scope:{action,target,custom},controller:new AbortController(),button}
   dialog.querySelector('[data-mc-name]').textContent=name
   dialog.querySelector('[data-mc-detail]').textContent=detail
   dialog.querySelector('#mc-title').textContent=({start:'Start server?',restart:'Restart server?',request:'Confirm your request',external:'Confirm your request',externalRetry:'Retry deployment?',approve:'Approve deployment?',retry:'Retry deployment?'})[action]
   submit.textContent=button
   try{dialog.showModal();choice.focus()}catch(e){current=null;reject(e)}
 })
})()
function minecraftForm(form,getScope){
 let sending=false,waiting=false
 form.addEventListener('submit',async event=>{
   if(sending)return
   const scope=getScope()
   if(!scope)return
   event.preventDefault()
   if(waiting)return
   waiting=true
   const button=event.submitter
   try{
     const consent=await minecraftPrompt(scope)
     if(!consent||!form.isConnected||JSON.stringify(getScope())!==JSON.stringify(scope))return
     const fields=Object.entries({consent,eula:'on'}).map(([name,value])=>{
       const el=document.createElement('input')
       el.type='hidden';el.name=name;el.value=value
       form.append(el)
       return el
     })
     sending=true
     try{form.requestSubmit(button||undefined)}
     finally{sending=false;fields.forEach(el=>el.remove())}
   }catch(e){
     const message=document.createElement('p')
     message.setAttribute('role','alert')
     message.textContent=e.message
     form.append(message)
   }finally{waiting=false}
 })
}
;document.querySelectorAll('[data-mc-external],[data-mc-retry]').forEach(marker=>{
 const form=marker.closest('form'),data=marker.dataset
 minecraftForm(form,()=>{
   if(data.mcExternal){
     if(form.elements.mode.value!=='auto')return null
     return {action:'external',target:data.mcExternal,name:form.elements.name.value,
       detail:data.mcProfile,button:form.querySelector('button').textContent}
   }
   if((form.elements.latest.checked?data.latest:data.original)!=='1')return null
   return {action:'externalRetry',target:data.mcRetry,name:data.mcName,detail:data.mcProfile,button:'Retry deployment'}
 })
})
;document.querySelectorAll('[data-mc-queue]').forEach(marker=>{
 const form=marker.closest('form')
 minecraftForm(form,()=>({action:form.elements.op.value,target:form.elements.id.value,
   name:marker.dataset.mcQueue,detail:marker.dataset.mcProfile,button:form.querySelector('button').textContent}))
})
;document.querySelectorAll('[data-egg-selector]').forEach(select=>{
 const form=select.form,search=form.querySelector('[data-egg-search]'),summary=form.querySelector('[data-egg-summary]')
 const custom=form.elements.customMinecraft
 const agreement=form.querySelector('[data-agreement]')
 const isMinecraft=()=>select.selectedOptions[0]?.dataset.eula==='yes'||custom.checked
 custom.addEventListener('change',()=>{agreement.hidden=!isMinecraft()})
 minecraftForm(form,()=>{
   const picked=select.selectedOptions[0]
   if(!picked||!isMinecraft())return null
   return {action:'request',target:picked.value,name:form.elements.name.value,detail:picked.textContent,
     custom:custom.checked,button:submit.textContent}
 })
 const options=[...select.options],submit=form.querySelector('button[type="submit"],button:not([type])')
 search.hidden=false
 const filter=()=>{
   const q=search.querySelector('input').value.trim().toLowerCase()
   const before=select.value
   const matches=options.filter(x=>[x.textContent,x.dataset.nest,x.dataset.method].join(' ').toLowerCase().includes(q))
   select.replaceChildren(...matches)
   if(matches.some(x=>x.value===before))select.value=before
   submit.disabled=!matches.length
   if(!matches.length){
     summary.textContent='No matching eggs. Try a game name or clear the filter.'
     custom.checked=false
     form.querySelector('[data-mc-custom]').hidden=true
     agreement.hidden=true
   }
   else update()
 }
 search.querySelector('input').addEventListener('input',filter)
 function update(){
   const {ram,disk,note,eula,ports,transport,method}=select.selectedOptions[0].dataset
   summary.textContent=method+' · '+note+' · '+ram+' GiB RAM / '+disk+' GiB disk minimum · '+ports+(ports==='1'?' port':' consecutive ports')+' · '+transport
   for(const [key,value] of Object.entries({ram,disk})){
     const field=form.elements[key]
     field.min=value
     if(+field.value<+value)field.value=value
   }
   custom.checked=false
   form.querySelector('[data-mc-custom]').hidden=select.selectedOptions[0].dataset.customJar!=='yes'
   agreement.hidden=eula!=='yes'
 }
 select.addEventListener('change',update)
 update()
})
;document.querySelectorAll('[data-native]').forEach(area=>{
 const {native:id,tool}=area.dataset
 const $=sel=>area.querySelector(sel)
 const notice=$('[data-feedback]')
 const report=(msg,fail=false)=>{
   notice.hidden=!msg
   notice.textContent=msg
   notice.classList.toggle('bad',fail)
 }
 const run=async(op,args={})=>{
   const r=await fetch(`/api/native/${id}/${op}`,{method:'POST',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(args)})
   const v=await r.json()
   if(!r.ok)throw Error(v.error||'Request failed')
   return v
 }
 const date=t=>new Date(t).toLocaleString()
 const size=b=>b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KiB':(b/1048576).toFixed(2)+' MiB'
 const item=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e}
 const button=(title,task)=>{
   const b=item('button',title)
   b.type='button'
   b.addEventListener('click',()=>work(task))
   return b
 }
 function row(name,note,buttons){
   const r=item('div',''),content=item('div',''),a=item('div','')
   r.className='row'
   a.className='actions'
   content.append(item('strong',name),item('small',note))
   a.append(...buttons)
   r.append(content,a);$('[data-list]').append(r)
 }
 let busy=false
 async function work(task){
   if(busy)return
   busy=true
   area.setAttribute('aria-busy','true')
   report('Working…')
   try{
     const message=await task()
     report(message||'')
   }catch(e){report(e.message||'Request failed',true)}
   finally{busy=false;area.removeAttribute('aria-busy')}
 }
 let path='',editing=null,hash=null
 const child=name=>path?path+'/'+name:name
 async function refresh(){
   if(tool==='health'){
     const r=await run('health',area.dataset.worker?{worker:area.dataset.worker}:{})
     return 'Connected · Docker '+r.version+(r.sandbox?' · gVisor required':'')+(r.protected?' · Kernel quotas and firewall active · '+(r.reservable/1073741824).toFixed(1)+' GiB available for new plans':' · Private mode')
   }
   if(tool==='traffic'){
     const r=await run('traffic')
     return r.mbps+' Mbps each way · Upload dropped '+size(r.upload)+' · Download dropped '+size(r.download)
   }
   if(tool==='console'){
     const {status,text,exit}=await run('logs')
     const out=$('[data-output]'),bottom=out.scrollTop+out.clientHeight>=out.scrollHeight-26
     $('[data-power]').textContent=status+(status==='exited'?' · '+exit:'')
     const body=text||'No output yet.'
     if(out.textContent!==body)out.textContent=body
     if(bottom)out.scrollTop=out.scrollHeight
   }else if(tool==='sftp'){
     const v=await run('sftp')
     $('[data-ssh]').textContent=v.active?'Port '+v.port+' · '+v.fingerprint+' · Expires '+date(Date.parse(v.started)+1800000):'No active session.'
     $('[data-key]').hidden=v.active
   }else if(tool==='backups'){
     const {items}=await run('backups')
     $('[data-list]').replaceChildren()
     if(!items.length)$('[data-list]').textContent='No snapshots yet.'
     for(const b of items){
       const manage=async op=>{
         if(!confirm(op==='restore'?'Replace the current server files with this snapshot?':'Permanently delete this snapshot?'))return
         await run(op,{backup:b.id,confirm:op})
         await refresh()
         return op==='restore'?'Snapshot restored. Start the server when ready.':'Snapshot deleted.'
       }
       row(date(b.at),size(b.bytes)+(b.sealed?' · SHA-256 checked on restore':' · Legacy archive'),[button('Restore',()=>manage('restore')),button('Delete',()=>manage('dropBackup'))])
     }
   }else if(tool==='files'){
     const {items}=await run('list',{path})
     $('[data-path]').textContent='/'+path
     $('[data-list]').replaceChildren()
     if(!items.length)$('[data-list]').textContent='Empty folder.'
     for(const file of items){
       const target=child(file.name),actions=[]
       if(file.type==='folder')actions.push(button('Open',()=>changeFolder(target)))
       if(file.type==='file'){
         if(file.bytes<=1048576)actions.push(button('Edit',()=>edit(target)))
         if(file.bytes<=16777216)actions.push(button('Download',async()=>{
           const r=await run('read',{path:target})
           const data=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0))
           const a=document.createElement('a')
           a.download=file.name;a.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
           a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000)
         }))
       }
       actions.push(button('Rename',async()=>{
         const name=prompt('New name',file.name)
         if(name&&file.name!==name){await run('rename',{path:target,name});await refresh()}
       }),button('Delete',async()=>{
         if(confirm('Permanently delete '+target+'?')){await run('delete',{path:target,confirm:'delete'});await refresh()}
       }))
       row(file.name,file.type==='file'?size(file.bytes):file.type,actions)
     }
   }
 }
 function closeEditor(){
   if(editing!==null&&$('[data-text]').value!==$('[data-text]').defaultValue&&!confirm('Discard unsaved edits?'))return false
   $('[data-edit]').hidden=true;editing=null
   return true
 }
 async function changeFolder(target){
   if(!closeEditor())return
   const old=path;path=target
   try{await refresh()}catch(e){path=old;throw e}
 }
 async function edit(target,fresh=false){
   if(!closeEditor())return
   let source=''
   hash=null
   if(!fresh){
     const r=await run('read',{path:target})
     source=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)))
     if(source.includes('\0'))throw Error('Use Download for binary files.')
     hash=r.hash
   }
   editing=target
   $('[data-edit]').hidden=false;$('[data-title]').textContent=target
   $('[data-text]').defaultValue=source;$('[data-text]').value=source
   $('[data-text]').focus()
 }
 function base64(bytes){
   let s=''
   for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
   return btoa(s)
 }
 const click=async op=>{
   if(op==='up')return changeFolder(path.split('/').slice(0,-1).join('/'))
   if(op==='reload')return refresh()
   if(op==='close'){closeEditor();return}
   if(op==='save'){
     const data=base64(new TextEncoder().encode($('[data-text]').value))
     await run('write',{path:editing,hash,data})
     editing=null;closeEditor();await refresh();return 'File saved.'
   }
   if(op==='new'||op==='mkdir'){
     const name=prompt(op==='new'?'Filename':'Folder name')
     if(!name)return
     if(op==='new')return edit(child(name),true)
     await run('mkdir',{path:child(name)})
   }else{
     if(op==='kill'&&!confirm('Force the process to exit without saving?'))return
     if(op==='issue'&&!confirm('Replace any existing API key?'))return
     const args={confirm:op}
     if((op==='start'||op==='restart')&&area.hasAttribute('data-minecraft')){
       args.consent=await minecraftPrompt({action:op,target:id,name:area.dataset.minecraft,detail:area.dataset.mcProfile,
         button:op==='start'?'Start server':'Restart server'})
       if(!args.consent)return 'Cancelled. Server unchanged.'
     }
     const v=await run(op,args)
     if(op==='issue'||op==='revoke'){
       const out=$('[data-token]')
       out.hidden=!v.value;out.textContent=v.value||''
       return v.value?'Copy this private key now. Expires '+date(v.expires):'Key revoked.'
     }
   }
   await refresh()
   return 'Completed.'
 }
 for(const b of area.querySelectorAll('[data-operation]'))b.addEventListener('click',()=>work(()=>click(b.dataset.operation)))
 $('[data-upload]')?.addEventListener('change',e=>{
   const file=e.target.files[0];e.target.value=''
   if(!file)return
   work(async()=>{
     if(file.size>16777216)throw Error('Use SFTP for larger files.')
     await run('write',{path:child(file.name),data:base64(new Uint8Array(await file.arrayBuffer()))})
     await refresh();return 'Uploaded '+file.name
   })
 })
 for(const el of area.querySelectorAll('form'))el.addEventListener('submit',e=>{
   e.preventDefault()
   const args=Object.fromEntries(new FormData(el))
   work(async()=>{
     await run(tool==='console'?'command':'sftpOpen',args)
     el.reset();await refresh()
     return tool==='console'?'Command sent.':'SFTP opened.'
   })
 })
 work(refresh)
 if(tool==='console'){
   let polling=false
   setInterval(async()=>{
     if(document.hidden||busy||polling)return
     polling=true
     try{await refresh()}catch{if(!busy)$('[data-power]').textContent='Reconnecting…'}
     finally{polling=false}
   },3000)
 }

})
