const NodeKit=(()=>{

 const skins={ember:['Ember','#ff6936'],iris:['Iris','#b69afe'],lagoon:['Lagoon','#59e1c0'],sky:['Sky','#75baff'],sakura:['Sakura','#ff92bc'],frost:['Frost','#d8e3ef']}
 const patterns=['none','subtle','bold'],pages=['Overview','Settings','Configuration','Allocations','Servers']
 const fields=['Name','Location','Hostname','Connection','Daemon port','SFTP port','Memory (MB)','Disk (MB)','Memory over-allocation (%)','Disk over-allocation (%)','Server data path','Upload limit (MB)','Access','Proxy','Maintenance']
 const choices={3:['HTTPS','HTTP'],12:['Public','Private'],13:['Direct','Behind proxy'],14:['Off','On']}
 const limits={4:[1,65535],5:[1,65535],6:[1,4194304],7:[1,10485760],8:[0,500],9:[0,500],11:[1,1048576]}
 const initial=['','','','HTTPS','8080','2022','32768','204800','0','0','/var/lib/sysactyl/servers','100','Public','Direct','Off']
 const e=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
 class Notice extends Error {}
 function ensure(ok,why){if(!ok)throw new Notice(why)}
 function address(raw){
   const x=(raw||'').trim()
   if(/^(?:\d{1,3}\.){3}\d{1,3}$/.test(x)&&x.split('.').every(t=>+t<=255&&String(+t)===t))return x
   if(/^[a-f\d:]+$/i.test(x)&&x.includes(':'))try{return new URL(`http://[${x}]/`).hostname.slice(1,-1)}catch{}
   throw new Notice('Enter a valid IPv4 or IPv6 address.')
 }
 const host=x=>x.length<=253&&x.split('.').every(v=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(v))
 function ports(raw){
   const set=new Set()
   for(const val of (raw||'').split(',')){
    const r=val.trim().match(/^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/)
    ensure(r,'Enter comma-separated ports or a range like 25565-25575.')
    const lo=+r[1],hi=Number(r[2]||lo)
    ensure(lo>=1&&lo<=hi&&hi<=65535,'Use ascending ports from 1 to 65535.')
    ensure(set.size+hi-lo<512,'Select up to 512 ports at once.')
    for(let n=lo;n<=hi;n++){ensure(!set.has(n),`Port ${n} appears twice.`);set.add(n)}
   }
   return [...set].sort((a,b)=>a-b)
 }
 const key=a=>`${a.ip}|${a.port}`
 const endpoint=a=>(a.alias||(a.ip.includes(':')?'['+a.ip+']':a.ip))+':'+a.port
 const hosted=(n,list)=>list.filter(v=>v.node===n.id||n.ports.some(a=>a.server===v.id))
 const usage=(n,list)=>{
   const set=hosted(n,list)
   return {ram:set.reduce((s,v)=>s+v.ram*1024,0),disk:set.reduce((s,v)=>s+v.disk*1024,0),servers:set.length,used:n.ports.filter(a=>a.server).length}
 }
 const fits=(n,ram,disk)=>ram<=n.v[6]*(1+n.v[8]/100)&&disk<=n.v[7]*(1+n.v[9]/100)
 const style=p=>{
   ensure(Object.hasOwn(skins,p.skin)&&patterns.includes(p.pattern),'Select a theme and a dot style.')
   return {skin:p.skin,pattern:p.pattern}
 }
 const operations=['nodeCreate','nodeEdit','nodeDelete','nodeAdd','nodePort','nodeRemove','nodeRelease','nodeToggle']
 function change(fleet,list,p,newId){
   const id=p.id,create=p.do==='nodeCreate',n=create?null:fleet.find(x=>x.id===id)
   ensure(operations.includes(p.do)&&(create||n),'Choose an existing node.')
   const result=(message,tab='Allocations')=>({id:n?.id||newId,tab,message})
   if(create||p.do==='nodeEdit'){
     const v=fields.map((label,i)=>{
       let value=(p['f'+i]||'').trim()
       ensure(value.length&&value.length<=180&&!/[\x00-\x1f]/.test(value),'Check '+label.toLowerCase()+'.')
       if(choices[i])ensure(choices[i].includes(value),'Invalid option.')
       if(limits[i]){
        let [a,b]=limits[i]
        ensure(/^\d+$/.test(value)&&+value>=a&&+value<=b,`${label} must be between ${a} and ${b}.`)
        return String(+value)
       }
       return value
     })
     ensure(v[0].length<=55&&v[1].length<=65,'Shorten the node name or location.')
     ensure(host(v[2]),'Enter a hostname without a scheme or path.')
     ensure(v[10].startsWith('/')&&!v[10].split('/').includes('..'),'Use an absolute data path.')
     ensure(v[4]!==v[5],'Daemon and SFTP ports must differ.')
     ensure(!fleet.some(x=>x!==n&&(x.v[0].toLowerCase()===v[0].toLowerCase()||x.v[2].toLowerCase()===v[2].toLowerCase()&&x.v[4]===v[4])),'That name or daemon address is already in use.')
     if(create)fleet.push({id:newId,v,ports:[]})
     else{
       const used=usage(n,list)
       ensure(fits({v},used.ram,used.disk),'Capacity would fall below the reserved resources.')
       n.v=v
     }
     return result(create?'Node created':'Node settings saved',create?'Overview':'Settings')
   }
   if(p.do==='nodeDelete'){
     ensure(!hosted(n,list).length&&!n.ports.length,'Move the servers and remove all allocations first.')
     ensure(p.confirm===n.v[0],'Type the node name to confirm.')
     fleet.splice(fleet.indexOf(n),1)
     return {message:'Node removed',id:'',tab:''}
   }
   if(p.do==='nodeToggle'){
     n.v[14]=n.v[14]==='On'?'Off':'On'
     return result(n.v[14]==='On'?'Maintenance enabled':'Maintenance disabled','Overview')
   }
   const alias=(p.alias||'').trim()
   ensure(!alias||host(alias),'Enter a valid hostname or leave the alias empty.')
   if(p.do==='nodeAdd'){
     let ip=address(p.ip),values=ports(p.ports)
     ensure(n.ports.length+values.length<=4096,'This node holds up to 4,096 allocations.')
     const existing=new Set(n.ports.filter(a=>a.ip===ip).map(a=>a.port))
     for(const port of values)ensure(!existing.has(port),`Port ${port} already exists on ${ip}. No ports were added.`)
     n.ports.push(...values.map(port=>({ip,port,alias,server:''})))
     n.ports.sort((a,b)=>a.ip.localeCompare(b.ip)||a.port-b.port)
     return result(`Added ${values.length} ${values.length===1?'allocation':'allocations'}`)
   }
   if(p.do==='nodeRemove'){
     const ip=address(p.ip),values=ports(p.ports),entries=values.map(port=>n.ports.find(a=>a.ip===ip&&a.port===port))
     ensure(entries.every(v=>v&&!v.server),'Only existing, unassigned ports can be removed. No changes made.')
     n.ports=n.ports.filter(a=>!entries.includes(a))
     return result('Unassigned ports removed')
   }
   const a=n.ports.find(x=>key(x)===p.portKey)
   ensure(a&&String(a.server||'')===(p.expected||''),'Allocation changed. Reload this page.')
   const prev=list.find(v=>v.id===a.server)
   if(p.do==='nodeRelease'){
     ensure(!a.server||prev?.primary!==key(a),'Choose a different primary port on the server first.')
     if(a.server){a.server='';return result('Port released')}
     n.ports.splice(n.ports.indexOf(a),1);return result('Allocation removed')
   }
   if(!a.server&&p.server){
     const server=list.find(v=>v.id===p.server)
     ensure(server&&(!server.node||server.node===id),'Choose a server on this node.')
     ensure(n.v[14]!=='On','Maintenance is enabled.')
     ensure(n.ports.filter(x=>x.server===server.id).length<(server.limit??4096),'This server is at its allocation limit.')
     if(!server.node){
       const used=usage(n,list)
       ensure(fits(n,used.ram+server.ram*1024,used.disk+server.disk*1024),'The server exceeds node capacity.')
     }
     a.server=p.server
   }
   a.alias=alias
   return result('Allocation saved')
 }


 const paths={plus:'M12 5v14M5 12h14',back:'M15 6l-6 6 6 6',next:'M9 6l6 6-6 6',server:'M3 4h18v6H3zm0 10h18v6H3zM6 7h1m-1 10h1',ports:'M5 7h14M5 17h14M8 4v6m8 4v6',check:'M4 12l5 5L20 6',paint:'M12 21a9 9 0 1 1 9-9c0 5-7 1-7 5 0 2 2 4-2 4M6 11h.4m2-4h.4m4-1h.4m3 3h.4'}
 const ic=name=>`<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
 const rack=`<svg class="nk-rack" viewBox="0 0 112 98" fill="none" aria-hidden="true">${[46,26,6].map(y=>`<g transform="translate(3 ${y})" stroke="var(--nk-bg)" stroke-width="2.2" stroke-linejoin="round"><path d="M5 17 49 2l51 12v14L56 46 5 32Z" fill="var(--nk-tint)"/><path d="M5 17l51 13 44-16L49 2Z" fill="var(--nk-accent)"/><path d="M5 17v15l51 14V30Z" fill="var(--nk-accent)"/><path d="M12 26l3 .9m4 1 3 .8m10 3 16 4" stroke-width="3"/><path d="m63 34 27-10" stroke="var(--nk-accent)" stroke-width="2.25" stroke-dasharray="2 2"/></g>`).join('')}</svg>`
 const hidden=o=>Object.entries(o).map(([k,v])=>`<input type="hidden" name="${k}" value="${e(v)}">`).join('')
 const form=(action,b,params={},cl='')=>`<form class="nk-form ${cl}" method="post" action="/action" data-nk>${hidden({do:action,...params})}${b}</form>`
 const button=(label,cls='')=>`<button type="submit" class="nk-btn ${cls}">${label}</button>`
 const field=(k,label,val='',hint='',args='required')=>`<label>${e(label)}<input name="${k}" placeholder="${e(hint)}" ${args} value="${e(val)}"></label>`
 const select=(k,label,opts,val='')=>`<label>${e(label)}<select name="${k}">${opts.map(opt=>{const [v,l]=Array.isArray(opt)?opt:[opt,opt];return `<option value="${e(v)}"${v===val?' selected':''}>${e(l)}</option>`}).join('')}</select></label>`
 const card=(title,b,cls='')=>`<section class="nk-card ${cls}">${title?`<h3>${e(title)}</h3>`:''}${b}</section>`
 const q=(k,v)=>`<div class="nk-kv"><span>${e(k)}</span><b>${e(v)}</b></div>`
 const gb=mb=>Number((mb/1024).toFixed(2))+' GB'
 const status=n=>`<span class="nk-state ${n.v[14]==='On'?'nk-off':''}">${n.v[14]==='On'?'Maintenance':'Available'}</span>`
 const meter=(a,b,label)=>`<div class="nk-meter" aria-label="${e(label)}" role="meter" aria-valuemin="0" aria-valuemax="${b||1}" aria-valuenow="${Math.min(a,b)}">${Array.from({length:28},(_,i)=>`<i${i*b<a*28?' class="nk-used"':''}></i>`).join('')}</div>`
 function appearance(current={}){
   const skin=Object.hasOwn(skins,current.skin)?current.skin:'ember'
   const pat=patterns.includes(current.pattern)?current.pattern:'subtle'
   const options=Object.entries(skins).map(([k,[label]])=>`<label class="nk-option" data-choice="${k}"><input type="radio" name="skin" value="${k}" ${skin===k?'checked':''}><span class="nk-sample"><i></i><i></i><i></i><i></i><i></i></span><b>${label}${ic('check')}</b></label>`).join('')
   const dots=patterns.map((k,i)=>`<label class="nk-option"><input type="radio" name="pattern" value="${k}" ${pat===k?'checked':''}><span class="nk-texture nk-tex-${k}"></span><b>${['Solid','Fine dots','Bold dots'][i]}${ic('check')}</b></label>`).join('')
   return `<div class="nk nk-looks">${form('appearance',card('Color theme',`<div class="nk-swatches">${options}</div>`)+card('Background',`<div class="nk-swatches">${dots}</div>`)+`<div class="nk-tools">${button('Save appearance','nk-primary')}</div>`)}</div>`
 }


 function html({fleet,list,local=false,id='',tab='Overview',filter='all',offset=1,demo=false,defaults=initial}){
  const n=fleet.find(x=>x.id===id),isNew=id==='new'
  const root=demo?'#Admin/Nodes':'/nodes'
  const url=(node,section='Overview',tail='')=>root+'/'+node+'/'+(demo?section:section.toLowerCase())+tail
  const anchor=(to,label,cls='')=>`<a href="${e(to)}" class="nk-btn ${cls}">${label}</a>`
  const shell=body=>`<div class="nk">${body}</div>`
  const back=`<a class="nk-back" href="${root}">${ic('back')} All nodes</a>`
  if(!n&&!isNew){
    const rows=fleet.map(node=>{
      const u=usage(node,list),v=node.v
      return `<a class="nk-unit" href="${url(node.id)}"><div class="nk-id">${rack}<div><b>${e(v[0])}</b><small>${e(v[1])} · ${e(v[2])}</small></div></div>${status(node)}<div class="nk-unit-mem"><small>Memory</small>${gb(u.ram)} <span>/ ${gb(v[6])}</span>${meter(u.ram,+v[6],'Memory')}</div><div><small>Servers</small>${u.servers}</div><div><small>Free ports</small>${node.ports.length-u.used}</div>${ic('next')}</a>`
    }).join('')
    return shell(`<div class="nk-top"><div><h2>Nodes</h2><p>${fleet.length} configured · ${fleet.reduce((s,x)=>s+x.ports.length,0)} allocations</p></div>${anchor(root+'/new',ic('plus')+'New node','nk-primary')}</div>`+(rows?`<div class="nk-index">${rows}</div>`:card('Create your first node','<p>Add a host, then assign its IP addresses and ports.</p>')))
  }
  const v=n?n.v:defaults
  const nav=t=>url(id,t)
  const header=isNew?back+'<h2>New node</h2>':back+`<div class="nk-head">${rack}<div><div class="nk-title"><h2>${e(v[0])}</h2>${status(n)}</div><p>${e(v[1])} <span>·</span> ${e(v[2])}</p></div></div><div class="nk-tabs">${pages.map(t=>`<a href="${nav(t)}" ${tab===t?'aria-current="page"':''}>${t}</a>`).join('')}</div>`
  const view=b=>shell(header+b)
  if(isNew||tab==='Settings'){
    const draw=i=>choices[i]?select('f'+i,fields[i],choices[i],v[i]):field('f'+i,fields[i],v[i],['Dhaka 01','Dhaka, BD','bd01.example.com'][i],limits[i]?`type="number" min="${limits[i][0]}" max="${limits[i][1]}" required`:'maxlength="180" required')
    const pair=indices=>`<div class="nk-pair">${indices.map(draw).join('')}</div>`
    const fieldsForm=form(isNew?'nodeCreate':'nodeEdit',`<div class="nk-pair">${card('Node details',pair([0,1])+draw(2)+pair([3,12,4,5,13,14]))}${card('Capacity',pair([6,7,8,9])+draw(10)+draw(11))}</div><div class="nk-tools">${button(isNew?'Create node':'Save settings','nk-primary')}</div>`,{id})
    const remove=isNew?'':`<details class="nk-more"><summary>Remove node</summary>${n.ports.length||hosted(n,list).length?'<p>Move the servers and remove all allocations first.</p>':form('nodeDelete',field('confirm','Type '+v[0]+' to confirm')+button('Remove node','nk-remove'),{id})}</details>`
    return view(fieldsForm+remove)
  }
  const u=usage(n,list)
  if(tab==='Overview'){
    const metrics=[['Memory',u.ram,+v[6]],['Storage',u.disk,+v[7]],['Ports',u.used,n.ports.length]]
    return view(`<div class="nk-three">${metrics.map(([label,a,b],i)=>card(label,`<div class="nk-total">${i===2?a:gb(a)} <small>/ ${i===2?b:gb(b)}</small></div>${meter(a,b,label)}`)).join('')}</div><div class="nk-pair">${card('Node information',q('Location',v[1])+q('Hostname',v[2])+q('Access',v[12])+q('Maintenance',v[14])+form('nodeToggle',button(v[14]==='On'?'End maintenance':'Enable maintenance'),{id}))}${card('Hosting',`<a class="nk-jump" href="${nav('Allocations')}">${ic('ports')}<div><b>Allocations</b><small>${n.ports.length-u.used} free · ${u.used} assigned</small></div>${ic('next')}</a><a class="nk-jump" href="${nav('Servers')}">${ic('server')}<div><b>Servers</b><small>${u.servers} on this node</small></div>${ic('next')}</a>${anchor(nav('Settings'),'Edit node settings')}`)}</div>`)
  }
  if(tab==='Configuration'&&local){
    return view(card('Sysactyl daemon',q('Control channel','Local Unix socket')+q('File storage','Dedicated Docker volumes')+q('SFTP','Temporary key-only port per server')+q('Browser upload','16 MiB')+anchor('/engine','Deployment settings','nk-primary')))
  }
  if(tab==='Configuration'){
    return view(`<div class="nk-pair">${card('Connection',q('Daemon',v[3].toLowerCase()+'://'+v[2]+':'+v[4])+q('SFTP',v[2]+':'+v[5])+q('Proxy',v[13])+q('Upload limit',v[11]+' MB')+anchor(nav('Settings'),'Edit connection'))}${card('Configuration reference',`<pre>${e(JSON.stringify({host:v[2],tls:v[3]==='HTTPS',api_port:+v[4],sftp_port:+v[5],data:v[10]},null,2))}</pre><p>Reference only. These settings do not connect to a daemon.</p>`)}</div>`)
  }
  if(tab==='Servers'){
    return view(card(`Servers on ${v[0]}`,hosted(n,list).map(s=>{
     const assigned=n.ports.filter(x=>x.server===s.id)
     return `<div class="nk-service"><div><b>${e(s.name)}</b><small>${e(s.owner)} · ${s.ram} GB memory · ${s.disk} GB disk</small><small>${assigned.map(x=>e(endpoint(x))).join(', ')||'No ports'}</small></div>${anchor(demo?'#Cloud/Servers/'+s.id+'/Console':'/queue',demo?'Console':'Manage link')}</div>`
    }).join('')||'<p>No servers assigned to this node.</p>')+anchor(nav('Allocations'),'Manage allocations','nk-primary'))
  }
  const candidates=list.filter(s=>(!s.node||s.node===id)&&n.ports.filter(a=>a.server===s.id).length<(s.limit??4096))
  const segment=(part,num=1)=>nav('Allocations')+(demo?`/${part}/${num}`:`?filter=${part}&p=${num}`)
  const pane=['all','free','assigned'].includes(filter)?filter:'all'
  const entries=n.ports.filter(a=>pane==='all'||(pane==='assigned')===!!a.server)
  const numPages=Math.max(1,Math.ceil(entries.length/10)),current=Math.min(numPages,Math.max(1,parseInt(offset,10)||1))
  const filters=`<div class="nk-filter">${['all','free','assigned'].map((k,i)=>`<a href="${segment(k)}" ${k===pane?'aria-current="page"':''}>${['All','Free','Assigned'][i]} <span>${[n.ports.length,n.ports.length-u.used,u.used][i]}</span></a>`).join('')}</div>`
  const addresses=entries.slice((current-1)*10,current*10).map(a=>{
    const s=list.find(v=>v.id===a.server)
    const params={id,portKey:key(a),expected:a.server||''},primary=s?.primary===key(a)
    const chooser=s?`<p>Assigned to ${e(s.name)}${primary?' · Primary address':''}</p>`:select('server','Assign to server',[['','Keep available'],...candidates.map(v=>[v.id,v.name+' · '+v.owner])])
    const edit=form('nodePort',field('alias','Alias',a.alias,'Optional hostname','maxlength="180"')+chooser+button('Save','nk-primary'),params)
    const release=primary?'<p>Choose a different primary address on the server before releasing this port.</p>':form('nodeRelease',button(s?'Release port':'Remove port','nk-remove'),params)
    return `<details class="nk-port"><summary><div><b>${e(a.ip)}</b><small>${e(a.alias||'')}</small></div><code>${a.port}</code><span class="${s?'nk-linked':''}">${e(s?.name||'Free')}</span>${ic('next')}</summary><div class="nk-detail">${edit}${release}</div></details>`
  }).join('')
  const pager=numPages>1?`<div class="nk-page">${current>1?anchor(segment(pane,current-1),'Previous'):''}<small>${current} / ${numPages}</small>${current<numPages?anchor(segment(pane,current+1),'Next'):''}</div>`:''
  const ipField=field('ip','IP address',n.ports[0]?.ip||'','192.0.2.5')
  const portField=field('ports','Ports','','25565, 25570-25580')
  const addForm=form('nodeAdd',ipField+field('alias','Alias (optional)','','play.example.com','maxlength="180"')+portField+'<small>Separate ports with commas. Use a dash for a range of up to 512 ports.</small>'+button(ic('plus')+'Add ports','nk-primary'),{id})
  const add=card('Add allocations',addForm,'nk-widescreen')+'<details class="nk-more nk-mobile-add"><summary>＋ Add allocations</summary>'+addForm+'</details>'
  const remove=`<details class="nk-more"><summary>Remove free ports</summary>${form('nodeRemove',ipField+portField+button('Remove ports','nk-remove'),{id})}</details>`
  return view(`<div class="nk-alloc">${card('',filters+(addresses?`<div class="nk-labels"><span>IP / Alias</span><span>Port</span><span>Server</span></div>`+addresses:'<p>No matching allocations yet.</p>')+pager,'nk-addresses')}<div class="nk-side">${add}${n.ports.length?remove:''}</div></div>`)
 }
 return {skins,style,appearance,html,pages,fields,change,initial,ports,address,host,hosted,key,usage,fits,Notice,operations,endpoint,ic}

})()

export {NodeKit}

