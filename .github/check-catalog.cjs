// Use a disposable, loopback-only panel and the hosted runner's installed Chrome.
const {chromium}=require('playwright-core')
const {spawn}=require('node:child_process')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {tmpdir}=require('node:os')
const {once}=require('node:events')

async function checkCatalog(){
 const dir=fs.mkdtempSync(path.join(tmpdir(),'sysactyl-browser-'))
 const port=22765,url='http://127.0.0.1:'+port
 // No game code or vendor assets here. Exercise a real panel against an isolated transport fixture.
 const ops=[]
 const worker=require('node:http').createServer(async(req,res)=>{
   let body=''
   for await(const part of req)body+=part
   const {op}=JSON.parse(body)
   ops.push(op)
   res.end(JSON.stringify(({deploy:{created:true},logs:{status:'stopped',text:''},metrics:{status:'stopped',cpu:0,ram:0,disk:0,rx:0,tx:0}})[op]||{}))
 })
 const socket=path.join(dir,'worker.sock')
 worker.listen(0,'127.0.0.1')
 await once(worker,'listening')
 const stub=path.join(dir,'transport.mjs')
 fs.writeFileSync(stub,`import http from 'node:http'
 const original=http.request
 http.request=(opts,...rest)=>original(opts.socketPath===process.env.SYSACTYL_SOCKET?
   {...opts,socketPath:undefined,host:'127.0.0.1',port:${worker.address().port}}:opts,...rest)`)
 const child=spawn(process.execPath,['--import',stub,'server.mjs'],{env:{
   PATH:process.env.PATH,PORT:String(port),PUBLIC_URL:url,DATA_DIR:dir,
   SYSACTYL_NATIVE:'1',SYSACTYL_CLOUD:'1',SYSACTYL_SOCKET:socket
 }})
 let browser
 try{
   let log=''
   for await(const part of child.stdout.iterator({destroyOnReturn:false})){log+=part;if(log.includes('Sysactyl ready'))break}
   const password=log.match(/Initial password: (\w+)/)?.[1]
   assert.ok(password,'Could not initialize the ephemeral panel')
   browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true})
   const page=await browser.newPage({viewport:{width:1440,height:940},deviceScaleFactor:1})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   page.setDefaultTimeout(10000)
   await page.goto(url+'/login')
   await page.locator('input[name="name"]').fill('owner')
   await page.locator('input[name="password"]').fill(password)
   const login=page.waitForResponse(r=>r.url()===url+'/login'&&r.request().method()==='POST')
   await page.locator('form[action="/login"] button').click()
   const response=await login
   assert.equal(response.request().headers().origin,url,'Browser must submit the configured Origin')
   assert.equal(response.status(),303,'Login form POST was rejected')
   await page.waitForURL(url+'/')
   const output=fs.mkdtempSync(path.join(tmpdir(),'sysactyl-previews-'))
   const capture=async name=>{
     console.log('Checking',name)
     await page.evaluate(()=>document.fonts.ready)
     await page.waitForTimeout(1200)
     assert.ok(await page.locator('main').count())
     const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
     if(overflow>1)console.log('Layout widths',await page.evaluate(()=>[...document.querySelectorAll('main,main *')].filter(x=>x.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(x=>[x.tagName,x.className?.toString().slice(0,45),x.clientWidth])))
     assert.ok(overflow<=1,name+' overflows by '+overflow+'px')
     await page.screenshot({path:path.join(output,'Sysactyl-'+name+'.png')})
   }
   for(const [route,name] of [['/','Cloud'],['/servers','Servers'],['/manage','Admin'],['/templates','Eggs'],['/templates/3','Paper']]){
     await page.goto(url+route)
     await capture(name)
   }
   console.log('Checking Paper deployment link')
   await page.locator('main a[href="/request?egg=3"]').click()
   await page.waitForURL(url+'/request?egg=3')
   const filter=page.locator('[data-egg-search] input')
   const summary=page.locator('[data-egg-summary]')
   const dialog=page.locator('dialog.mc-agreement')
   const agreement=dialog.locator('[name=eula]')
   const accept=dialog.locator('[data-mc-submit]')
   const cancel=dialog.locator('[data-mc-cancel]')
   const create=page.locator('main form:has([data-egg-selector]) button.primary')
   const field=page.locator('main input[name="name"]')
   const fresh=async()=>{
     await dialog.waitFor({state:'visible'})
     assert.ok(await agreement.evaluate(input=>input.required&&!input.checked&&!input.checkValidity()))
     assert.ok(await accept.isDisabled())
     assert.equal(await dialog.locator('a').getAttribute('href'),'https://www.minecraft.net/en-us/eula')
     assert.ok(await dialog.evaluate(el=>{const b=el.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1}))
   }
   const options=page.locator('[data-egg-selector] option')
   assert.equal(await options.count(),61)
   assert.equal(await page.locator('[data-egg-selector]').inputValue(),'3')
   await field.fill('Orchard')
   assert.ok(await dialog.isHidden())
   await capture('Request')
   await create.click()
   await fresh()
   await capture('Minecraft-Agreement')
   await agreement.check()
   assert.ok(await accept.isEnabled())
   await page.keyboard.press('Escape')
   assert.ok(await dialog.isHidden())
   const gated=await page.locator('[data-egg-selector] option[data-eula=yes]').evaluateAll(opts=>opts.map(o=>o.value))
   assert.equal(gated.length,16)
   for(const id of gated){
      await page.locator('[data-egg-selector]').selectOption(id)
      await create.click()
      await fresh()
      await cancel.click()
      assert.ok(await dialog.isHidden())
   }
   console.log('Confirmed all 16 consent prompts block submission without approval')
   await filter.fill('FiveM')
   assert.equal(await options.count(),1)
   assert.match(await summary.textContent(),/Upload files.*TCP \+ UDP/)
   assert.ok(await page.locator('[data-agreement]').isHidden())
   await filter.fill('NoMatchingGame')
   assert.equal(await options.count(),0)
   assert.equal(await page.locator('main form:has([data-egg-selector]) button.primary').isDisabled(),true)
   await page.setViewportSize({width:390,height:844})
   await filter.fill('Bedrock')
   await filter.blur()
   assert.ok(await page.locator('[data-agreement]').isVisible())
   assert.match(await summary.textContent(),/TCP \+ UDP/)
   await capture('Mobile')
   await create.click()
   await fresh()
   await capture('Minecraft-Agreement-Mobile')
   await cancel.click()
   await filter.fill('auto install')
   assert.equal(await options.count(),13)
   await filter.fill('Source Engine')
   assert.equal(await options.count(),10)
   await filter.fill('FiveM')
   assert.equal(await options.count(),1)
   assert.ok((await page.locator('[data-egg-selector]').innerText()).includes('FiveM'))
   await page.goto(url+'/templates?q=Minecraft')
   await capture('Eggs-Mobile')
   assert.ok(!ops.includes('deploy'))
   await page.goto(url+'/request?egg=3')
   await field.fill('Orchard')
   await page.locator('main input[name=disk]').fill('2')
   await create.click()
   await fresh()
   await agreement.check()
   await accept.click()
   await page.waitForURL(url+'/servers/1')
   for(let i=0;i<40&&!ops.includes('deploy');i++)await page.waitForTimeout(120)
   assert.equal(ops.filter(x=>x==='deploy').length,1)
   await page.goto(url+'/servers/1/console')
   await page.locator('[data-power]:has-text("stopped")').waitFor()
   const power=op=>page.locator('[data-operation="'+op+'"]')
   await power('start').click()
   await fresh()
   await capture('Minecraft-Start-Mobile')
   await cancel.click()
   assert.ok(!ops.includes('start'))
   for(const op of ['start','restart']){
     if(op==='restart')await page.setViewportSize({width:1440,height:940})
     await power(op).click()
     await fresh()
     if(op==='restart')await capture('Minecraft-Restart')
     await agreement.check()
     await accept.click()
     await page.locator('[data-feedback]:has-text("Completed")').waitFor()
     assert.equal(ops.filter(x=>x===op).length,1)
   }
   await power('stop').click()
   await page.locator('[data-feedback]:has-text("Completed")').waitFor()
   assert.ok(await dialog.isHidden())
   assert.equal(ops.filter(x=>x==='stop').length,1)
   assert.deepEqual(errors,[])
   console.log('Desktop and mobile layouts, catalog, filters and EULA checks passed.')
   if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'screens='+output+'\n')
 }finally{
   if(browser)await browser.close()
   worker.close()
   if(child.exitCode===null){child.kill();await once(child,'exit')}
   fs.rmSync(dir,{recursive:true,force:true})
 }
}
checkCatalog().catch(err=>{console.error(err.message);process.exitCode=1})
