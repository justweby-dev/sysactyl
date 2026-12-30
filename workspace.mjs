import {cloudPages} from './native.mjs'
import {icons} from './icons.mjs'
import {NodeKit} from './nodekit.mjs'
const esc=s=>String(s??'').replace(/[&"<>']/g,k=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;',"'":'&#39;'}[k]))

const glyph={
 ...icons, Pulse:'M2 12h5l3-9 4 18 3-9h5',
 Memory:'M2 6h20v11H2zM6 10v3m4-3v3m4-3v3m4-3v3M6 17v2m12-2v2',
 Disk:'M3 14l3-9h12l3 9M3 14h18v6H3zM6 17h1m2 0h1',
 Network:'M3 8h17l-4-4m5 12H4l4 4',
 Search:'M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0zm-2 6 5 5',
 Arrow:'M9 5l7 7-7 7', Menu:'M4 6h16M4 12h16M4 18h16', Close:'M5 5l14 14M19 5 5 19',
 Links:'M8 16l8-8M5 12 3 14a5 5 0 0 0 7 7l3-3M11 6l3-3a5 5 0 0 1 7 7l-2 2',
 Download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 Loop:'M20 11a8 8 0 1 0-2 6m2-11v5h-5',
 Book:'M3 4h6q3 0 3 3 0-3 3-3h6v15h-6q-3 0-3 2 0-2-3-2H3zM12 7v14',
 Clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM12 6v6l4 2',
 Check:'M5 12l5 5L20 7',
 Sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 Power:'M12 2v9M6 6a9 9 0 1 0 12 0',
 Terminal:'M3 4h18v16H3zM7 8l4 4-4 4m6 0h4',
 Bank:'M3 9h18L12 3zM5 12v6m7-6v6m7-6v6M3 21h18'
}
const pic=name=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${glyph[name]||icons.Overview}"/></svg>`
const cloud=[['Workspace',['home','resources','servers','requests']],['Billing',['wallet','earn','store','cart','orders','history']],['My account',['support','account','appearance']]]
const panel=[['Game hosting',['servers','request','requests','usage']],['Account',['resources','support','account','appearance']]]
const admin=[['Overview',['manage','system','monitors','connections']],['Infrastructure',['nodes','queue','engine','templates','automation','profile','hosting']],['Community',['users','transactions','vouchers','prices','campaigns','conversions']],['Administration',['policy','policies','inbox','desk','audit']]]
const adminPages=admin.flatMap(v=>v[1]).filter(k=>k!=='inbox')
function navigation({u,c,active,path,menu,brand}){
 const owner=u.role==='Owner',staff=u.role==='Staff',isAdmin=adminPages.includes(active)||active==='inbox'&&owner
 const space=isAdmin?'Admin':!c.cloud?'Servers':['request','servers','requests','usage'].includes(path.split('/')[1])?'Servers':'Cloud'
 const zones=[...(c.cloud?[['Cloud','/','Cloud']]:[]),['Servers','/servers','Servers'],...(owner?[['Admin','/manage','Admin']]:[])]
 const tabs=`<div class="sx-zones">${zones.map(([name,href,i])=>`<a ${name===space?'aria-current="page"':''} href="${href}">${pic(i)}${name}</a>`).join('')}</div>`
 const visible=k=>(c.cloud||(!cloudPages.includes(k)&&k!=='home'))&&(!c.native||c.panel||!['profile','automation'].includes(k))
 const sections=(space==='Admin'?admin:space==='Servers'?panel:cloud).map(([t,keys])=>[t,keys.filter(visible)]).filter(a=>a[1].length)
 const link=(k,title)=>{
  const [label,art]=menu[k]
  const selected=active===k&&!(k==='servers'&&path==='/request')
  return `<a ${selected?'aria-current="page"':''} href="${k==='home'?'/':'/'+k}">${k==='appearance'?NodeKit.ic('paint'):pic(art)}<span>${esc(title||(!c.cloud&&k==='users'?'Users':label))}</span></a>`
 }
 const menuBody=sections.map(([t,keys])=>`<small>${t}</small>${keys.map(k=>link(k)).join('')}`).join('')
 const more=`<small>Help</small><a href="/guide">${pic('Book')}Guide</a>`
 const sidebar=menuBody+(staff?link('inbox'):'')+more
 const search=`<button type="button" class="quick-find js" aria-label="Find a page" data-find>${pic('Search')}<span>Find a page</span><kbd>Ctrl K</kbd></button>`
 const available=[...new Set([...cloud,...panel,...(owner?admin:[])].flatMap(row=>row[1]).concat(staff?['inbox']:[]).filter(visible))]
 const dialog=`<dialog class="sx-find" aria-label="Find a page"><div>${pic('Search')}<input placeholder="Search pages" aria-label="Search pages" type="search" autocomplete="off"><button type="button" aria-label="Close search" data-close>${pic('Close')}</button></div><nav>${available.map(k=>link(k)).join('')}</nav><p hidden>No matching pages.</p></dialog>`
 const top=`<aside>${brand}<nav>${sidebar}</nav><a class="who" href="/account"><b>${esc(u.name[0].toUpperCase())}</b><div><strong>${esc(u.name)}</strong><small>${esc(u.role)}</small></div>${pic('Arrow')}</a></aside>
 <header><details><summary aria-label="Navigation">${pic('Menu')}</summary><nav>${tabs}${sidebar}</nav></details>${brand}${tabs}<div class="actions">${search}${c.cloud?`<a class="wallet-pill" href="/wallet">${pic('Wallet')}${u.credits} cr</a>`:''}<a href="/account" class="who-mini" aria-label="Account">${esc(u.name[0].toUpperCase())}</a></div></header>${dialog}`
 const dock=!c.cloud?(space==='Admin'?[['servers','Servers'],['manage','Admin'],['system','Health'],['nodes','Nodes'],['users','Users']]:[['servers','Servers'],['request','Create'],['usage','Stats'],['support','Tickets'],owner?['manage','Admin']:['account','Account']]):space==='Admin'?[['home','Cloud'],['manage','Admin'],['system','Health'],['nodes','Nodes'],['users','Users']]:[['home','Cloud'],['servers','Servers'],['store','Store'],['wallet','Wallet'],owner?['manage','Admin']:['support','Tickets']]
 return {top,space,bottom:`<nav class="dock">${dock.map(([k,t])=>link(k,t)).join('')}</nav>`}
}
const levels={slots:['Server slots','Servers'],ram:['Memory','Memory'],disk:['Storage','Disk']}
function quotas(u,free){
 return `<div class="sx-quotas">${Object.entries(levels).map(([k,[label,art]])=>{
  const left=free[k],max=u[k],fraction=max?Math.round(left/max*100):0
  return `<a class="quota" href="/resources"><span>${pic(art)}${label}</span><strong>${left}<small> / ${max}${k!=='slots'?' GB':''}</small></strong><small>Available</small><div class="quota-dial"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18"/><circle class="amount" pathLength="100" stroke-dasharray="${fraction} 100" cx="22" cy="22" r="18"/></svg><b>${fraction}%</b></div></a>`
 }).join('')}</div>`
}
function blank(title,description,action='',kind='Servers'){
 return `<section class="sx-blank"><div class="empty-symbol">${pic(kind)}</div><div><h2>${esc(title)}</h2><p>${esc(description)}</p></div>${action}</section>`
}
const names={cpu:['CPU','Limits'],memory:['Memory','Memory'],traffic:['Network','Network'],storage:['Storage','Disk']}
function charts({base,api,detail='',version='panel',canRead=true}){
 const sys=version==='panel',local=version==='native'
 const texts=sys?['CPU time used by the Sysactyl process. 100% equals one logical core.','Resident memory used by this Node.js process.','Incoming and outgoing traffic over the panel’s HTTP sockets.','Space used by the database, journal and shared memory files.']:['Container CPU usage. 100% equals one logical core.','Memory in use on the game server.','Transfer rates between two readings of the container’s network counters.','Disk space in use on this game server.']
 const subs=sys?['Process · 1 core = 100%','Resident memory','Panel HTTP traffic','SQLite files']:['1 core = 100%','Container usage','Inbound and outbound','Game files']
 const fields=Object.entries(names)
 const tabs=!canRead?'':`<div class="sx-subtabs">${[['','Overview'],...fields.map(([k,[t]])=>[k,t])].map(([k,name])=>`<a href="${base}${k?'/'+k:''}" ${detail===k?'aria-current="page"':''}>${name}</a>`).join('')}</div>`
 const buttons=`<div class="graph-tools js"><div class="intervals">${[1,5,15,60].map(n=>`<button type="button" data-span="${n}" aria-pressed="${n===5}">${n===60?'1h':n+'m'}</button>`).join('')}</div><button type="button" data-pause>Pause</button><button type="button" data-export disabled>${pic('Download')} CSV</button></div>`
 const source=sys?'Sysactyl process':local?'Sysactyl daemon':'Game server'
 return `<div class="sx-observe" data-interval="${sys?3000:local?6000:20000}" data-metrics="${canRead?esc(api):''}" data-detail="${detail}">
 ${tabs}<div class="graph-heading"><div><span class="eyeline">${source}</span><div class="graph-status" role="status">${canRead?'Connecting…':'No server connected'}</div></div>${canRead?buttons:''}</div>
 <noscript>Enable JavaScript for live charts.</noscript>
 <div class="chart-grid${detail?' full':''}">${fields.map(([k,[title,symbol]],i)=>detail&&detail!==k?'':`<section class="meter metric-${k}" data-graph="${k}">
 <div class="meter-title"><span>${pic(symbol)}${title}</span>${detail||!canRead?'':`<a href="${base}/${k}" aria-label="View ${title}">${pic('Arrow')}</a>`}</div>
 <div class="meter-number">—</div><small>${subs[i]}</small>
 <div class="plot" tabindex="0" role="img" aria-label="${title} history"><canvas></canvas><div class="chart-tip" hidden></div><div class="chart-blank">${canRead?'Waiting for readings':'No readings yet'}</div></div>
 <div class="meter-caption"><span data-extent>—</span><span data-peak></span></div>
 ${detail?`<p>${texts[i]}</p>`:''}</section>`).join('')}</div>
 <div class="graph-notes"><span>${sys?'Panel service only · 3 second interval':local?'Docker · 6 second interval':'Remote provider · 20 second interval'}</span><span data-up></span></div>
 ${detail?`<section><h2>Recent readings</h2><div class="reading-list"></div></section>`:''}</div>`
}
const detailKeys=Object.keys(names)
function tabs(list,path){
 return `<div class="sx-subtabs">${list.map(([url,text])=>`<a href="${esc(url)}" ${path===url?'aria-current="page"':''}>${esc(text)}</a>`).join('')}</div>`
}
function serverTiles(servers){
 return `<div class="server-list">${servers.map(s=>`<a href="/servers/${s.id}" class="server-tile"><span class="mini-art"></span><div><strong>${esc(s.name)}</strong><small>${esc(s.game)} · ${s.ram} GB RAM · ${s.disk} GB disk</small></div><em data-state="${esc(s.state)}">${esc(s.state)}</em>${pic('Arrow')}</a>`).join('')}</div>`
}


export {pic,quotas,blank,navigation,adminPages,charts,detailKeys,tabs,serverTiles}
