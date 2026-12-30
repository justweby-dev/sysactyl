'use strict'
;document.querySelectorAll('[data-egg-selector]').forEach(select=>{
 const form=select.form,search=form.querySelector('[data-egg-search]'),summary=form.querySelector('[data-egg-summary]')
 const options=[...select.options],submit=form.querySelector('button[type="submit"],button:not([type])')
 search.hidden=false
 const filter=()=>{
   const q=search.querySelector('input').value.trim().toLowerCase()
   const before=select.value
   const matches=options.filter(x=>[x.textContent,x.dataset.nest,x.dataset.method].join(' ').toLowerCase().includes(q))
   select.replaceChildren(...matches)
   if(matches.some(x=>x.value===before))select.value=before
   submit.disabled=!matches.length
   if(!matches.length)summary.textContent='No matching eggs. Try a game name or clear the filter.'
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
   const agreement=form.querySelector('[data-agreement]')
   if(agreement){
     agreement.hidden=eula!=='yes'
     form.elements.eula.required=!agreement.hidden
     form.elements.eula.checked=false
   }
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
     const v=await run(op,{confirm:op})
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
