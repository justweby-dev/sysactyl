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
 const child=spawn(process.execPath,['server.mjs'],{env:{
   PATH:process.env.PATH,PORT:String(port),PUBLIC_URL:url,DATA_DIR:dir,
   SYSACTYL_NATIVE:'1',SYSACTYL_CLOUD:'1',SYSACTYL_SOCKET:path.join(dir,'inactive.sock')
 }})
 let browser
 try{
   let log=''
   for await(const part of child.stdout){log+=part;if(log.includes('Sysactyl ready'))break}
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
   const agreement=page.locator('[name=eula]')
   const options=page.locator('[data-egg-selector] option')
   assert.equal(await options.count(),61)
   assert.equal(await page.locator('[data-egg-selector]').inputValue(),'3')
   assert.ok(await agreement.isVisible())
   assert.ok(await agreement.evaluate(input=>input.required&&!input.checked))
   await capture('Request')
   const gated=await page.locator('[data-egg-selector] option[data-eula=yes]').evaluateAll(opts=>opts.map(o=>o.value))
   assert.equal(gated.length,16)
   for(const id of gated){
      await page.locator('[data-egg-selector]').selectOption(id)
      assert.ok(await agreement.isVisible())
      assert.ok(await agreement.evaluate(input=>input.required&&!input.checked&&!input.checkValidity()))
   }
   console.log('Confirmed all 16 consent prompts block submission without approval')
   await filter.fill('FiveM')
   assert.equal(await options.count(),1)
   assert.match(await summary.textContent(),/Upload files.*TCP \+ UDP/)
   assert.equal(await agreement.isVisible(),false)
   await filter.fill('NoMatchingGame')
   assert.equal(await options.count(),0)
   assert.equal(await page.locator('main form:has([data-egg-selector]) button.primary').isDisabled(),true)
   await page.setViewportSize({width:390,height:844})
   await filter.fill('Bedrock')
   await filter.blur()
   assert.ok(await agreement.isVisible())
   assert.match(await summary.textContent(),/UDP/)
   await capture('Mobile')
   await filter.fill('auto install')
   assert.equal(await options.count(),13)
   await filter.fill('Source Engine')
   assert.equal(await options.count(),10)
   await filter.fill('FiveM')
   assert.equal(await options.count(),1)
   assert.ok((await page.locator('[data-egg-selector]').innerText()).includes('FiveM'))
   await page.goto(url+'/templates?q=Minecraft')
   await capture('Eggs-Mobile')
   assert.deepEqual(errors,[])
   console.log('Desktop and mobile layouts, catalog, filters and EULA checks passed.')
   if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'screens='+output+'\n')
 }finally{
   if(browser)await browser.close()
   if(child.exitCode===null){child.kill();await once(child,'exit')}
   fs.rmSync(dir,{recursive:true,force:true})
 }
}
checkCatalog().catch(err=>{console.error(err.message);process.exitCode=1})
