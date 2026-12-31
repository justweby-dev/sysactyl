const Legal=(()=>{

 const titles={terms:'Hosting Terms of Service',privacy:'Hosting Privacy Policy',refunds:'Refund Policy','panel-terms':'Sysactyl Terms of Service','panel-privacy':'Sysactyl Privacy Policy'}
 const templates={
 terms:`## Who provides the service
{{operator}} provides the hosting service called {{host}} at {{website}}. You can contact the operator through {{contact}}. Sysactyl is the software used to run this panel. Your hosting arrangement is with the operator.

## Accounts and fair use
Keep your password private. Use an account only if you can agree to these terms or have any required permission from a parent or guardian. Tell us if you think someone else has gained access. Use accurate information when you ask for help.

## Server requests and resource limits
Your account shows its available server slots, memory and storage. A request reserves those resources while it waits for review. You may cancel a queued request. A declined request releases its reservation. Capacity, maintenance and the plan shown before you order affect availability. An uptime label describes an intended schedule. A separate written service guarantee, if offered, will state its remedies.

## Credits and orders
Credits are internal units that you can spend on the resources described in the store. We show the cost in credits before confirmation. Earned credits cannot be withdrawn as cash. We may reverse duplicate or abusive rewards and will explain adjustments in your transaction history. The Refund Policy explains how to report missing resources and incorrect deductions.

## Acceptable use
Use only software and content you have permission to run. Do not attack other systems, intercept traffic, distribute malware, mine cryptocurrency without written permission, harass players, evade limits or use the service for illegal activity. You are responsible for your server rules, moderators and any notices players need.

## Files and backups
You keep your rights to your content. You give us permission to store and process it as needed to deliver and maintain your service. Keep independent backups. Export files before requesting closure or removal. Contact us about available retention and recovery options before deleting a server.

## Suspension and closure
We may restrict access if an account endangers other users or breaches these terms. Where feasible, we explain the reason and allow a response. Ask us to review a suspension, cancel a service or close an account through {{contact}}. Closing a panel login does not automatically cancel a separate external service.

## Changes and disputes
We will publish updated terms here and give advance notice of material changes where required. Raise problems with the operator first if possible. Nothing here limits mandatory consumer rights, remedies or access to courts and regulators.`,
 privacy:`## Who handles your information
{{operator}} operates {{host}} at {{website}}. Contact {{contact}} with questions or privacy requests. This notice covers hosting operations. The separate Sysactyl Privacy Policy describes what the panel software stores.

## What we collect
We process your account name, account status, credentials in hashed form, support messages, server requests, resource limits, orders, credit history and activity records. A game host may also process network addresses, player names, connection events, moderation actions, server files and logs. Do not put passwords, keys or payment card details into tickets.

## Why we use it
We use account and server details to provide hosting and support, order information to manage resources and correct errors, and activity records to prevent misuse and investigate incidents. Where a legal basis is required, these uses may rely on performing our agreement, meeting legal obligations, or protecting the service and its users after considering their interests. We ask for consent where required for optional uses.

## Cookies and service providers
A session cookie keeps you signed in. We share the minimum information needed with authorized support staff and the providers that run the selected hosting infrastructure. We may also share records where the law requires it. If you choose to load video offers, we send Lootably a random account identifier, your network address and browser user agent to check eligibility. Visiting a reward link connects you to the provider and potentially its advertising partners. Linkvertise processes visits and returns a completion code for verification. We record reward amounts, times, verification results and transaction identifiers or code digests to apply credits and prevent repeated claims. Contact us before using optional offers if you have questions about the provider, age restrictions or other choices.

## Locations and retention
Hosting location depends on the selected node and the operator’s database and backup locations. Ask us where your information is stored and about protections for any international transfers. We keep active service records while needed for your account, support, fraud prevention and legal obligations. Closing access does not erase data automatically. Backup copies may remain until the operator rotates them.

## Choices and rights
Depending on your location, you may be able to access, correct, delete, restrict, object to or export your personal information. Where consent applies, you may withdraw it. Send a request to {{contact}}. We may ask for enough information to verify your identity. You may also complain to the relevant privacy authority. Contact us if a child’s information was provided without required permission.

## Updates
We will publish material changes and an effective date on this page. Ask us about any change before continuing if you are unsure.`,
 refunds:`## What this policy covers
This is the credit and refund policy for {{host}}, operated by {{operator}}. It applies to resources ordered through this service. The standard Sysactyl store uses credits and has no built-in card or cash checkout.

## Missing resources or duplicate orders
Report an incorrect charge, duplicate order or missing resource through {{contact}}. We will compare the transaction, order and provisioning records. If we confirm an error, we will deliver the missing resource, reverse the duplicate deduction or restore the credits as appropriate. We will explain the outcome and record any credit adjustment in your wallet.

## Cancellations
Cancel a queued request from Servers to release the reserved capacity. This releases your resource reservation. It does not reverse a separate store purchase. For an unused upgrade or a service that cannot be provided, request a review before using or removing it. We will consider usage, what was promised and your legal rights. Promotional credits have no cash redemption value.

## If money was paid separately
If the operator charged you outside the credit store, include the order reference and payment date. Any applicable paid-plan terms and mandatory cancellation rights still apply. Where a monetary refund is due, we will use the original payment method where possible unless another lawful method is agreed. Processing time can depend on the payment provider. We do not substitute credits for a monetary remedy required by law.

## How to request review
Choose Billing & credits when opening a ticket. Include your username, order ID, affected server, date and expected outcome. Never include a password, full payment card number, wallet recovery phrase or private key. If you disagree with the outcome, reply with the ticket reference and request a second review. Nothing here limits statutory rights or time limits.`,
 'panel-terms':`## Scope of the panel
Sysactyl Community is self-hosted server management software. This installation is operated by {{operator}} at {{website}}. These terms cover using the software on this installation. {{host}} sets its separate hosting terms, plan limits, credit rules and refund policy.

## Authorized access
Use only accounts, servers and administrative tools you are authorized to operate. Protect your credentials and sign out on shared devices. Do not attempt to access another person's records, circumvent permissions or automate abusive requests. Report suspected access problems privately through {{contact}}.

## Administration and moderation
Operators are responsible for configuring the instance, maintaining backups, setting fair policies and controlling staff access. Server managers must verify player names before moderation and should use the minimum action needed. Connecting external tools may forward instructions to game servers. Only connect systems you have permission to manage.

## Availability and changes
This edition is an alpha. Features and integrations may change. Verify important operations in the relevant hosting panel and keep backups before updating. Third-party services operate under their own terms. The Sysactyl project does not provision or guarantee compute resources for independent installations.

## Rights and responsibilities
You retain your rights to content you provide. Respect the rights of game publishers and third-party software authors. These use terms do not replace the software distribution license supplied with a release or any third-party license.

## Access and complaints
The operator may restrict access to protect accounts or comply with legal obligations. Request review through {{contact}}. We will publish changes to these terms here and notify affected users when required. Mandatory legal rights remain unaffected.`,
 'panel-privacy':`## Who operates this copy
{{operator}} runs this copy of Sysactyl for {{host}}. For access, correction, export or deletion requests, contact {{contact}}. The project authors do not automatically receive the records of independent installations.

## Information held by the panel
The standard self-hosted edition stores usernames, password hashes, account permissions, session records, theme preferences, support tickets and internal notes, credits, claims, orders, server links, node inventory and audit entries in the operator’s database. Minecraft confirmations record the account, action, target identifier and time in the audit log. When player tools are used, the panel can also store imported player names, server attributes and moderation records. Public policies can include information the owner chooses to publish.

## What the panel does with it
Account data authenticates users and limits access. The wallet and order history support purchases and error correction. Tickets help staff resolve issues. Activity and moderation records support abuse prevention and review. The operator determines the applicable legal basis for each use and describes it in the hosting privacy notice.

## Sessions and storage
The standard server uses a first-party session cookie with a 12-hour lifetime. Signing out invalidates that session. Account preferences are saved on the server. The separate interactive preview stores sample data in the browser instead. Clearing browser storage can remove preview changes. Use sample information there.

## Who can see it
Authorized staff can access support conversations and staff-only notes. Owners administer account, infrastructure and policy records. Server operators can manage the player records for servers they control. Infrastructure administrators and backup providers may have technical access. If the optional game command connection is enabled, the selected command, player name and any included reason or message go to the configured game panel. Automated deployments send linked customer identifiers, server names, resource settings and allocations to the configured external game panel. The optional Paper plugin reports player names, worlds, game modes, ping, session length, player capacity and server performance. Live snapshots stay in memory and expire from the live view after 30 seconds. Saved moderation records can persist. Optional reward features exchange eligibility and confirmation data with Lootably or Linkvertise and record the resulting transactions. Where public IP discovery is needed, the Bedrock container contacts ipify to determine the server’s public address. The hosting notice describes these exchanges.

## Retention and requests
Expired sessions are cleared automatically. Other records can persist until the operator reviews and removes them. Suspending access is not erasure. Local backups may have a separate retention cycle. Ask the operator about storage locations, applicable rights, retention and complaints, including how to contact your local privacy authority. Updated versions of this notice will appear here.`
 }


 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
 const keys=Object.keys(titles), valid=k=>keys.includes(k), day=()=>new Date().toISOString().slice(0,10)
 const fullTitle=(k,b)=>k.startsWith('panel-')?titles[k]:`${b} · ${titles[k]}`
 const base=(brand,website)=>({host:brand,operator:brand+' hosting team',contact:'the support desk in your account',website,updated:''})
 const snapshot=(state,k)=>state.live?.[k]||{body:templates[k],version:0,date:''}
 function replace(text,profile){return text.replace(/\{\{(host|operator|contact|website)\}\}/g,(_,key)=>profile[key])}
 function bodyDoc(text,profile){
  return replace(text,profile).split(/\r?\n/).filter(x=>x.trim()).map(line=>line.startsWith('## ')?`<h3>${esc(line.slice(3))}</h3>`:`<p>${esc(line)}</p>`).join('')
 }
 function links(demo=false,compact=false){
   return `<div class="sx-policy-links">${keys.map((k,i)=>`<a href="${demo?'#Cloud/Legal/':'/legal/'}${k}">${esc(compact?['Terms','Privacy','Refunds','Panel terms','Panel privacy'][i]:titles[k])}</a>`).join('')}</div>`
 }
 function publish(state,p){
   const fail=why=>{throw new Error(why)}
   if(p.type==='identity'){
    const info={}
    for(const key of ['host','operator','website','contact']){
     info[key]=(p[key]||'').trim()
     if(!info[key]||info[key].length>170||/[\r\n\0]/.test(info[key]))fail('Enter all four operator details.')
    }
    if(!/^https?:\/\/[^\s]+$/i.test(info.website))fail('Enter the full website URL.')
    info.updated=day()
    state.profile=info
    return 'Operator details updated'
   }
   const k=p.doc
   if(!valid(k))fail('Select a policy.')
   const prev=snapshot(state,k)
   if(Number(p.version)!==prev.version)fail('This policy changed. Reload it before saving.')
   state.draft??={};state.live??={};state.archive??={}
   let text=(p.body||'').trim()
   if(p.type==='restore')text=templates[k]
   if(p.type==='previous')text=state.archive[k]?.body
   if(!text||text.length<25||text.length>14000||text.includes('\0'))fail('Use 25 to 14,000 characters.')
   const missing=[...text.matchAll(/\{\{([^{}]+)\}\}/g)].find(m=>!['host','operator','contact','website'].includes(m[1]))
   if(missing)fail('Use one of the four supported placeholders.')
   if(p.type==='publish'){
     if(p.reviewed!=='yes')fail('Review the wording and tick the publishing box.')
     if(!state.profile?.updated)fail('Save your operator details before publishing.')
     state.archive[k]=prev
     state.live[k]={body:text,version:prev.version+1,date:day()}
     delete state.draft[k]
     return titles[k]+' published'
   }
   state.draft[k]=text
   return 'Draft saved'
 }
 function view(state,info,k,demo=false){
   if(!valid(k))k='terms'
   const rec=snapshot(state,k)
   return `<div class="sx-doc"><div class="sx-paper"><small>${rec.version?'Version '+rec.version+' · Effective '+rec.date:'Default template · Awaiting operator review'}</small><h2>${esc(fullTitle(k,info.host))}</h2><p>${esc(info.operator)} · ${esc(info.contact)}</p>${bodyDoc(rec.body,info)}</div><div class="sx-legal-nav"><h3>Hosting & panel policies</h3>${links(demo)}</div></div>`
 }
 function editor(state,info,k,demo=false){
   const href=demo?'#Admin/Legal/':'/policies/'
   const live=demo?'#Cloud/Legal/':'/legal/'
   const rec=valid(k)?snapshot(state,k):null
   const tabs=`<div class="sx-tabs">${['profile',...keys].map(i=>`<a href="${href+i}" ${i===k?'aria-current="page"':''}>${titles[i]||'Operator details'}</a>`).join('')}</div>`
   const form=`<form method="post" action="/action" data-law><input type="hidden" name="do" value="legal">`
   if(!rec)return `<div class="sx-legal">${tabs}<section class="sx-paper"><h2>Operator details</h2><p>These details fill the placeholders in every policy immediately. Only enter information intended for the public.</p>${form}${[['host','Hosting brand'],['operator','Legal operator or company'],['website','Public website'],['contact','Contact email or support URL']].map(([key,label])=>`<label>${label}<input required maxlength="170" name="${key}" value="${esc(info[key])}"></label>`).join('')}<button type="submit" name="type" value="identity" class="primary">Save operator details</button></form></section><p>Review the templates for your location, fees, data retention and providers before publishing. A local legal review is recommended.</p></div>`
   const current=state.draft?.[k]??rec.body
   return `<div class="sx-legal">${tabs}<section class="sx-paper"><div class="sx-line"><h2>${titles[k]}</h2><a href="${live+k}">View public page</a></div><p>${state.draft?.[k]?'Unpublished draft · ':''}${rec.version?'Published v'+rec.version+' · '+rec.date:'Using the default template'}</p>
   ${form}<input type="hidden" name="doc" value="${k}"><input type="hidden" name="version" value="${rec.version}"><label>Policy wording<textarea name="body" maxlength="14000" rows="14" required>${esc(current)}</textarea></label><small>Start a heading with ## followed by a space. Use {{host}}, {{operator}}, {{website}} and {{contact}} for shared details. Save your draft to update the preview.</small>
   <div class="sx-line"><button value="draft" name="type">Save draft</button><button name="type" value="restore" formnovalidate>Load template</button>${state.archive?.[k]?'<button name="type" value="previous" formnovalidate>Load previous version</button>':''}</div>
   <label class="sx-tick"><input type="checkbox" name="reviewed" value="yes"> I reviewed the wording and am ready to publish it.</label><button name="type" value="publish" class="primary">Publish policy</button></form></section>
   <details class="sx-paper"><summary>Saved preview</summary>${bodyDoc(current,info)}</details></div>`
 }
 return {titles,templates,base,keys,valid,links,publish,view,editor}

})()

const Players=(()=>{

 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
 const goodName=s=>typeof s==='string'&&/^[A-Za-z0-9_]{1,16}$/.test(s)
 const modes=['survival','creative','adventure','spectator']
 const caps=s=>s.slice(0,1).toUpperCase()+s.slice(1)
 const when=()=>new Date().toISOString().slice(0,16).replace('T',' ')+' UTC'
 const labels={kick:'Kick',ban:'Ban',pardon:'Unban',allow:'Add to allowlist',remove:'Remove from allowlist',tell:'Whisper',...Object.fromEntries(modes.map(m=>[m,caps(m)+' mode']))}
 function empty(){return {rows:[],events:[],rev:0}}
 function seed(names){
  const state=empty()
  state.rows=names.filter(goodName).map((name,i)=>({name,online:true,allowed:i<2,world:['Overworld','The Nether','Overworld','The End'][i%4],mode:i===0?'creative':'survival',ms:[24,58,36,112][i%4],minutes:[154,76,48,12][i%4]}))
  return state
 }
 const allowed=r=>r.banned?['pardon']:[...(r.online?['tell','kick']:[]),'ban',r.allowed?'remove':'allow',...(r.online?modes.filter(m=>m!==r.mode):[])]
 function mutate(state,p,demo=false){
  const check=(ok,msg)=>{if(!ok)throw new Error(msg)}
  check(String(state.rev)===p.rev,'This list changed. Refresh and try again.')
  const add=(name,online)=>{
   check(goodName(name),'Use Java player names with up to 16 letters, digits or underscores.')
   let r=state.rows.find(v=>v.name.toLowerCase()===name.toLowerCase())
   if(!r){
     check(state.rows.length<500,'Up to 500 profiles per server. Forget an inactive profile first.')
     state.rows.push(r={name})
   }
   if(online){r.online=true;r.seen=when();r.banned=false}
   return r
  }
  const log=(text,name='')=>{
   state.events.unshift({text,name,date:when()})
   state.events=state.events.slice(0,100)
   state.rev++
   return text
  }
  if(p.op==='cancel'&&state.pending){
    const name=state.pending.name
    state.pending=null
    return log('Review closed without updating profile',name)
  }
  if(p.op==='confirm'&&state.pending){
    const {name,kind,command}=state.pending
    const r=state.rows.find(v=>v.name===name)
    if(kind==='kick'||kind==='ban')r.online=false
    if(kind==='ban'||kind==='pardon')r.banned=kind==='ban'
    if(kind==='allow'||kind==='remove')r.allowed=kind==='allow'
    if(modes.includes(kind))r.mode=kind
    state.pending=null
    return log((demo?'Simulated · ':'Manually confirmed · ')+(kind==='tell'?'Whisper (content hidden)':command),name)
  }
  check(!state.pending,'Finish reviewing the previous action first.')
  if(p.op==='import'){
   const raw=(p.list||'').trim().replace(/^.*?players? online:\s*/i,'').replace(/^.*?players? of a max of \d+ online:\s*/i,'')
   check(raw.length>0&&raw.length<=16000,'Enter the online names, or type NONE for an empty server.')
   state.rows.forEach(r=>r.online=false)
   if(raw!=='NONE'){
    for(const line of raw.split(/\r?\n/).filter(Boolean)){
     if(line.includes('|')){
      const [name,ms,minutes,world,mode,...rest]=line.split('|').map(x=>x.trim())
      check(!rest.length&&/^\d{1,5}$/.test(ms)&&/^\d{1,7}$/.test(minutes)&&/^[a-zA-Z0-9_ -]{1,30}$/.test(world||'')&&modes.includes(mode),'Use name | ping | minutes | world | mode, one player per line.')
      Object.assign(add(name,true),{ms:+ms,minutes:+minutes,world,mode})
     }else for(const name of line.split(/[,\s]+/).filter(Boolean)){
      const r=add(name,true)
      for(const key of ['ms','minutes','world','mode'])delete r[key]
     }
    }
   }
   state.updated=when()
   return log('Roster updated · '+state.rows.filter(v=>v.online).length+' online')
  }
  if(p.op==='add'){
   const name=(p.name||'').trim()
   check(!state.rows.some(r=>r.name.toLowerCase()===name.toLowerCase()),'That player is already in the directory.')
   add(name,false)
   return log('Added offline profile',name)
  }
  const r=state.rows.find(v=>v.name===p.name)
  check(r,'Select a player in this server.')
  if(p.op==='forget'){
   check(!r.online&&!r.banned&&!r.allowed,'Remove restrictions or allowlist membership before forgetting an offline player.')
   state.rows.splice(state.rows.indexOf(r),1)
   return log('Offline profile removed')
  }
  const kind=p.kind
  check(p.op==='prepare'&&allowed(r).includes(kind),'Choose an available player action.')
  const reason=(p.reason||'').trim()
  check(reason.length<=120&&!/[\u0000-\u001f\u007f\u2028\u2029]/.test(p.reason||''),'Use up to 120 characters on one line.')
  check(!['kick','ban','tell'].includes(kind)||reason,kind==='tell'?'Write a private message first.':'A reason is required for a kick or ban.')
  const cmd=modes.includes(kind)?'gamemode '+kind:kind==='allow'?'whitelist add':kind==='remove'?'whitelist remove':kind
  const command=cmd+' '+r.name+(['kick','ban','tell'].includes(kind)?' '+reason:'')
  state.pending={name:r.name,kind,command}
  state.rev++
  return 'Review the command for '+r.name
 }
 function face(name){
  let id=0
  for(const c of name)id=(id*31+c.charCodeAt(0))>>>0
  const palette=[['#fcc49b','#623d32','#ff824a'],['#e5a16c','#23252e','#5ecb9f'],['#ffe2c7','#925e91','#b7acf3'],['#ab734f','#301f23','#56b8e4'],['#f6b693','#583d65','#e2ac44'],['#dd9775','#4c2635','#e8787b']]
  const [skin,hair,accent]=palette[id%palette.length]
  return `<svg viewBox="0 0 12 12" aria-hidden="true" shape-rendering="crispEdges" class="sx-pic"><rect width="12" height="12" fill="${accent}"/><path fill="${skin}" d="M2 2h8v8H2z"/><path fill="${hair}" d="M2 2h8v3H9V4H6v1H4v1H2zM2 5h1v2H2zM9 5h1v2H9z"/><path fill="#fff6eb" d="M3 6h2v1H3zM7 6h2v1H7z"/><path fill="#291f2c" d="M4 6h1v1H4zM7 6h1v1H7z"/><path opacity=".4" fill="${hair}" d="M5 8h2v1H5z"/><path fill="#181a23" opacity=".6" d="M2 10h8v2H2z"/><path fill="${skin}" d="M5 10h2v1H5z"/>${id%2?`<path d="M3 1h6v2H3z" fill="${hair}"/>`:''}</svg>`
 }
 const duration=n=>n==null?'—':(n>=60?Math.floor(n/60)+'h ':'')+n%60+'m'
 function html(state,{feed=null,serverId,online=true,demo=false,q='',tab='all',consoleUrl='',bridge=false}){
  const rows=state.rows,active=online?rows.filter(r=>r.online):[],banned=rows.filter(r=>r.banned),allow=rows.filter(r=>r.allowed)
  const tabs={all:['Everyone',rows],online:['Online',active],allow:['Allowlist',allow],ban:['Banned',banned],history:['History',state.events]}
  if(!Object.hasOwn(tabs,tab))tab='all'
  q=q.trim().slice(0,30)
  const selected=tabs[tab][1].filter(r=>(r.name+' '+(r.text||'')).toLowerCase().includes(q.toLowerCase()))
  const hidden=(key,val)=>`<input type="hidden" name="${key}" value="${esc(val)}">`
  const path='/servers/'+encodeURIComponent(serverId)+'/players'
  const form=(op,name='')=>`<form data-player action="/action" method="post">${hidden('do','player')+hidden('serverId',serverId)+hidden('op',op)+hidden('rev',state.rev)+hidden('name',name)}`
  const search=`<form action="${path}" method="get" data-roster class="sx-query">${hidden('tab',tab)}<input type="search" placeholder="Search players" name="q" value="${esc(q)}" aria-label="Search players" maxlength="30"><button>Search</button></form>`
  const nav=`<form action="${path}" method="get" data-roster class="sx-tabs">${Object.entries(tabs).map(([k,[label,list]])=>`<button name="tab" value="${k}" ${tab===k?'aria-current="page"':''}>${label} <span>${list.length}</span></button>`).join('')}</form>`
  const tools=`<details class="sx-import"><summary>Update roster</summary><div class="sx-editor">${form('import')}<label>Online players<textarea name="list" maxlength="16000" rows="3" placeholder="Alex, Sam, Riley" required></textarea></label><small>Paste names from the Java console list, separated by commas, or type NONE to mark everyone offline. To include stats, enter one player per line like Alex | 41 | 25 | Overworld | survival. Active names clear local bans.</small><button class="primary">Replace snapshot</button></form>${form('add').replace(hidden('name',''),'')}<label>Offline profile<input name="name" placeholder="Player name" maxlength="16" required></label><button>Add player</button></form></div></details>`
  const renderPlayer=r=>{
   const live=online&&r.online
   const info=live?'Online':r.banned?'Banned':'Offline'
   return `<details class="sx-person"><summary>${face(r.name)}<div class="sx-id"><b>${esc(r.name)}</b><small><i class="${live?'sx-green':r.banned?'sx-red':''}"></i>${info}${r.allowed?' · Allowlisted':''}</small></div><div class="sx-loc">${esc(live&&r.world||'—')}<small>${esc(r.mode?caps(r.mode):'')}</small></div><span class="sx-time">${live?duration(r.minutes):'—'}</span><span class="sx-latency">${!live||r.ms==null?'—':`<span class="sx-signal ${r.ms<80?'':'sx-slow'}"><i></i><i></i><i></i><i></i></span>${r.ms} ms`}</span><span class="sx-more">Manage <b>⌄</b></span></summary>
   <div class="sx-editor"><div class="sx-desc"><strong>${esc(r.name)}</strong><small>${r.seen?'Last seen '+esc(r.seen):demo?'Preview profile':'No recorded session'}</small><small>${state.events.filter(e=>e.name===r.name).length} entries in recent history</small>${!r.online&&!r.banned&&!r.allowed&&!state.pending?form('forget',r.name)+'<button>Forget profile</button></form>':''}</div>
   ${state.pending?'<p>Finish the review above first.</p>':!online?'<p>Start the server to manage players.</p>':form('prepare',r.name)+`<label>Action<select name="kind">${allowed(r).map(k=>`<option value="${k}">${labels[k]}</option>`).join('')}</select></label><label>Reason or whisper<input name="reason" maxlength="120" placeholder="Required for kick, ban or whisper"></label><button class="primary">Review action</button></form>`}</div></details>`
  }
  const entry=r=>`<div class="sx-event"><b>${esc(r.name||'Server')}</b><span>${esc(r.text)}</span><small>${esc(r.date)}</small></div>`
  const pending=state.pending
  const review=!pending?'':`<div class="sx-paper sx-review"><h3>${labels[pending.kind]} · ${esc(pending.name)}</h3><p>${demo?'This changes the preview only.':pending.sent?'A send was attempted. Check the game console for the result before confirming.':'Run this command in your Java console and verify its result before marking it applied.'}</p><input readonly aria-label="Java console command" value="${esc(pending.command)}"><div class="sx-line">${bridge&&!pending.sent?form('send')+'<button class="primary">Send to console</button></form>':''}${consoleUrl?`<a href="${esc(consoleUrl)}" target="_blank" rel="noopener noreferrer">Open console ↗</a>`:''}${form('confirm')}<button ${!bridge||pending.sent?'class="primary"':''}>${demo?'Confirm action':'Mark applied'}</button></form>${form('cancel')}<button>${pending.sent?'Close review':'Cancel'}</button></form></div></div>`
  const heading=tab==='history'?'':`<div class="sx-columns"><span>Player</span><span>World / Mode</span><span>Session</span><span>Ping</span><span></span></div>`
  return `<div class="sx-players" ${feed?'data-feed="1"':''}><div class="sx-top"><div><h2>Players <span class="sx-count">${active.length}${demo?' / 20':feed?.fresh?' / '+feed.max:''} ${feed&&!feed.fresh?'confirmed':'online'}</span></h2><small>${feed?(feed.fresh?'Live · '+feed.tps+' TPS · '+new Date(feed.at).toISOString().slice(11,19)+' UTC · Refreshes every 5s':'Waiting for fresh data · Check the Paper plugin'):!online?'Server offline':demo?'Simulated Java server':state.updated?'Manual snapshot · '+esc(state.updated):'Manual snapshot · Import your first roster'}</small></div>${search}</div>${review}${!pending&&online&&!feed?tools:''}${nav}<div class="sx-list">${selected.length?heading+selected.map(tab==='history'?entry:renderPlayer).join(''):`<div class="sx-empty">${q?'No matches. Clear the search or choose a tab.':tab==='history'?'Your last 100 changes will appear here.':!rows.length?'Open Update roster to add players.':'No players in this view.'}</div>`}</div></div>`
 }
 return {empty,seed,mutate,html}

})()

export {Legal,Players}
