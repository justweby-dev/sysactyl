'use strict'
// Test only on an isolated runner on loopback. No account tokens, browser or remote player data.
const fs=require('node:fs')
const {createBot}=require('mineflayer')
const [raw,username,marker,mode]=process.argv.slice(2)
const group=mode==='group'&&raw==='29029'
const port=Number(raw)
if(process.env.RUNNER_ENVIRONMENT!=='github-hosted'||!Number.isInteger(port)||port<29001||port>29064||!/^SxTest[0-9]+$/.test(username))
 throw Error('Disposable Minecraft lab only')
const timer=setTimeout(()=>process.exit(2),group?260000:75000)
const client=createBot({host:'127.0.0.1',port,username,auth:'offline',version:false,hideErrors:true,checkTimeoutInterval:35000})
let ended=false
client.once('error',e=>{console.log('client error',e.name,e.code||'');process.exit(3)})
client.once('kicked',reason=>{console.log('client disconnected',String(reason).slice(0,130));process.exit(4)})
client.once('end',()=>{clearTimeout(timer);process.exit(ended?0:5)})
client.once('spawn',async()=>{
 try{
  await client.waitForTicks(30)
  const pos=client.entity.position
  if(!pos||!Number.isFinite(pos.y)||!client.blockAt(pos))throw Error('No world chunk')
  fs.writeFileSync(marker,JSON.stringify({version:client.version,player:username,chunk:true,spawn:true}),{flag:'wx'})
  for(let i=0;i<(group?700:75)&&!fs.existsSync(marker+'.seen');i++){
   if(group&&i%12===0){
    if(!client.blockAt(client.entity.position))throw Error('Lost world data')
    await client.look(client.entity.yaw+Math.PI/4,0,true)
   }
   await new Promise(r=>setTimeout(r,350))
  }
  if(!fs.existsSync(marker+'.seen'))process.exit(6)
  ended=true
  client.quit()
 }catch(e){console.log('world entry error',e.message.slice(0,80));process.exit(7)}
})
