'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
const {_electron}=require('playwright-core')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'probe-caption-')),profile=path.join(dir,'profile')
const executablePath=process.argv[2]?path.resolve(process.argv[2]):require('electron')
const args=['--user-data-dir='+profile,...(process.argv[2]?[]:[path.resolve(__dirname,'..')])]
if(process.env.PROBE_TEST_BACKGROUND==='1')args.push('--window-position=-12000,-12000','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows')
const folder=path.join(dir,'Atlas')
fs.mkdirSync(folder)
fs.writeFileSync(path.join(folder,'main.js'),'exports.count=require("./counter").count')
fs.writeFileSync(path.join(folder,'counter.js'),'exports.count=0')
fs.writeFileSync(path.join(folder,'counter.test.cjs'),"require('node:test')('counter',()=>require('node:assert/strict').equal(require('./main').count,1))")
const errors=[]
async function main(){
 const app=await _electron.launch({executablePath,args,env:{...process.env,OPENAI_API_KEY:'local-test-only-1234'}})
 const p=await app.firstWindow()
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(6000)
 const click=selector=>p.locator(selector).first().click()
 const capture=async file=>{if(process.env.QA)await p.screenshot({path:path.join(process.env.QA,file+'.png')})}
 try{
  assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile)
  await click('[data-do=add]')
  await p.fill('#folder',folder)
  await click('[data-do=saveProject]')
  await p.waitForSelector('[data-key=check]')
  if(process.platform==='win32'){
    await p.waitForSelector('#win-close')
    const y=await p.locator('#captionButtons svg').evaluateAll(list=>list.map(e=>e.getBoundingClientRect().y))
    assert.equal(y.length,3);assert(y.every(a=>a===y[0]))
    for(const svg of await p.locator('#captionButtons svg').all()){
      assert.deepEqual(await svg.evaluate(el=>[el.getBoundingClientRect().width,parseFloat(getComputedStyle(el).strokeWidth)]),[14,1.15])
    }
    await p.setInputFiles('#shotFiles',path.resolve(__dirname,'../web/icon.png'))
    await click('[data-shot]')
    await p.waitForSelector('.shot-open[open]')
    assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('#titlebar')).webkitAppRegion),'no-drag')
    const close=p.locator('#modal [aria-label="关闭"]')
    await close.hover()
    assert(await close.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}))
    assert(await p.evaluate(()=>[...document.querySelectorAll('#captionButtons button')].every(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+20,15)?.closest('#modal')!==null})))
    await capture('preview')
    await close.click()
    await p.waitForSelector('#modal',{state:'hidden'})
    await click('#clearShots')
    await click('#win-maximize')
    await p.waitForSelector('#win-maximize[aria-label="向下还原"]')
    await click('#win-maximize')
    await p.waitForSelector('#win-maximize[aria-label="最大化"]')
  }
  await click('#tools [data-do=connections]')
  await p.waitForSelector('#runnerPanel:not([hidden])')
  const ctl=(id,op)=>'[data-policy="'+op+'"][data-runner="'+id+'"]'
  assert.equal(await p.locator('[data-policy=path]').count(),4)
  await click(ctl('cursor','path'))
  await p.fill('#cliPath','invalid/path')
  await click(ctl('cursor','savePath'))
  await p.waitForSelector('#runnerConfirm .runnerFeedback:not(:empty)')
  const file=path.join(dir,'CLI 入口.cjs')
  fs.writeFileSync(file,'throw Error("never execute during setup")',{mode:0o755})
  await p.fill('#cliPath',file)
  await capture('path-edit')
  await click(ctl('cursor','savePath'))
  await p.waitForSelector('[data-row=cursor] small[title*="入口.cjs"]')
  await click(ctl('cursor','path'))
  assert.equal(await p.inputValue('#cliPath'),file)
  await click(ctl('cursor','resetPath'))
  await click(ctl('cursor','savePath'))
  await p.waitForSelector('[data-row=cursor]')
  await click(ctl('codex','removed'))
  await capture('remove-codex')
  await click(ctl('codex','apply'))
  await p.waitForSelector('#reconnect')
  await click('#apiClose')
  await p.waitForSelector('#connections',{state:'detached'})
  assert.equal(await p.locator('#provider option[value=codex]').count(),0)
  assert.deepEqual(await p.evaluate(()=>[
    issueRequest({title:'首行',detail:'首行\n详情'}),
    issueRequest({title:'标题',detail:'另一个现象'})
  ]),['首行\n详情','标题\n另一个现象'])
  await click('[data-id=cycle][data-do=mode]')
  await p.fill('#request','请修复整个项目的异常并运行回归')
  await p.selectOption('#provider','cursor')
  await click('#start')
  await p.waitForSelector('#projectList input')
  assert.equal(await p.inputValue('#jobScope'),'related')
  assert((await p.locator('#projectList input:checked').count())>0)
  const size=await app.evaluate(({BrowserWindow})=>{
    const w=BrowserWindow.getAllWindows()[0],old=w.getContentSize()
    w.setContentSize(1038,728)
    return old
  })
  try{
    const body=p.locator('#modal > .jobBody')
    await body.waitFor()
    const probe=async edge=>p.evaluate(edge=>{
      const body=document.querySelector('#modal > .jobBody')
      body.scrollTop=edge?body.scrollHeight:0
      const bounds=body.getBoundingClientRect()
      const region=selector=>{
        const el=document.querySelector(selector),b=el.getBoundingClientRect()
        return {visible:el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),y:b.y,clear:b.bottom<=bounds.top+1||b.top>=bounds.bottom-1}
      }
      return ['#jobProvider','#modal .spread [data-do=close]','#modal .actions [data-do=close]','#modal [data-do=confirm]'].map(region)
    },edge)
    const top=await probe(false),bottom=await probe(true)
    assert(top.every(r=>r.visible&&r.clear))
    assert.deepEqual(bottom,top)
    await p.locator('#jobProvider').hover()
    assert(await p.locator('#jobProvider').evaluate(e=>e.matches(':hover')))
    await capture('scrolled-job')
    await probe(false)
  }finally{
    await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),size)
  }
  await capture('scope')
  await p.selectOption('#jobScope','file')
  await p.waitForSelector('#sourcePath')
  await p.selectOption('#jobScope','project')
  await p.waitForSelector('#projectList input')
  for(const id of ['agy','gemini','cursor']){
    await p.selectOption('#jobProvider',id)
    await p.waitForSelector('#projectList input')
    assert.equal(await p.locator('#projectList input:checked').count(),3)
  }
  await p.selectOption('#jobProvider','gpt-api')
  await p.waitForSelector('#projectList input')
  assert.equal(await p.inputValue('#jobScope'),'related')
  await p.fill('#task','计数结果错误，检查 counter.js')
  await p.waitForSelector('#projectList input[value="counter.js"]:checked')
  await capture('related')
  await p.selectOption('#jobScope','file')
  await p.waitForSelector('#sourcePath')
  await click('[data-do=confirm]')
  await p.waitForSelector('#dialogError:not(:empty)')
  const errorBox=await p.locator('#dialogError').boundingBox()
  const actionBox=await p.locator('[data-do=confirm]').boundingBox()
  assert(errorBox.x+errorBox.width<=actionBox.x||errorBox.y+errorBox.height<=actionBox.y)
  await capture('manual-error')
  assert.equal(await p.locator('#projectList').count(),0)
  await p.keyboard.press('Escape')
  await p.waitForSelector('#modal',{state:'hidden'})
  assert.deepEqual(errors,[])
  if(process.platform==='win32'){
    await Promise.all([p.waitForEvent('close'),click('#win-close')])
  }
  console.log('PASS titlebar, overlay isolation, path edit, scopes, no Codex')
 }catch(err){
   if(!p.isClosed())await capture('ui-failure')
   console.error(errors);throw err
 }finally{await app.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})