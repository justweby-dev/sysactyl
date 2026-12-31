import {nativeTabs,runtimeTypes,kits,isDefaultEgg,minecraftJob,minecraftServer,customJar,externalMinecraft} from './native.mjs'
import {pic,quotas,blank,navigation,adminPages,charts,detailKeys,tabs,serverTiles} from './workspace.mjs'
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
const shell=(title,body,look={})=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#101112"><link rel="stylesheet" href="/assets.css"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/nodes.css?v=2"><link rel="stylesheet" href="/features.css?v=3"><link rel="stylesheet" href="/integrations.css"><link rel="stylesheet" href="/workspace.css?v=5"><link rel="stylesheet" href="/native.css?v=7"><script defer src="/native.js?v=12"></script><script defer src="/motion.js?v=6"></script><script defer src="/graphs.js?v=6"></script><title>${esc(title)} · Sysactyl</title></head><body data-skin="${esc(look.skin||'ember')}" data-pattern="${esc(look.pattern||'subtle')}"><canvas id="dotfield" aria-hidden="true"></canvas><div id="boot" aria-hidden="true"><div class="brand"><i></i>Sysactyl</div><div class="boot-line"></div></div><div id="route-progress" aria-hidden="true"></div>${body}</body></html>`
const auth=(title,body)=>shell(title,`<div class="auth">${brand}${box(title,body)}</div>`)
const otpInput=(required=true)=>input('code','Authenticator code'+(required?'':' · if enabled'),'','text','inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"'+(required?' required':''))
function signIn(c,create,mfa){
 const title=create?'Create account':'Sign in'
 return auth(title,`<p>${esc(c.brand)} · Hosting workspace</p><form method="post" action="/${create?'signup':'login'}">${nameField}${password('Password · 12 characters minimum','password',create?'new-password':'current-password')}${mfa&&!create?otpInput(false):''}<button class="primary">${title}</button></form>${create?link('/login','Back to login'):c.signup?link('/signup','Create account'):''}${Legal.links(false,true)}<div class="sx-policy-links"><a href="/guide">Setup &amp; user guide ↗</a></div>`)
}
const problem=msg=>auth('Request unavailable',`<p>${esc(msg)}</p>${link('/','Go home')}`)
const hero=(title,sub,buttons,style='cloud')=>`<div class="hero ${style}"><small>SYSACTYL / ${style==='admin'?'ADMIN':style==='panel'?'SERVERS':'CLOUD'}</small><h1>${esc(title)}</h1><p>${esc(sub)}</p>${buttons}</div>`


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
const menu={
 engine:['Native daemon','Servers'],templates:['Server eggs','Resources'],
 resources:['Resource limits','Resources'],requests:['My requests','Queue'],usage:['Performance','Pulse'],history:['Credit history','Clock'],
 system:['Panel health','Pulse'],monitors:['Server monitoring','Servers'],connections:['Integrations','Links'],
 profile:['Deployment profile','Settings'],conversions:['Reward events','Clock'],
 earn:['Earn credits','Rewards'],campaigns:['Reward settings','Pricing'],automation:['Provisioning','Nodes'],policies:['Policy editor','Book'],nodes:['Nodes','Nodes'],appearance:['Appearance','Appearance'],
 home:['Overview','Home'],servers:['My servers','Servers'],request:['Request server','Plus'],wallet:['Wallet','Wallet'],store:['Store','Store'],cart:['Cart','Cart'],orders:['Orders','Orders'],support:['Tickets','Tickets'],account:['Account','Account'],
 inbox:['Support inbox','Inbox'],manage:['Admin overview','Overview'],users:['Users & credits','Users'],vouchers:['Vouchers','Vouchers'],transactions:['Transactions','Transactions'],queue:['Server queue','Queue'],policy:['Workspace','Settings'],prices:['Prices & rewards','Pricing'],hosting:['Free plan & uptime','Resources'],desk:['Ticket settings','Tickets'],audit:['Audit log','Activity']
}
const subpages={ticket:'support',new:'support',user:'users',create:'users'}


const minecraftAgreement=`<dialog class="mc-agreement" aria-labelledby="mc-title" aria-describedby="mc-description">
 <form method="dialog">
  <div class="mc-heading"><span>Minecraft</span><button type="button" data-mc-close aria-label="Close agreement">×</button></div>
  <h2 id="mc-title">Before you start</h2>
  <div class="mc-target"><span class="mc-cube" aria-hidden="true"></span><div><strong data-mc-name></strong><small data-mc-detail></small></div></div>
  <p id="mc-description">Read the Minecraft End User License Agreement before continuing. This confirmation applies only to this action.</p>
  <a class="mc-link" href="https://www.minecraft.net/en-us/eula" target="_blank" rel="noopener noreferrer">Read the Minecraft EULA <span aria-hidden="true">↗</span></a>
  <label class="mc-choice"><input type="checkbox" name="eula" autocomplete="off" required><span>I have read and agree to the Minecraft EULA.</span></label>
  <p data-mc-error role="alert" hidden></p>
  <div class="mc-buttons"><button type="button" data-mc-cancel>Cancel</button><button type="submit" class="primary" data-mc-submit disabled>Continue</button></div>
 </form>
</dialog>`
const deployedKit=s=>s?.kit==='bedrock'&&!s.nethernet?
 {...kits.bedrock,name:'Minecraft Bedrock · RakNet',ports:['udp'],tip:'Legacy UDP deployment. Back up the world before moving to a new NetherNet server.'}:kits[s?.kit]
const transport=p=>p==='both'?'TCP + UDP':(p||'tcp').toUpperCase()
function serverTools(tab,v,j,endpoint,own){
 const spec=JSON.parse(j.spec),definition=deployedKit(spec),mc=minecraftJob(j,spec)
 const buttons=(...actions)=>up(...actions.map(([op,label,cls])=>`<button type="button" class="${cls||''}" data-operation="${op}">${label}</button>`))
 const info=`<p data-feedback role="status" hidden></p>`
 const shell=html=>`<div class="native-tools" data-native="${v.id}" data-tool="${tab}" ${mc?'data-minecraft="'+esc(v.name)+'" data-mc-profile="'+esc(v.game)+'"':''}>${info}${html}</div>`
 if(tab==='console')return shell(`<section class="console-card">
   <div class="native-head"><h2>Console</h2><em data-power>Connecting…</em></div>
   ${buttons(['start','Start','primary'],['restart','Restart'],['stop','Stop'],['kill','Kill','alert'])}
   <pre role="log" aria-live="off" data-output tabindex="0">Reading output…</pre>
   <form data-command><label>Server input<input name="line" maxlength="512" required placeholder="Send a command to the running process" autocomplete="off"></label><button class="primary">Send</button></form>
   <small>Output refreshes every 3 seconds. Input goes to the server process. ${spec.runtime==='node'?'The starter accepts status and stop.':''}</small></section>`+
   box('Connection',row(endpoint,transport(definition?.ports[0])+' · Server #'+v.id,link('/servers/'+v.id+'/network','Network'))))
 if(tab==='files')return shell(box('File manager',`<div class="native-head"><code data-path>/</code>${buttons(['up','Parent folder'],['mkdir','New folder'],['new','New file'],['reload','Refresh'])}</div>
   <label>Upload a file up to 16 MiB<input type="file" data-upload></label>
   <div data-list></div>`)+`<section data-edit hidden><h2 data-title></h2>
   <textarea spellcheck="false" rows="18" aria-label="File contents" data-text></textarea>
   ${buttons(['save','Save changes','primary'],['close','Close'])}</section>`)
 if(tab==='backups')return shell(box('Local snapshots',empty('Stop the server and close SFTP before creating or restoring a snapshot. Restore replaces the current files. Keep a separate copy off this VPS.')+
    buttons(['backup','Create snapshot','primary'],['reload','Refresh'])+`<div data-list></div><small>Three snapshots per server. Removing the deployment also removes its snapshots.</small>`))
 if(tab==='sftp')return shell(box('Temporary SFTP',empty('Paste an Ed25519 public key. Never paste a private key. The session expires after 30 minutes. Verify the server fingerprint in your file client.')+
   `<div data-ssh></div><form data-key><label>Public key<input name="publicKey" required placeholder="ssh-ed25519 …" maxlength="1024"></label><button class="primary">Open SFTP</button></form>`+
   row('Host',endpoint.split(':')[0])+row('Username','player')+row('Directory','/data')+buttons(['sftpClose','Close SFTP'],['reload','Refresh'])))
 if(tab==='api')return shell(box('Server API',empty('Only the assigned user can generate a key. Each new key replaces the previous one. Keys expire after 30 days. '+(mc?'Minecraft keys allow metrics and stop. Confirm each start or restart in the console.':'Keys allow metrics, start, stop and restart for this server.'))+
   (own?buttons(['issue','Generate key','primary'],['revoke','Revoke key']):'')+
   `<pre hidden data-token></pre><code>POST /api/native/${v.id}/metrics</code><small>Use Authorization Bearer with your key and an empty JSON object as the request body. ${mc?'Replace metrics with stop to stop this server.':'Replace metrics with start, stop or restart for power actions.'}</small>`))
 return shell(pair(box('Startup',row('Runtime',definition?.name||runtimeTypes[spec.runtime])+(definition?empty(definition.tip):'')+row('Entry file',spec.entry)+row('Container port',String(definition?.dynamic?spec.port:spec.inside))+
   row('Restart policy',spec.restart?(spec.guarded?'Resume on boot · up to 5 failure retries':'Unless stopped'):'Manual')+(spec.runtime==='jar'?empty('Upload the JAR through Files or SFTP, then start the server.'):'')+
   link('/servers/'+v.id+'/files','Open files')),box('Limits',row('CPU',spec.cpu+'%')+(spec.guarded?row('Bandwidth',(spec.mbps||100)+' Mbps per direction'):'')+row('Memory',spec.ram+' GiB')+row('Storage',spec.disk+(spec.guarded?' GiB · kernel hard limit':' GiB · monitored quota'))+row('Address',endpoint))))
}

function queueJob(v,j,enabled){
 const mc=minecraftServer(JSON.parse(j.plan))
 const call=(op,label,extra='',style='')=>act('nativeJob',label,
   (mc&&['approve','retry'].includes(op)?`<span hidden data-mc-queue="${esc(v.name)}" data-mc-profile="${esc(v.game)}"></span>`:'')+extra,{op,id:v.id},style)
 const waiting=['Review','Waiting'].includes(j.phase)&&!j.spec
 const actions=[
    j.phase==='Review'?call('approve','Approve','','primary'):'',
    waiting?call('decline','Decline'):'',
    j.phase==='Failed'?call('retry','Retry deployment','','primary'):'',
    j.phase==='Ready'?link('/servers/'+v.id+'/console','Open console','primary'):'',
    j.spec&&['Ready','Suspended','Failed','Removal failed'].includes(j.phase)?`<details><summary>Remove permanently</summary><p>This deletes the container, files and snapshots. It cannot be undone.</p>${call('remove','Delete server',input('confirm','Type DELETE '+v.id),'alert')}</details>`:''
 ]
 return row('Sysactyl daemon · '+j.phase,j.error||v.game)+ (enabled?up(...actions):empty('Enable the native daemon for controls.'))
}


function render({factor,native,monitor,wings,live,earn,key,lawState,directory,bridge,origin,fleet,machines,u,c,path,url,all,get,capacity,cartFor,notFound,permitted,flash}){
 const [,p,id,part,metric]=path.split('/'),page=p||'home',active=Object.hasOwn(subpages,page)?subpages[page]:page
 const team=u.role!=='Customer',owner=u.role==='Owner',uid=u.id
 notFound(Object.hasOwn(menu,active))
 if(adminPages.includes(active))permitted(owner)
 if(active==='inbox')permitted(team)
 if(page==='system')notFound(!part&&(!id||detailKeys.includes(id)))
 else if(id&&page!=='policies'&&!(page==='nodes'&&id==='new'))notFound(/^\d+$/.test(id))
 if(!['policies','servers','nodes','ticket','user','system','monitors','templates'].includes(page))notFound(!id)
 notFound(path.split('/').length<=5)
 if(page==='servers')notFound(!part||['metrics','players','network',...nativeTabs].includes(part))
 if(page==='servers'||page==='monitors')notFound(!metric||part==='metrics'&&detailKeys.includes(metric))
 const {top,bottom,space}=navigation({u,c,active,path,menu,brand})
 const look=get('SELECT skin,pattern FROM preferences WHERE uid=?',uid)||{}
 const cab=(name,content)=>shell(name||menu[active][0],`${top}<main id="content" data-section="${space}">${flash?`<p class="flash" role="status">${esc(flash)}</p>`:''}${c.message?`<p class="announcement">${esc(c.message)}</p>`:''}${name?`<div class="page-heading"><small>${esc(c.brand)} &nbsp; / &nbsp; ${space}</small><h1>${esc(name)}</h1></div>`:''}${content}<footer><div>${Legal.links(false,true)}<a href="/guide">Setup &amp; user guide</a></div><span>Sysactyl 1.0.0 · ${esc(u.role)}</span></footer></main>${bottom}${['request','queue','servers','automation'].includes(page)?minecraftAgreement:''}`,look)
 if(page==='policies'){
  notFound(!id||id==='profile'||Legal.valid(id))
  const state=lawState()
  return cab('Policy editor',Legal.editor(state,state.profile||Legal.base(c.brand,origin),id||'profile'))
 }



 if(page==='engine'){
   const opt=native.settings(),nodes=fleet()
   const local=nodes.find(n=>n.id===opt.node)
   const opts=nodes.filter(n=>!native.paired(n.id)).map(n=>[n.id,n.v[0]])
   const intro=native.enabled?`<div data-native="node" data-tool="health"><p data-feedback role="status"></p></div>`:empty('Run bash manage.sh native in your installation directory to add the local Docker service.')
   return cab('Sysactyl daemon',up(link('/templates','Server eggs'),link('/queue','Deployments'),link('/guide/19','Setup guide'))+
     (native.guarded?box('Remote workers',many(nodes.filter(n=>n.id!==opt.node),n=>row(n.v[0],'Node #'+n.id+' · '+n.v[1],native.paired(n.id)?`<div data-native="node" data-worker="${esc(n.id)}" data-tool="health"><small data-feedback role="status"></small></div>`:link('/nodes/'+n.id+'/allocations','Allocations')),'Add another node under Nodes, then pair its private address from the VPS.')+
       empty('On the panel VPS run sudo bash manage.sh pair NODE_ID PRIVATE_IPV4. Use the private bundle to install your worker.')+link('/nodes','Manage nodes')):'')+
     pair(box('Local VPS',intro+row('Node',local?.v[0]||'Select a node')+row('Cloud',c.cloud?'Enabled':'Off')+
          row('Storage protection',native.guarded?'Hard limit on server data and snapshots':'Private mode · periodic checks')+row('Control channel','Private Unix socket')+row('Available ports',String(local?.ports.filter(a=>!a.server).length||0),link('/nodes','Manage nodes'))),
     box('Provisioning',native.enabled&&nodes.length?act('nativeSettings','Save deployment settings',
       select('node','This VPS',opts,opt.node)+toggle('auto','Automatically approve customer requests',!!opt.auto)+toggle('paused','Pause deployments',!!opt.paused)+
       empty('Select this machine as the local node. Automatic approval lets customers run code on available public workers.')):link('/nodes/new','Create a node'))))
 }
 if(page==='templates'){
   const allEggs=native.templates()
   const mode=t=>t.runtime==='kit'?(kits[t.kit]?.auto?'Auto install':'Upload files'):t.runtime==='jar'?'Upload files':'Auto install'
   if(id){
     const t=allEggs.find(t=>String(t.id)===id)
     notFound(t&&!part)
     const kit=kits[t.kit]
     return cab(t.name,up(link('/templates','All eggs'),t.enabled?link('/request?egg='+t.id,'Deploy this egg','primary'):'')+
       pair(box('Deployment',row('Nest',t.nest)+row('Setup',mode(t))+row('Runtime',kit?.image||runtimeTypes[t.runtime])+
        row('Entry',t.entry)+row('Transport',(kit?.ports||['tcp']).map(transport).join(', '))+
        row('Minimum plan',(kit?.ram||(t.runtime==='paper'?2:1))+' GiB RAM · '+(kit?.disk||1)+' GiB disk')+
        empty(kit?.tip||(t.runtime==='paper'?'Requires the Minecraft EULA. The worker verifies the Paper download before first boot.':t.runtime==='jar'?'Upload your JAR before starting.':'An HTTP starter is written on first deployment.'))),
        box('Access & limits',row('Status',t.enabled?'Available':'Disabled',act('template',t.enabled?'Disable':'Enable','',{id:t.id},''))+
          (native.guarded?act('template','Save bandwidth',num('mbps','Mbps per direction on new deployments',t.mbps,1,10000),{id:t.id}):'')+
          row('Sysactyl profile','Launch settings, ports and resource requirements.',link('/downloads/egg/'+t.id,'Download JSON')))))
   }
   const q=(url.searchParams.get('q')||'').slice(0,80)
   const catalog=allEggs.filter(t=>(t.name+' '+t.nest+' '+mode(t)).toLowerCase().includes(q.toLowerCase()))
   const folders=[...new Set(catalog.map(t=>t.nest))]
   return cab('Server eggs',up(link('/engine','Native settings'),link('/request','Create a server','primary'))+
    box('Catalog · '+catalog.length+' of '+allEggs.length,`<form>${input('q','Search by name, nest or setup',q,'search','maxlength="80"')}<button>Search eggs</button>${q?link('/templates','Clear'):''}</form>`)+
    folders.map(n=>box(n,catalog.filter(t=>t.nest===n).map(t=>row(t.name,[mode(t),t.enabled?'Enabled':'Disabled',isDefaultEgg(t)?'Default':'Sysactyl'].join(' · '),link('/templates/'+t.id,'Manage'))).join(''))).join('')+
    (native.enabled?box('New template',act('template','Add template',pair(input('nest','Group','Applications'),input('name','Template name'))+
     pair(select('runtime','Runtime',Object.entries(runtimeTypes),'node'),input('entry','Entry file','index.js'))+
     pair(num('inside','Container TCP port',3000,1024,65535),num('cpu','CPU limit (%)',100,10,6400))+
     num('mbps','Bandwidth per direction (Mbps)',100,1,10000)+input('version','Paper version (only for Minecraft)','1.21.4','text','')+
     toggle('minecraft','This custom JAR runs a Minecraft server',false)+toggle('restart','Restart after host reboot unless stopped',true)+empty('Use a .js, .py or .jar file. Paper uses server.jar and port 25565. Disabling a template keeps existing deployments intact.'))):''))
 }


 const jobCard=v=>{
   const local=native.job(v.id)
   if(local)return row('Native deployment · '+local.phase,local.error||'Sysactyl daemon',link('/servers/'+v.id,'Refresh'))
   const j=wings.job(v.id)
   if(!j)return ''
   const info=owner?j.detail:j.phase==='Ready'?'Ready to connect.':!wings.binding(v.uid)?'Waiting for a verified external account. Contact support.':j.phase==='Review'?'An owner needs to check this installation.':'Refresh to check progress.'
   return row('Provisioning · '+j.phase,info,link(owner?'/automation':'/servers/'+v.id,owner?'Manage':'Refresh'))
 }
 if(page==='automation'||page==='profile'){
   const opt=c.wings||{},nodes=fleet()
   const status=box('Connection',row('Remote Application API',c.panel||'Add your panel URL under Free plan & uptime.',badge(wings.configured()?'Configured':'Needs setup'))+
    row('Installation queue','The worker reserves matching ports, submits one creation request and checks installation status.',badge(wings.ready()?'Enabled':'Paused'))+
    up(link('/hosting','Plan settings'),link('/nodes','Nodes'),link('/users','Link customers'),link('/guide/14','Setup guide'),wings.ready()?act('wingsSave','Pause worker','',{pause:'yes'},''):''))
   const list=all(`SELECT s.*,u.name customer FROM wings_jobs j JOIN servers s ON j.sid=s.id JOIN users u ON s.uid=u.id WHERE s.state='Queued' ORDER BY s.id`)
   const queue=box('Active deployments',many(list,s=>{
     const j=wings.job(s.id)
     const mc=!j.port?`<span hidden data-mc-retry="${s.id}" data-mc-name="${esc(s.name)}" data-mc-profile="${esc(s.game)}" data-original="${+externalMinecraft(JSON.parse(j.profile))}" data-latest="${+externalMinecraft(c.wings)}"></span>`:''
     const reset=j.phase==='Review'?`<details class="sx-setup"><summary>Return to manual queue</summary>${empty('First verify no server exists with this external ID. This releases the local allocation without deleting anything on the remote host.')}${act('wingsRetry','Release reservation',input('confirm','Enter '+j.external),{id:s.id,reset:'yes'},'')}</details>`:''
     return row(`#${s.id} · ${s.name} · ${s.customer}`,`${j.phase} · ${j.detail} · ${j.external}`,act('wingsRetry',j.port?'Check remote':'Retry',j.port?'':mc+'<label class="tick"><input type="checkbox" name="latest" value="yes"> Use current profile</label>',{id:s.id},''))+reset
   },'No pending automated installations.'))
   const fields=pair(select('local','Local node',nodes.map(n=>[n.id,n.v[0]]),opt.local),num('node','Remote node ID',opt.node||'',1))+
    input('name','Plan name',opt.name||'Minecraft Java')+pair(num('egg','Egg ID',opt.egg||'',1),num('cpu','CPU limit (%)',opt.cpu||100,1,10000))+
    input('image','Docker image',opt.image||'','text','required placeholder="Copy from your installed egg"')+input('startup','Startup command',opt.startup||'')+
    `<label>Egg environment (JSON)<textarea name="environment" rows="6" required maxlength="12000">${esc(JSON.stringify(opt.environment||{},null,2))}</textarea></label>`+
    empty('Use the exact non-secret settings from your egg. Never paste a panel key here. The request supplies the RAM and disk limits.')+
    toggle('minecraft','This plan runs a Minecraft server',externalMinecraft(opt))+toggle('start','Start after installation',opt.start!==false)+toggle('enabled','Enable automatic provisioning',opt.enabled)
   return page==='profile'?cab('Deployment profile',up(link('/automation','Provisioning queue'))+box('Game template',nodes.length?act('wingsSave','Save profile',fields):link('/nodes','Create your first node'))):cab('Provisioning',up(link('/profile','Deployment profile','primary'))+status+queue)
 }
 if(page==='campaigns'||page==='conversions'){
   const r=earn.settings()
   const settings=box('Campaign settings',act('earnConfig','Save campaigns',
    toggle('ads','Rewarded video ads · Lootably',r.ads)+toggle('link','Linkvertise',r.link)+
    pair(num('points','Credits per Linkvertise completion',r.points,1,100000),num('cooldown','Cooldown in minutes',r.cooldown,1,1440))+
    num('cap','Combined daily credit limit per account',r.cap,1,1000000)+empty('Lootably supplies the video payout. Configure whole credits in the placement. Verified amounts above the daily limit wait for owner review.')))
   const endpoints=box('Provider settings',row('Lootably','Conversion webhook URL for all event types',badge(earn.adsOK()?'Configured':'Keys missing'))+
    `<code>${esc(origin)}/rewards/lootably</code>`+row('Linkvertise','Set this destination and enable Anti-Bypassing.',badge(earn.linkOK()?'Configured':'Keys missing'))+
    `<code>${esc(origin)}/rewards/linkvertise</code>`+empty('Configuration checks only. Confirm each provider with a real approved completion before launch.')+link('/guide/16','Setup guide'))
   const log=box('Verified events',many(all(`SELECT x.*,u.name FROM conversions x JOIN users u ON u.id=x.uid
    ORDER BY CASE WHEN x.status IN ('Disputed','Review') THEN 0 ELSE 1 END,x.id DESC LIMIT 150`),v=>row(`#${v.id} · ${v.name} · ${v.provider}`,`${date(v.ts)} · ${v.amount} cr · ${v.status}`,
    v.status==='Review'?act('creditReview','Release credits','',{id:v.id},''):v.status==='Disputed'?link('/user/'+v.uid,'Inspect balance'):''),'No provider events yet.'))
   return page==='conversions'?cab('Reward events',up(link('/campaigns','Reward settings'))+log):cab('Reward settings',up(link('/conversions','Review reward events'))+pair(settings,endpoints))
 }
 if(page==='earn'){
   const opt=earn.settings(),v=earn.dashboard(u,key)
   const video=opt.ads&&earn.adsOK(),links=opt.link&&earn.linkOK()
   const ads=box('Video ads',video?empty('Lootably receives a random account identifier, IP address and browser type to find eligible videos. Credits appear after provider approval.')+
    act('loadAds',v.offers?'Refresh videos':'Load video ads')+(!v.offers?'':many(v.offers,x=>row(x.title,`${x.description} · ${x.amount} credits`,`<a class="btn" href="${esc(x.url)}" target="_blank" rel="noreferrer noopener">Watch ↗</a>`),'No matching videos. Try again later.')):empty('The owner has paused video rewards.'))
   const lv=box('Linkvertise',links?empty(`Earn ${opt.points} credits per verified completion. ${opt.cooldown} min cooldown. Complete the task and return in the same browser.`)+
    (v.wait?empty(`Available again in ${Math.ceil(v.wait/60000)} minutes.`):v.href?link(v.href,'Continue on Linkvertise ↗','primary'):act('linkStart','Start Linkvertise')):empty('The owner has paused Linkvertise.'))
   return cab('Earn credits',`<div class="stats">${stat('Wallet',u.credits+' cr')}${stat('Earned today',v.spent+' cr')}${stat('Daily limit',opt.cap+' cr')}</div>`+
    empty('External rewards are optional. Review provider terms before continuing. Daily limits reset at midnight UTC.')+pair(ads,lv)+up(link('/earn','Refresh status'),link('/wallet','Wallet'))+
    box('Reward history',many(all('SELECT * FROM conversions WHERE uid=? ORDER BY id DESC LIMIT 80',uid),x=>row(`#${x.id} · ${x.provider}`,`${date(x.ts)} · ${x.amount} credits`,badge(x.status)),'No rewards recorded yet.')))
 }

 if(page==='appearance')return cab('Appearance',NodeKit.appearance(look))
 if(page==='nodes'){
   const nodes=fleet(),section=path.split('/')[3]||'overview'
   notFound(!id||id==='new'||nodes.some(n=>n.id===id))
   const tab=NodeKit.pages.find(k=>k.toLowerCase()===section)
   notFound(tab)
   return cab('',NodeKit.html({fleet:nodes,list:machines(nodes),id,tab,local:native.enabled&&native.settings().node===id,offset:url.searchParams.get('p'),filter:url.searchParams.get('filter')}))
 }
 const free=capacity(u)
 const stats=quotas(u,free)
 const records=(who=null)=>many(all('SELECT l.*,u.name,a.name actorName FROM ledger l JOIN users u ON u.id=l.uid JOIN users a ON a.id=l.actor WHERE ? IS NULL OR l.uid=? ORDER BY l.id DESC LIMIT 100',who,who),r=>row((who?'':r.name+' · ')+r.reason,date(r.ts)+' · '+r.actorName+' · balance '+r.balance,badge((r.delta>0?'+':'')+r.delta)),'No transactions yet.')
 const count=(table,clause='')=>get(`SELECT count(*) n FROM ${table} ${clause}`).n
 const formBox=(title,content,note='')=>`<div class="narrow">${box(title,(note?empty(note):'')+content)}</div>`
 const mine=()=>all('SELECT * FROM servers WHERE uid=? ORDER BY id DESC',uid)
 const current=()=>mine().filter(v=>v.state==='Ready'||v.state==='Queued')
 const yours=(list= current())=>list.length?serverTiles(list):blank('No servers yet',c.queue?'Choose a game and set your memory and storage to send your first request.':'Your host has paused new server requests.',c.queue?link('/request','Request server','primary'):link('/support','Contact support'))
 const adminStatus=()=>box('Connections',row('Sysactyl daemon',native.enabled?'Native hosting enabled':'Optional VPS service',link('/engine','Manage'))+
   ((!native.enabled||c.panel)?row('Game panel',c.panel||'Set your external panel URL to connect game servers.',link('/hosting',c.panel?'Manage':'Connect'))+
   row('External provisioning',wings.ready()?'Automatic requests enabled':'Create a node and assign an egg to enable provisioning.',link('/automation','Provisioning'))+
   row('Game metrics',monitor.ready()?'Client credentials configured':'Connect the read-only metrics feed.',link('/monitors','Monitoring')):'')+
   (c.cloud?row('Reward providers',[earn.adsOK()?'Lootably':'',earn.linkOK()?'Linkvertise':''].filter(Boolean).join(' · ')||'No provider keys configured',link('/campaigns','Rewards')):''))
 const graphView=(server,base,detail='')=>charts({base,detail,version:native.live(server.id)?'native':'server',api:'/api/metrics/servers/'+server.id,canRead:monitor.linked(server)})
 const setupGraph=s=>monitor.linked(s)?'':blank('Metrics disconnected',owner?'Configure the Client API and bind this server to see live readings.':'Your host has not connected this server’s metrics yet.',owner?link('/guide/17','Connection guide'):link('/new?server='+s.id,'Ask support'),'Pulse')
 if(page==='system'){
   return cab('Panel health',charts({base:'/system',api:'/api/metrics/panel',detail:id||''})+
     up(link('/monitors','Game server metrics'),link('/guide/17','How readings work')))
 }
 if(page==='connections')return cab('Integrations',adminStatus()+box('Provider configuration',empty('Keep API credentials on the VPS. Configuration indicators check local settings. A live reading or a completed job confirms connectivity.')+
   up(link('/guide/19','Native hosting'),c.panel?link('/guide/14','External panel'):'',link('/guide/15','Paper'),c.cloud?link('/guide/16','Ad rewards'):'',link('/guide/17','Metrics'))))
 if(page==='monitors'||page==='usage'){
   const global=page==='monitors'
   if(id){
     notFound(global&&part==='metrics')
     const s=get("SELECT * FROM servers WHERE id=? AND state='Ready'",+id)
     notFound(s)
     return cab(s.name,up(link('/monitors','All servers'),badge(s.game))+setupGraph(s)+graphView(s,'/monitors/'+s.id+'/metrics',metric))
   }
   const ready=global?all("SELECT s.*,u.name account FROM servers s JOIN users u ON s.uid=u.id WHERE s.state='Ready' ORDER BY s.name"):current().filter(s=>s.state==='Ready')
   return cab(global?'Server monitoring':'Performance',
     (ready.length?box('Game servers',ready.map(s=>row(s.name,(global?s.account+' · ':'')+s.game+' · '+(monitor.linked(s)?'Configured':'Not connected'),link((global?'/monitors/':'/servers/')+s.id+'/metrics','View graphs'))).join('')):
      blank('No connected game servers',global?'Ready servers will appear here once provisioned.':'Choose a server after it finishes installing to see its performance.',
       global?link('/system','View panel health','primary'):link('/servers','My servers'),'Pulse'))+
      (global?native.enabled?box('Sysactyl daemon',row('Local monitoring','Native servers supply their own measurements.',link('/engine','Manage'))):box('Client API',row('External panel',monitor.ready()?'Configured · checks access on first reading':'Set the metrics URL and Client API key on your VPS.',link('/guide/17','Set up monitoring'))):
      !ready.length?charts({base:'/usage',api:'',version:'server',canRead:false}):''))
 }
 if(page==='home'){
   const list=current()
   return cab('',hero(u.name==='owner'?'My cloud':`${u.name}’s cloud`,`${u.credits} credits · ${c.uptime}`,up(link('/servers','My servers'),link('/store','Shop resources')))+stats+
     `<div class="section-title"><h2>Game servers</h2><a href="/servers">View all ${pic('Arrow')}</a></div>`+yours(list.slice(0,3)))
 }
 if(page==='resources'){
   const inUse=current()
   return cab('Resource limits',stats+box('Your plan',row('Uptime',c.uptime)+Object.entries({slots:'Server slots',ram:'Memory (GB)',disk:'Storage (GB)'}).map(([key,label])=>row(label,(u[key]-free[key])+' reserved · '+u[key]+' total',badge(free[key]+' available'))).join('')+up(link('/store','Buy resources','primary'),link('/orders','Orders')))+box('Reservations',many(inUse,s=>row(s.name,s.ram+' GB RAM · '+s.disk+' GB disk',link('/servers/'+s.id,'Details')),'No resources reserved.')))
 }
 if(page==='requests')return cab('My requests',up(link('/request','New request','primary'))+box('Request history',many(mine(),s=>row(s.name,date(s.ts)+' · '+s.state,link('/servers/'+s.id,'Details')),'No requests yet.')))
 if(page==='history')return cab('Credit history',up(link('/wallet','Wallet'),link('/orders','Orders'))+box('Recent transactions',records(uid)))
 if(page==='servers'&&!id)return cab('',hero('My servers',`${free.slots} ${free.slots===1?'slot':'slots'} available · ${free.ram} GB of memory free`,up(link('/request','Request server'),link('/usage','Performance')),'panel')+
   `<div class="section-title"><h2>Servers &amp; installations</h2><a href="/requests">Request history${pic('Arrow')}</a></div>`+
   (current().length?serverTiles(current()):blank('No servers yet','Your first server will appear here after you submit a request.',link('/resources','Check plan limits'),'Servers')))
 const externalConsent=page==='request'&&wings.ready()&&externalMinecraft(c.wings)?
    `<span hidden data-mc-external="${c.wings.egg}" data-mc-profile="${esc(c.wings.name)}"></span>`:''
 if(page==='request'&&native.enabled){
    const available=native.templates().filter(t=>t.enabled)
    const workers=native.choices(owner)
    const fields=input('name','Server name')+select('node','Deployment node',workers.map(n=>[n.id,n.v[0]+' · '+n.v[1]]),native.settings().node)+
      '<label data-egg-search hidden>Find an egg<input type="search" placeholder="Search games, bots or runtimes" maxlength="80" autocomplete="off"></label><label>Server egg<select name="template" data-egg-selector required>'+available.map(t=>{
        const kit=kits[t.kit]
        const method=(kit?!kit.auto:t.runtime==='jar')?'Upload files':'Auto install'
        return `<option value="${t.id}" ${String(t.id)===url.searchParams.get('egg')?'selected':''} data-method="${method}" data-nest="${esc(t.nest)}" data-ram="${kit?.ram||(t.runtime==='paper'?2:1)}" data-disk="${kit?.disk||1}" data-eula="${minecraftServer(t)?'yes':'no'}" data-custom-jar="${customJar(t)&&!minecraftServer(t)?'yes':'no'}" data-note="${esc(kit?.tip||(t.runtime==='jar'?'Upload the JAR before starting.':'Automatic installation.'))}" data-ports="${kit?.ports.length||1}" data-transport="${esc((kit?.ports||['tcp']).map(transport).join(', '))}">${esc(t.name)}</option>`
      }).join('')+'</select></label><p data-egg-summary aria-live="polite"></p>'+
      pair(num('ram','Memory (GiB)',Math.min(2,free.ram),1,512),num('disk','Storage (GiB)',Math.min(10,free.disk),1,8192))+
      '<div data-mc-custom hidden>'+toggle('customMinecraft','My JAR runs a Minecraft server',false)+'</div>'+
      '<p data-agreement hidden>The Minecraft EULA will open for confirmation before you continue.</p>'+
      '<noscript>Enable JavaScript to confirm the Minecraft EULA.</noscript>'
    const active=c.queue&&workers.length&&native.settings().node&&!native.settings().paused&&available.length
    return cab('Create server',stats+formBox('Choose an egg and node',!active?empty('Deployments paused. Check the native node and templates.'):!free.slots?empty('No server slots available.')+(c.cloud?link('/store','Shop resources'):''):
      act('request',owner||native.settings().auto?'Deploy server':'Send request',fields,{mode:'native'}),'Upload-based eggs stay stopped until you supply licensed server files. Multiple ports must be consecutive on the same node.')+
      (c.panel&&wings.ready()?box('Legacy provider',act('request','Request on external panel',externalConsent+input('name','Server name')+num('ram','Memory (GB)',2)+num('disk','Storage (GB)',10),{mode:'auto'})):''))
 }
 if(page==='request')return cab('Request server',stats+formBox('New request',c.queue?act('request','Join queue',externalConsent+input('name','Server name')+(wings.ready()?select('mode','Provisioning',[['auto',c.wings.name+' · Automatic'],['manual','Manual review']])+input('game','Manual request only',c.wings.name):input('game','Game or template','Minecraft Java'))+pair(num('ram','Memory (GB)',Math.min(2,free.ram),1),num('disk','Storage (GB)',Math.min(10,free.disk),1))):empty('Requests paused.'),wings.ready()?'Automatic requests use the configured plan and require a linked external account.':'Staff review each request. Resources are reserved while you wait.'))
 if(page==='servers'){
   const local=native.job(+id)
   const v=get('SELECT * FROM servers WHERE id=?',+id);notFound(v&&(v.uid===uid||owner&&local))
   const hasNative=local&&native.live(v.id)
   if(nativeTabs.includes(part))notFound(hasNative)
   if(part==='players')notFound(v.uid===uid)
   const root='/servers/'+v.id
   const nav=[[root,'Overview'],[root+'/metrics','Performance'],[root+'/network','Network']]
   if(v.uid===uid&&(!local||['jar','paper'].includes(JSON.parse(local.plan).runtime)))nav.push([root+'/players','Players'])
   if(hasNative)nav.splice(1,0,...nativeTabs.map(t=>[root+'/'+t,({api:'API',sftp:'SFTP'})[t]||t[0].toUpperCase()+t.slice(1)]))
   const switcher=v.state==='Ready'?tabs(nav,part==='metrics'?root+'/metrics':path):''
   const deployed=local?.spec?JSON.parse(local.spec):null
   const network=fleet().flatMap(n=>n.ports.filter(a=>a.server===id).map(a=>{
     const kit=deployedKit(deployed),offset=a.port-(deployed?.port||0)
     const info=deployed?' · '+transport(kit?.ports[offset])+' · Container '+(kit?.dynamic?a.port:deployed.inside+offset):''
     return row(NodeKit.endpoint(a),n.v[0]+info)
   }))
   if(nativeTabs.includes(part)){
     const addr=fleet().flatMap(n=>n.ports).find(a=>a.server===id)
     return cab(v.name,switcher+serverTools(part,v,local,addr?NodeKit.endpoint(addr):'Unassigned',v.uid===uid))
   }
   if(part==='metrics'){
     notFound(v.state==='Ready')
     return cab(v.name,switcher+setupGraph(v)+graphView(v,root+'/metrics',metric))
   }
   if(part==='network'){
     notFound(v.state==='Ready')
     return cab(v.name,switcher+box('Allocated addresses',network.join('')||empty('No port assigned yet. Contact your host to assign an allocation.'))+(hasNative&&native.guarded?box('Traffic policy',`<div data-native="${v.id}" data-tool="traffic"><p data-feedback role="status">Checking the host…</p></div>`+empty('Shared across this server’s ports. Dropped traffic counters restart whenever the host reloads network rules.')):'')+up(link('/new?server='+id,'Get support')))
   }
   let buttons=link('/new?server='+id,'Get support')
   if(path.endsWith('/players')){
     notFound(v.state==='Ready'&&path==='/servers/'+id+'/players')


     const {state,feed}=live.read(v.id)
     const setup=`<details class="sx-setup"><summary>Live player feed · ${feed?'Manage connection':'Connect Paper'}</summary>
     <p>Download the plugin into plugins/ and the private settings into plugins/SysactylLive/. Restart Paper 1.21.4 on Java 21. Keep the settings file private. Downloading new settings revokes the old key.</p>
     ${up(link('/downloads/SysactylLive.jar','Download plugin'),act('liveRotate',feed?'Rotate & download settings':'Download settings','',{serverId:id}),feed?act('liveDisconnect','Disconnect','',{serverId:id},''):'',link('/guide/15','Instructions'))}</details>`
     return cab(v.name+' · Players',switcher+setup+Players.html(state,{feed,serverId:v.id,consoleUrl:hasNative?root+'/console':c.panel?c.panel+'/server/'+v.ref:'',bridge:bridge(v,c),q:url.searchParams.get('q')||'',tab:url.searchParams.get('tab')||'all'})+(feed?'<script src="/roster.js" defer></script>':''))

   }
   if(local){
     const plan=JSON.parse(local.plan)
     return cab(v.name,switcher+box('Server details',row(v.game,v.ram+' GiB RAM · '+v.disk+' GiB storage · '+plan.cpu+'% CPU',badge(local.phase))+network.join('')+
       (kits[plan.kit]?empty(kits[plan.kit].tip):'')+
       (local.error?empty(local.error):'')+
       (hasNative?up(link(root+'/console','Open console','primary'),link(root+'/files','Files'),buttons):
        up(link(root,'Refresh'),v.uid===uid&&['Review','Waiting'].includes(local.phase)&&!local.spec?act('cancel','Cancel request','',{id},''):'',buttons)))+
        (owner?box('Host controls',queueJob(v,local,native.enabled)):''))
   }
   if(v.state==='Ready')buttons=link(root+'/metrics','Performance')+buttons
   if(v.state==='Queued'&&!wings.locked(v.id))buttons+=act('cancel','Cancel request','',{id},'')
   if(v.state==='Ready'&&c.panel)buttons=link(c.panel+'/server/'+v.ref,'Open console','primary')+buttons
   return cab(v.name,switcher+box('Server details',row(v.game,`${v.ram} GB RAM · ${v.disk} GB disk · ${c.uptime}`,badge(v.state))+network.join('')+jobCard(v)+up(buttons)+(v.state==='Ready'?empty('The console opens on the linked hosting panel. Sign in there with your hosting account.'):'')+(v.state==='Queued'?empty('Queue position · '+get("SELECT count(*) n FROM servers WHERE state='Queued' AND id<=?",v.id).n):'')))
 }
 if(page==='wallet')return cab('Wallet',up(link('/earn','Earn credits','primary'))+pair(box(u.credits+' credits',c.daily?u.lastDaily===new Date().toISOString().slice(0,10)?empty('Claimed today. Resets at midnight UTC.'):act('daily',`Claim ${c.daily} daily credits`):empty('Daily rewards paused.')),box('Redeem voucher',act('redeem','Redeem',input('code','Voucher code'))))+up(link('/history','View credit history')))
 const cart=cartFor(uid,c)
 if(page==='store')return cab('Resource store',up(link('/cart',`View cart · ${cart.total} credits`,'primary'))+(c.store?`<div class="cards">${Object.entries(items).map(([sku,[name,desc]])=>box(name,empty(desc)+row(`${c[sku]} credits each`)+act('cart','Add to cart',num('qty','Cart quantity',cart.lines.find(x=>x.sku===sku)?.qty||1,1,20),{sku}))).join('')}</div>`:empty('Purchases paused.'))+empty('Credit purchases increase the resources available for server requests.'))
 if(page==='cart')return cab('Cart',pair(box('Items',many(cart.lines,x=>row(x.name,`${x.qty} × ${c[x.sku]} credits`,act('cart','Update',num('qty','Quantity',x.qty,0,20),{sku:x.sku},'')),'Your cart is empty.')+empty('Set quantity to zero to remove an item.')+link('/store','Continue shopping')),box('Order summary',row('Balance',u.credits+' credits')+row('Total',cart.total+' credits')+(cart.lines.length&&c.store?cart.total<=u.credits?act('purchase','Confirm purchase','',{version:cart.key}):link('/wallet','Get credits'):'') )))
 if(page==='orders')return cab('Orders',box('Recent purchases',many(all('SELECT * FROM orders WHERE uid=? ORDER BY id DESC LIMIT 100',uid),v=>row('#'+v.id+' · '+v.summary,date(v.ts),badge(v.total+' credits')))))
 if(page==='account'){
    const currentPassword=password('Current password','current','current-password')
    const second=!factor?.available?'':box('Two-step sign-in',
     factor.enabled?row('Authenticator active','Each code can be used once.',badge('On'))+
       (factor.required?empty('Owner and staff accounts require an authenticator.'):act('mfaDisable','Turn off',currentPassword+otpInput(),{},'')):
       (factor.required?empty('Set up an authenticator to unlock the panel. Keep an encrypted backup of the setup key.'):empty('Add an authenticator app to protect your account.'))+
       (factor.setup?empty('Add this key as a time-based account in your authenticator. Keep it private. Use the six-digit code within 10 minutes.')+
       '<pre data-setup-key>'+esc(factor.setup)+'</pre>'+act('mfaConfirm','Verify and continue',otpInput()):
       act('mfaStart','Set up authenticator',currentPassword)))
    return cab('Account',second+pair(box(u.name,empty(u.role)+link('/appearance','Appearance')+act('logout','Sign out','',{},'')),
      box('Change password',act('password','Save password',currentPassword+password('New password · 12 characters minimum')))))
 }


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
   const total=count('users'), ready=count('servers'," WHERE state='Ready'"),waiting=count('servers'," WHERE state='Queued'")
   const adminCount=(path,i,label,value)=>`<a href="${path}" class="admin-count"><span>${pic(i)}${label}</span><strong>${value}</strong></a>`
   const cards=`<div class="admin-counts">${adminCount('/users','Users','Accounts',total)}${adminCount('/nodes','Nodes','Nodes',fleet().length)}${adminCount('/monitors','Servers','Ready servers',ready)}${adminCount('/queue','Clock','Queued',waiting)}</div>`
   const events=all('SELECT a.info,a.ts,u.name FROM audit a JOIN users u ON a.uid=u.id ORDER BY a.id DESC LIMIT 4')
   const steps=[['/policy','Workspace',c.brand],['/nodes','Node inventory',fleet().length?fleet().length+' configured':'Add your first node'],c.cloud?['/campaigns','Credit rewards',c.earn?.ads||c.earn?.link?'Enabled':'Providers paused']:['/engine','Native daemon',native.enabled?'Local VPS':'Configure hosting'],['/policies','Hosting policies',lawState().profile?'Operator details saved':'Set your operator details']]
   const tiles=steps.map(([href,label,hint])=>`<a href="${href}" class="setting-row"><div><strong>${label}</strong><small>${esc(hint)}</small></div>${pic('Arrow')}</a>`).join('')
   return cab('',hero('Administration',c.brand+(c.cloud?' · '+get('SELECT SUM(credits) n FROM users').n+' credits in circulation':' · Server hosting'),up(link('/system','Panel health'),link('/connections','Integrations')),'admin')+cards+
    pair(box('Hosting setup',tiles),box('Recent activity',many(events,a=>row(a.info,a.name+' · '+date(a.ts)),'Activity will appear when you make a change.')+up(link('/audit','View audit log')))))
 }
 if(page==='users'){
   const q=url.searchParams.get('q')||''
   return cab(c.cloud?'Users & credits':'Users',up(link('/create','New user','primary'))+box('Customers and staff',`<form>${input('q','Find by username',q,'search','maxlength="30"')}<button>Find</button></form>`+many(all("SELECT * FROM users WHERE instr(lower(name),lower(?))>0 ORDER BY id DESC LIMIT 200",q),v=>row(v.name,`${v.role}${c.cloud?' · '+v.credits+' credits':''}${v.active?'':' · Suspended'}`,link('/user/'+v.id,'Manage')))))
 }
 if(page==='create')return cab('New user',formBox('Account details',act('create','Create account',nameField+select('role','Role',roles.slice(0,2))+password('Password · 12 characters minimum'))))
 if(page==='user'){
   notFound(id)
   const v=get('SELECT * FROM users WHERE id=?',+id);notFound(v)
   const remote=wings.binding(v.id)
   const mapping=native.enabled&&!c.panel?'':box('External account',empty('Use the numeric ID of a verified non-admin customer on the configured panel.')+
     act('wingsUser','Link account',num('remote','Remote user ID',remote?.remote||'',1)+toggle('verified','I verified this account belongs to the customer',false),{id})+
     (remote?act('wingsUser','Remove link','',{id,remove:'yes'},''):''))
   const reset=uid===v.id?'':box('Reset password',empty('Resetting this password signs the user out on all devices.')+act('reset','Reset password',password('New password · 12 characters minimum')+password('Confirm your owner password','current','current-password')+(native.guarded?toggle('clearFactor','I verified the user’s identity. Reset their authenticator too.',false):''),{id},''))
   return cab(v.name,pair(c.cloud?box(v.credits+' credits',act('adjust','Apply adjustment',select('kind','Action',['Add','Set','Deduct'])+num('amount','Credits')+input('reason','Reason visible to the customer'),{id,before:v.credits})):'',box('Limits & access',act('manage','Save account',num('slots','Server slots',v.slots)+pair(num('ram','Memory (GB)',v.ram),num('disk','Disk (GB)',v.disk))+(uid===v.id?'':select('role','Role',roles.slice(0,2),v.role)+toggle('active','Allow access',v.active)),{id},'')))+(c.cloud?box('Transaction history',records(v.id)):'')+mapping+reset)
 }
 if(page==='transactions')return cab('Transactions',box('Recent credits and purchases',records()))
 if(page==='vouchers')return cab('Vouchers',pair(box('New code',act('code','Create voucher',input('code','Code')+num('amount','Credits',100,1)+pair(num('count','Total claims',10,1),num('days','Days valid',30,1,365)))),box('Issued codes',many(all('SELECT * FROM codes ORDER BY rowid DESC LIMIT 100'),v=>row(v.code+' · '+v.amount+' credits',v.remaining+' left · expires '+date(v.expires),v.remaining?act('disable','Disable','',{code:v.code},''):'')))))
 if(page==='audit')return cab('Audit log',box('Recent changes',many(all('SELECT a.*,u.name FROM audit a JOIN users u ON u.id=a.uid ORDER BY a.id DESC LIMIT 150'),v=>row(v.info,v.name+' · '+date(v.ts)))))
 if(page==='queue'){
   const list=all("SELECT s.*,u.name owner FROM servers s JOIN users u ON u.id=s.uid WHERE state IN ('Queued','Ready') ORDER BY state,s.id")
   return cab('Server queue',up(native.enabled?link('/engine','Native settings'):link('/automation','Provisioning'))+many(list,v=>native.job(v.id)?box('#'+v.id+' · '+v.name,row(v.owner+' · '+v.game,v.ram+' GiB RAM · '+v.disk+' GiB storage')+queueJob(v,native.job(v.id),native.enabled)):box('#'+v.id+' · '+v.name,row(v.owner+' · '+v.game,`${v.ram} GB memory · ${v.disk} GB storage`,badge(v.state))+jobCard(v)+(v.state==='Queued'?wings.locked(v.id)?'':up(act('fulfill','Link server',input('ref','Remote server ID'),{id:v.id,state:'Ready'}),act('fulfill','Decline','',{id:v.id,state:'Declined'},'')):act('fulfill','Retire link '+v.ref,wings.job(v.id)?input('confirm','After removing the external server, type '+v.ref):'',{id:v.id,state:'Retired'},''))),'No active requests.'))
 }
 const settings={
   policy:input('brand','Hosting name',c.brand)+input('message','Announcement',c.message,'text','maxlength="300"')+toggle('signup','Allow public sign-ups',c.signup),
   prices:toggle('store','Open store',c.store)+num('starting','Welcome credits',c.starting)+num('daily','Daily reward',c.daily)+Object.entries(items).map(([k,[name]])=>num(k,name+' price in credits',c[k])).join(''),
   desk:toggle('tickets','Accept tickets',c.tickets)+toggle('reopen','Allow customers to reopen',c.reopen)+num('ticketLimit','Open tickets per user',c.ticketLimit,1,100),
   hosting:toggle('queue','Accept new server requests',c.queue)+input('panel','External panel URL (optional)',c.panel,'url','placeholder="https://panel.example.com"')+input('uptime','Uptime label',c.uptime)+empty('Set actual hours on your host. The values below apply to new accounts.')+num('freeSlots','Server slots',c.freeSlots)+pair(num('freeRam','Memory (GB)',c.freeRam),num('freeDisk','Disk (GB)',c.freeDisk))
 }
 notFound(Object.hasOwn(settings,page))
 return cab(menu[page][0],formBox('Configuration',act('config','Save changes',settings[page],{group:page})))

}
export {render,signIn,problem,publicLegal,showGuide}
