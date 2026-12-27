import {readFileSync} from 'node:fs'
import {Legal,Players} from './features.mjs'
import {NodeKit} from './nodekit.mjs'
import {roles,departments,priorities,states,items} from './shared.mjs'
import {icons} from './icons.mjs'

const esc=s=>String(s??'').replace(/[&"<>']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]||icons.Overview}"/></svg>`
const brand=`<a href="/" class="brand"><i></i>Sysactyl</a>`
const link=(url,label,kind='')=>`<a class="btn ${kind}" href="${esc(url)}">${esc(label)}</a>`
const act=(action,text,contents='',fields={},cls='primary')=>`<form method="post" action="/action"><input type="hidden" name="do" value="${action}">${Object.entries(fields).map(([k,v])=>`<input type="hidden" name="${k}" value="${esc(v)}">`).join('')}${contents}<button class="${cls}">${esc(text)}</button></form>`
const box=(label,body)=>`<section>${label?`<h2>${esc(label)}</h2>`:''}${body}</section>`
const input=(name,label,value='',type='text',attrs='required')=>`<label>${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`
const num=(name,label,value='',min=0,max=1000000)=>input(name,label,value,'number',`inputmode="numeric" min="${min}" max="${max}" required`)
const password=(label='Password',key='password',auto='new-password')=>input(key,label,'','password',`minlength="12" maxlength="128" autocomplete="${auto}" required`)
const nameField=input('name','Username','','text','required autocomplete="username" minlength="3" maxlength="30" pattern="[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,29}"')
const toggle=(key,label,on)=>`<label class="tick"><input type="checkbox" name="${key}" ${on?'checked':''}>${esc(label)}</label>`
const select=(k,label,list,v='')=>`<label>${esc(label)}<select name="${k}">${list.map(x=>{
 const [id,title]=Array.isArray(x)?x:[x,x]
 return `<option value="${esc(id)}" ${String(id)===String(v)?'selected':''}>${esc(title)}</option>`
}).join('')}</select></label>`
const bodyField=`<label>Message<textarea name="body" maxlength="4000" rows="5" required placeholder="Leave out passwords and secret keys."></textarea></label>`
const row=(title,note='',right='')=>`<div class="row"><div><strong>${esc(title)}</strong>${note?`<small>${esc(note)}</small>`:''}</div>${right}</div>`
const empty=message=>`<p>${esc(message)}</p>`
const up=(...blocks)=>`<div class="actions">${blocks.join('')}</div>`
const pair=(...blocks)=>`<div class="grid">${blocks.join('')}</div>`
const date=n=>new Date(n).toISOString().slice(0,16).replace('T',' ')+' UTC'
const many=(list,fn,blank='Nothing here yet.')=>list.map(fn).join('')||empty(blank)
const stat=(title,value)=>`<section class="stat"><small>${esc(title)}</small><strong>${esc(value)}</strong></section>`
const badge=s=>`<em>${esc(s)}</em>`
const shell=(title,body,look={})=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#101112"><link rel="stylesheet" href="/assets.css"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/nodes.css?v=2"><link rel="stylesheet" href="/features.css?v=3"><title>${esc(title)} · Sysactyl</title></head><body data-skin="${esc(look.skin||'ember')}" data-pattern="${esc(look.pattern||'subtle')}">${body}</body></html>`
const auth=(title,body)=>shell(title,`<div class="auth">${brand}${box(title,body)}</div>`)
function signIn(c,create){
 const title=create?'Create account':'Sign in'
 return auth(title,`<p>${esc(c.brand)} · Hosting workspace</p><form method="post" action="/${create?'signup':'login'}">${nameField}${password('Password · 12 characters minimum','password',create?'new-password':'current-password')}<button class="primary">${title}</button></form>${create?link('/login','Back to login'):c.signup?link('/signup','Create account'):''}${Legal.links(false,true)}<div class="sx-policy-links"><a href="/guide">Setup &amp; user guide ↗</a></div>`)
}
const problem=msg=>auth('Request unavailable',`<p>${esc(msg)}</p>${link('/','Go home')}`)
const hero=(title,sub,buttons,style='cloud')=>`<div class="hero ${style}"><small>SYSACTYL / ${style==='admin'?'OWNER WORKSPACE':'CLOUD'}</small><h1>${esc(title)}</h1><p>${esc(sub)}</p>${buttons}</div>`


const intro=readFileSync(new URL('./GUIDE.md',import.meta.url),'utf8').trim().split('\n## ')
const chapters=intro.slice(1).map(ch=>{
 const [label,...lines]=ch.split('\n')
 return {label,body:lines.join('\n').trim()}
})
const printable=(body)=>body.split('```').map((part,i)=>i%2?`<pre tabindex="0"><code>${esc(part.slice(part.indexOf('\n')+1).trimEnd())}</code></pre>`:part.trim().split('\n\n').filter(Boolean).map(x=>`<p>${esc(x)}</p>`).join('')).join('')
function showGuide(path,url){
 const page=Number(path.slice(7)||0)
 const q=(url.searchParams.get('q')||'').trim().slice(0,60)
 const chapter=chapters[page-1]
 const menu=chapters.map((x,i)=>`<a ${page===i+1?'aria-current="page"':''} href="/guide/${i+1}">${esc(x.label)}</a>`).join('')
 const matches=chapters.map((x,i)=>(x.label+' '+x.body).toLowerCase().includes(q.toLowerCase())?`<a href="/guide/${i+1}">${esc(x.label)}<span>↗</span></a>`:'').join('')
 const landing=`<h1>${q?'Search results':'Run your own hosting panel'}</h1>${q?`<p>Results for “${esc(q)}”</p>`:printable(intro[0].split('\n').slice(1).join('\n'))}<div class="sx-chapters">${matches||'<p>Try a different phrase such as DNS, credits or backups.</p>'}</div>`
 const next=page&&page<chapters.length?`<a href="/guide/${page+1}">Next · ${esc(chapters[page].label)} →</a>`:`<a href="/guide">Contents</a>`
 const content=chapter?`<small>CHAPTER ${page} / ${chapters.length}</small><h1>${esc(chapter.label.split(' · ')[1])}</h1>${printable(chapter.body)}<div class="sx-line"><a href="${page<2?'/guide':'/guide/'+(page-1)}">← Back</a>${next}</div>`:landing
 return shell(chapter?.label||'Installation guide',`<div class="sx-public sx-guide"><div class="sx-line">${brand}<a href="/guide">Guide</a><a href="https://github.com/justweby-dev/sysactyl">GitHub ↗</a><a href="/login">Open panel</a></div><div class="sx-guides"><div class="sx-paper"><form method="get" action="/guide"><label>Search the guide<input maxlength="60" type="search" name="q" value="${esc(q)}" placeholder="DNS, players, tickets…"></label><button>Search</button></form><div class="sx-chapters">${menu}</div></div><article class="sx-paper">${content}</article></div>${Legal.links(false,true)}<div class="sx-policy-links"><a href="/guide">Setup &amp; user guide ↗</a></div></div>`)
}

const publicLegal=(state,info,k)=>shell(Legal.titles[k],`<div class="sx-public">${brand}${Legal.view(state,info,k)}</div>`)
const menu={policies:['Policy editor','Settings'],nodes:['Nodes','Nodes'],appearance:['Appearance','Appearance'],
 home:['Dashboard','Home'],servers:['Servers','Servers'],wallet:['Wallet','Wallet'],store:['Store','Store'],cart:['Cart','Cart'],orders:['Orders','Orders'],support:['Tickets','Tickets'],account:['Account','Account'],
 inbox:['Support inbox','Inbox'],manage:['Cloud manager','Manage'],users:['Users & credits','Users'],vouchers:['Vouchers','Vouchers'],transactions:['Transactions','Transactions'],queue:['Server queue','Queue'],policy:['Workspace','Settings'],prices:['Prices & rewards','Pricing'],hosting:['Free plan & uptime','Resources'],desk:['Ticket settings','Tickets'],audit:['Audit log','Activity']
}
const subpages={ticket:'support',new:'support',user:'users',request:'servers',create:'users'}
const publicPages=['home','servers','wallet','store','cart','orders','support','account','appearance']
const adminPages=['manage','nodes','users','transactions','vouchers','queue','prices','hosting','desk','policy','policies','audit']

function render({lawState,directory,bridge,origin,fleet,machines,u,c,path,url,all,get,capacity,cartFor,notFound,permitted,flash}){

 const [,p,id]=path.split('/'),page=p||'home',active=Object.hasOwn(subpages,page)?subpages[page]:page
 const team=u.role!=='Customer',owner=u.role==='Owner',uid=u.id
 notFound(Object.hasOwn(menu,active))
 if(adminPages.includes(active))permitted(owner)
 if(active==='inbox')permitted(team)
 if(id&&page!=='policies'&&!(page==='nodes'&&id==='new'))notFound(/^\d+$/.test(id))
 const nav=(keys,short=false)=>keys.map(k=>`<a ${active===k?'aria-current="page"':''} href="${k==='home'?'/':'/'+k}">${k==='appearance'?NodeKit.ic('paint'):icon(menu[k][1])}${short?({home:"Home",manage:"Cloud",users:"Users",queue:"Queue",inbox:"Inbox"}[k]||menu[k][0]):menu[k][0]}</a>`).join('')
 const group=(title,keys)=>`<small>${esc(title)}</small>${nav(keys)}`
 const sidebar=group('My cloud',publicPages)+(team?group('Support',['inbox']):'')+(owner?group('Owner',adminPages):'')
 const look=get('SELECT skin,pattern FROM preferences WHERE uid=?',uid)||{}
 const cab=(name,content)=>shell(name||'Sysactyl',`<aside>${brand}<nav>${sidebar}</nav></aside><header><details><summary aria-label="Navigation">☰</summary><nav>${sidebar}</nav></details>${brand}<strong>${esc(c.brand)}</strong><div class="actions">${link('/wallet',u.credits+' cr')}${link('/account',u.name)}</div></header><main>${flash?`<p class="flash" role="status">${esc(flash)}</p>`:''}${c.message?`<p class="announcement">${esc(c.message)}</p>`:''}${name?`<h1>${esc(name)}</h1>`:''}${content}${Legal.links(false,true)}<div class="sx-policy-links"><a href="/guide">Setup &amp; user guide ↗</a></div><footer>Sysactyl Community · ${esc(u.role)}</footer></main><nav class="dock">${nav(adminPages.includes(active)?['home','manage','users','queue','inbox']:['home','servers','wallet','store','support'],true)}</nav>`,look)
 if(page==='policies'){
  notFound(!id||id==='profile'||Legal.valid(id))
  const state=lawState()
  return cab('Policy editor',Legal.editor(state,state.profile||Legal.base(c.brand,origin),id||'profile'))
 }
 if(page==='appearance')return cab('Appearance',NodeKit.appearance(look))
 if(page==='nodes'){
   const nodes=fleet(),section=path.split('/')[3]||'overview'
   notFound(!id||id==='new'||nodes.some(n=>n.id===id))
   const tab=NodeKit.pages.find(k=>k.toLowerCase()===section)
   notFound(tab)
   return cab('',NodeKit.html({fleet:nodes,list:machines(nodes),id,tab,offset:url.searchParams.get('p'),filter:url.searchParams.get('filter')}))
 }
 const free=capacity(u)
 const stats=`<div class="stats">${stat('Free slots',`${free.slots} / ${u.slots}`)}${stat('Free RAM',free.ram+' GB')}${stat('Free disk',free.disk+' GB')}</div>`
 const mine=()=>all('SELECT * FROM servers WHERE uid=? ORDER BY id DESC',uid)
 const reservations=()=>many(mine(),v=>row(v.name,`${v.game} · ${v.ram} GB RAM · ${v.state}`,link('/servers/'+v.id,v.state==='Ready'?'Open server':'Details')),'Your first server will appear here.')
 const records=(who=null)=>many(all('SELECT l.*,u.name,a.name actorName FROM ledger l JOIN users u ON u.id=l.uid JOIN users a ON a.id=l.actor WHERE ? IS NULL OR l.uid=? ORDER BY l.id DESC LIMIT 100',who,who),r=>row((who?'':r.name+' · ')+r.reason,date(r.ts)+' · '+r.actorName+' · balance '+r.balance,badge((r.delta>0?'+':'')+r.delta)),'No transactions yet.')
 const count=(table,clause='')=>get(`SELECT count(*) n FROM ${table} ${clause}`).n
 const formBox=(title,content,note='')=>`<div class="narrow">${box(title,(note?empty(note):'')+content)}</div>`
 if(page==='home')return cab('',hero(`${u.name}’s cloud`,`${u.credits} credits · ${c.uptime}`,up(link('/request','Request server'),link('/store','Shop resources')))+stats+box('My servers',reservations())+(team?up(owner?link('/manage','Cloud manager','primary'):'',link('/inbox','Support inbox')):''))
 if(page==='servers'&&!id)return cab('Servers',up(link('/request','Request server','primary'),link('/store','Buy resources'))+stats+box('My servers',reservations()))
 if(page==='request')return cab('Request server',stats+formBox('New request',c.queue?act('request','Join queue',input('name','Server name')+input('game','Game or template','Minecraft Java')+pair(num('ram','Memory (GB)',Math.min(2,free.ram),1),num('disk','Storage (GB)',Math.min(10,free.disk),1))):empty('Requests paused.'),'Staff review each request. Resources are reserved while you wait.'))
 if(page==='servers'){
   const v=get('SELECT * FROM servers WHERE uid=? AND id=?',uid,+id);notFound(v)
   const network=fleet().flatMap(n=>n.ports.filter(a=>a.server===id).map(a=>row(NodeKit.endpoint(a),n.v[0])))
   let buttons=link('/new?server='+id,'Get support')
   if(path.endsWith('/players')){
     notFound(v.state==='Ready'&&path==='/servers/'+id+'/players')
     return cab(v.name+' · Players',link('/servers/'+id,'Server details')+Players.html(directory(v.id),{serverId:v.id,consoleUrl:c.panel?c.panel+'/server/'+v.ref:'',bridge:bridge(v,c),q:url.searchParams.get('q')||'',tab:url.searchParams.get('tab')||'all'}))
   }
   if(v.state==='Ready')buttons=link('/servers/'+id+'/players','Players')+buttons
   if(v.state==='Queued')buttons+=act('cancel','Cancel request','',{id},'')
   if(v.state==='Ready'&&c.panel)buttons=link(c.panel+'/server/'+v.ref,'Open console','primary')+buttons
   return cab(v.name,box('Server details',row(v.game,`${v.ram} GB RAM · ${v.disk} GB disk · ${c.uptime}`,badge(v.state))+network.join('')+up(buttons)+(v.state==='Ready'?empty('The console opens on the linked hosting panel. Sign in there with your hosting account.'):'')+(v.state==='Queued'?empty('Queue position · '+get("SELECT count(*) n FROM servers WHERE state='Queued' AND id<=?",v.id).n):'')))
 }
 if(page==='wallet')return cab('Wallet',pair(box(u.credits+' credits',c.daily?u.lastDaily===new Date().toISOString().slice(0,10)?empty('Claimed today. Resets at midnight UTC.'):act('daily',`Claim ${c.daily} daily credits`):empty('Daily rewards paused.')),box('Redeem voucher',act('redeem','Redeem',input('code','Voucher code'))))+box('Recent transactions',records(uid)))
 const cart=cartFor(uid,c)
 if(page==='store')return cab('Resource store',up(link('/cart',`View cart · ${cart.total} credits`,'primary'))+(c.store?`<div class="cards">${Object.entries(items).map(([sku,[name,desc]])=>box(name,empty(desc)+row(`${c[sku]} credits each`)+act('cart','Add to cart',num('qty','Cart quantity',cart.lines.find(x=>x.sku===sku)?.qty||1,1,20),{sku}))).join('')}</div>`:empty('Purchases paused.'))+empty('Credit purchases increase the resources available for server requests.'))
 if(page==='cart')return cab('Cart',pair(box('Items',many(cart.lines,x=>row(x.name,`${x.qty} × ${c[x.sku]} credits`,act('cart','Update',num('qty','Quantity',x.qty,0,20),{sku:x.sku},'')),'Your cart is empty.')+empty('Set quantity to zero to remove an item.')+link('/store','Continue shopping')),box('Order summary',row('Balance',u.credits+' credits')+row('Total',cart.total+' credits')+(cart.lines.length&&c.store?cart.total<=u.credits?act('purchase','Confirm purchase','',{version:cart.key}):link('/wallet','Get credits'):'') )))
 if(page==='orders')return cab('Orders',box('Recent purchases',many(all('SELECT * FROM orders WHERE uid=? ORDER BY id DESC LIMIT 100',uid),v=>row('#'+v.id+' · '+v.summary,date(v.ts),badge(v.total+' credits')))))
 if(page==='account')return cab('Account',pair(box(u.name,empty(u.role)+link('/appearance','Appearance')+act('logout','Sign out','',{},'')),box('Change password',act('password','Save password',password('Current password','current','current-password')+password('New password · 12 characters minimum')))))


 if(page==='support'||page==='inbox'){
   const desk=page==='inbox'
   const show=url.searchParams.get('show')||''
   const list=all(`SELECT tickets.*,u.name,a.name staff FROM tickets JOIN users u ON u.id=tickets.uid LEFT JOIN users a ON a.id=tickets.assignee WHERE (?=1 OR tickets.uid=?) AND (?='' OR state=? OR (?='Mine' AND assignee=?)) ORDER BY updated DESC,id DESC LIMIT 200`,+desk,uid,show,show,show,uid)
   return cab(desk?'Support inbox':'My tickets',up(!desk&&c.tickets?link('/new','Open ticket','primary'):'',link(path,'All'),...states.map(v=>link(path+'?show='+encodeURIComponent(v),v)),desk?link('/inbox?show=Mine','Assigned to me'):'')+box('Tickets',many(list,v=>row('#'+v.id+' · '+v.subject,`${v.name} · ${v.department} · ${v.priority} · ${v.staff||'Unassigned'}`,link('/ticket/'+v.id,v.state)),'No tickets in this view.')))
 }
 if(page==='new')return cab('Open ticket',formBox('How can we help?',c.tickets?act('open','Submit ticket',pair(select('department','Department',departments),select('priority','Priority',priorities))+select('server','Related server',[['','No server'],...mine().map(x=>[x.id,x.name])],url.searchParams.get('server'))+input('subject','Subject')+bodyField):empty('New tickets are paused.')))
 if(page==='ticket'){
   notFound(id)
   const v=get('SELECT tickets.*,u.name,a.name handler,s.name serverName FROM tickets JOIN users u ON u.id=tickets.uid LEFT JOIN users a ON a.id=tickets.assignee LEFT JOIN servers s ON s.id=tickets.server WHERE tickets.id=? AND (tickets.uid=? OR ?=1)',+id,uid,+team)
   notFound(v)
   const messages=all('SELECT m.*,u.name FROM messages m JOIN users u ON u.id=m.uid WHERE m.tid=? AND (?=1 OR m.private=0) ORDER BY m.id',+id,+team)
   const thread=messages.map(m=>`<article class="${m.private?'note':''}"><strong>${esc(m.name)}${m.private?' · Private note':''}</strong><small>${date(m.ts)}</small><p>${esc(m.body)}</p></article>`).join('')
   const closed=v.state==='Closed'
   const compose=closed?'':act('reply','Send reply',bodyField,{id})+(team?`<details><summary>Add private staff note</summary>${act('reply','Save private note',bodyField,{id,note:'yes'},'')}</details>`:'')
   const options=team?act('assign','Update ticket',select('department','Department',departments,v.department)+select('priority','Priority',priorities,v.priority)+select('assignee','Assigned to',[['','Unassigned'],...all("SELECT id,name FROM users WHERE role<>'Customer' AND active=1").map(a=>[a.id,a.name])],v.assignee),{id},''):row(v.department,v.priority+' · '+(v.handler||'Unassigned'))
   return cab('#'+id+' · '+v.subject,up(link(team?'/inbox':'/support','All tickets'),badge(v.state),!closed||team||c.reopen?act(closed?'reopen':'close',closed?'Reopen ticket':'Close ticket','',{id},''):'')+pair(box('Conversation',thread+compose),box('Ticket details',row(v.name,v.serverName||'No server',owner?link('/user/'+v.uid,'Customer account'):'')+options)))
 }
 permitted(owner)
 if(page==='manage'){
   const cards=[['nodes','Manage node settings, allocations and servers.'],['users','Add, deduct or set credits and assign resources.'],['transactions','View the last 100 balance changes.'],['vouchers','Set reward amounts, limits and expiration.'],['prices','Set store prices and daily rewards.'],['hosting','Configure new accounts and console links.'],['policy','Manage registration and announcements.'],['queue','Pending requests · '+count('servers',"WHERE state='Queued'")],['inbox','Active tickets · '+count('tickets',"WHERE state<>'Closed'")],['desk','Control new requests and reopening.']]
   return cab('',hero('Cloud manager',`${count('users')} accounts · ${get('SELECT SUM(credits) n FROM users').n} credits in circulation`,up(link('/users','Manage balances'),link('/create','New user')),'admin')+`<div class="cards">${cards.map(([k,d])=>`<a class="card" href="/${k}">${k==='appearance'?NodeKit.ic('paint'):icon(menu[k][1])}<div><strong>${menu[k][0]}</strong><small>${esc(d)}</small></div></a>`).join('')}</div>`)
 }
 if(page==='users'){
   const q=url.searchParams.get('q')||''
   return cab('Users & credits',up(link('/create','New user','primary'))+box('Customers and staff',`<form>${input('q','Find by username',q,'search','maxlength="30"')}<button>Find</button></form>`+many(all("SELECT * FROM users WHERE instr(lower(name),lower(?))>0 ORDER BY id DESC LIMIT 200",q),v=>row(v.name,`${v.role} · ${v.credits} credits${v.active?'':' · Suspended'}`,link('/user/'+v.id,'Manage')))))
 }
 if(page==='create')return cab('New user',formBox('Account details',act('create','Create account',nameField+select('role','Role',roles.slice(0,2))+password('Password · 12 characters minimum'))))
 if(page==='user'){
   notFound(id)
   const v=get('SELECT * FROM users WHERE id=?',+id);notFound(v)
   const reset=uid===v.id?'':box('Reset password',empty('Resetting this password signs the user out on all devices.')+act('reset','Reset password',password('New password · 12 characters minimum')+password('Confirm your owner password','current','current-password'),{id},''))
   return cab(v.name,pair(box(v.credits+' credits',act('adjust','Apply adjustment',select('kind','Action',['Add','Set','Deduct'])+num('amount','Credits')+input('reason','Reason visible to the customer'),{id,before:v.credits})),box('Limits & access',act('manage','Save account',num('slots','Server slots',v.slots)+pair(num('ram','Memory (GB)',v.ram),num('disk','Disk (GB)',v.disk))+(uid===v.id?'':select('role','Role',roles.slice(0,2),v.role)+toggle('active','Allow access',v.active)),{id},'')))+box('Transaction history',records(v.id))+reset)
 }
 if(page==='transactions')return cab('Transactions',box('Recent credits and purchases',records()))
 if(page==='vouchers')return cab('Vouchers',pair(box('New code',act('code','Create voucher',input('code','Code')+num('amount','Credits',100,1)+pair(num('count','Total claims',10,1),num('days','Days valid',30,1,365)))),box('Issued codes',many(all('SELECT * FROM codes ORDER BY rowid DESC LIMIT 100'),v=>row(v.code+' · '+v.amount+' credits',v.remaining+' left · expires '+date(v.expires),v.remaining?act('disable','Disable','',{code:v.code},''):'')))))
 if(page==='audit')return cab('Audit log',box('Recent changes',many(all('SELECT a.*,u.name FROM audit a JOIN users u ON u.id=a.uid ORDER BY a.id DESC LIMIT 150'),v=>row(v.info,v.name+' · '+date(v.ts)))))
 if(page==='queue'){
   const list=all("SELECT s.*,u.name owner FROM servers s JOIN users u ON u.id=s.uid WHERE state IN ('Queued','Ready') ORDER BY state,s.id")
   return cab('Server queue',empty('Create the server and authorize its owner on your hosting panel first. Linking and retiring requests here only changes the record in Sysactyl.')+many(list,v=>box('#'+v.id+' · '+v.name,row(v.owner+' · '+v.game,`${v.ram} GB memory · ${v.disk} GB storage`,badge(v.state))+(v.state==='Queued'?up(act('fulfill','Link server',input('ref','Pterodactyl short ID'),{id:v.id,state:'Ready'}),act('fulfill','Decline','',{id:v.id,state:'Declined'},'')):act('fulfill','Retire link '+v.ref,'',{id:v.id,state:'Retired'},''))),'No active requests.'))
 }
 const settings={
   policy:input('brand','Hosting name',c.brand)+input('message','Announcement',c.message,'text','maxlength="300"')+toggle('signup','Allow public sign-ups',c.signup),
   prices:toggle('store','Open store',c.store)+num('starting','Welcome credits',c.starting)+num('daily','Daily reward',c.daily)+Object.entries(items).map(([k,[name]])=>num(k,name+' price in credits',c[k])).join(''),
   desk:toggle('tickets','Accept tickets',c.tickets)+toggle('reopen','Allow customers to reopen',c.reopen)+num('ticketLimit','Open tickets per user',c.ticketLimit,1,100),
   hosting:toggle('queue','Accept new server requests',c.queue)+input('panel','Pterodactyl URL',c.panel,'url','placeholder="https://panel.example.com"')+input('uptime','Uptime label',c.uptime)+empty('Set actual hours on your host. The values below apply to new accounts.')+num('freeSlots','Server slots',c.freeSlots)+pair(num('freeRam','Memory (GB)',c.freeRam),num('freeDisk','Disk (GB)',c.freeDisk))
 }
 notFound(Object.hasOwn(settings,page))
 return cab(menu[page][0],formBox('Configuration',act('config','Save changes',settings[page],{group:page})))

}
export {render,signIn,problem,publicLegal,showGuide}

