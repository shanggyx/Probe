'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {_electron}=require('playwright-core')
const version=require('../package.json').version
async function main(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-shell-'))
  const profile=path.join(root,'profile'),folder=path.join(root,'Atlas')
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder,'example.test.cjs'),"require('node:test')('example',()=>{})")
  const executablePath=process.argv[2]?path.resolve(process.argv[2]):require('electron')
  const args=['--user-data-dir='+profile,...(process.argv[2]?[]:[path.resolve(__dirname,'..')])]
  if(process.env.PROBE_TEST_BACKGROUND==='1')args.push('--window-position=-12000,-12000','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows')
  const env={...process.env},errors=[]
  delete env.ELECTRON_RUN_AS_NODE
  const capture=process.env.PROBE_CAPTURE==='1'
  if(capture)console.log('Evidence:',root)
  let app,p
  async function launch(){
    app=await _electron.launch({executablePath,args,env})
    p=await app.firstWindow()
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(6000)
    await p.waitForSelector('#toggleSide')
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile)
    assert.equal(await p.innerText('#version'),'v'+version)
  }
  const screenshot=name=>capture&&p.screenshot({path:path.join(root,name+'.png')})
  const click=selector=>p.locator(selector).first().click()
  const key=key=>p.keyboard.press(key)
  const rect=selector=>p.locator(selector).boundingBox()
  async function dimensions(width,height){
    await app.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setSize(w,h),[width,height])
    await p.waitForFunction(w=>Math.abs(innerWidth-w)<24,width)
  }
  try{
    await launch()
    await click('[data-do=add]')
    await p.fill('#folder',folder)
    await p.fill('#pname','Atlas · 示例应用')
    await click('[data-do=saveProject]')
    await p.waitForSelector('[data-key=check]')
    await screenshot('desktop')
    const controls=await p.evaluate(()=>({
      bar:getComputedStyle(document.querySelector('#titlebar')).webkitAppRegion,
      buttons:getComputedStyle(document.querySelector('#menuBar')).webkitAppRegion,
      caption:navigator.windowControlsOverlay?.getTitlebarAreaRect().toJSON(),
      overlay:navigator.windowControlsOverlay?.visible,
      resize:getComputedStyle(document.querySelector('#request')).resize
    }))
    console.log('Window',controls)
    assert.equal(controls.bar,'drag')
    assert.equal(controls.buttons,'no-drag')
    if(process.platform==='win32'){
      assert(!controls.overlay)
      const rects=await p.locator('#captionButtons svg').evaluateAll(list=>list.map(e=>e.getBoundingClientRect().y))
      assert.equal(rects.length,3)
      assert(rects.every(y=>y===rects[0]))
    }
    assert.equal(controls.resize,'none')
    const before=await rect('#request')
    assert(before.height>=110)
    for(const [width,height] of [[850,650],[1030,740],[1280,880],[1536,820]]){
      await dimensions(width,height)
      for(const mode of ['suite','audit','manual','cycle']){
        await click('#modes [data-id="'+mode+'"]')
        const pos=await p.evaluate(()=>{
          const box=s=>document.querySelector(s).getBoundingClientRect()
          const hit=s=>{const r=box(s);return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest(s)!=null}
          const card=box('.compose'),grip=box('#resizeGrip'),start=box('#start')
          return {margin:[card.bottom-grip.bottom,card.right-grip.right],gap:grip.left-start.right,
            grip:hit('#resizeGrip'),start:document.querySelector('#start').disabled||hit('#start'),
            settings:hit('[data-do=preferences]'),news:hit('[data-do=changelog]'),scroll:document.querySelector('main').scrollWidth-document.querySelector('main').clientWidth}
        })
        assert(pos.margin.every(v=>v>=0&&v<=5)&&pos.gap>=8&&pos.grip&&pos.start&&pos.settings&&pos.news&&pos.scroll<=1,JSON.stringify({width,mode,pos}))
        if(mode==='audit')await screenshot('window-'+width)
      }
    }
    await click('#modes [data-id=audit]')
    const grip=await rect('#resizeGrip')
    await p.bringToFront()
    await p.mouse.move(grip.x+12,grip.y+12)
    await p.mouse.down()
    await p.mouse.move(grip.x-32,grip.y+82,{steps:9})
    await p.mouse.up()
    const delta=(await rect('#request')).height-before.height
    assert(Math.abs(delta-70)<2,'Drag delta '+delta+' px, expected 70 px')
    assert.equal(await p.isVisible('dialog'),false)
    await p.dblclick('#resizeGrip')
    assert.equal((await rect('#request')).height,before.height)
    await p.focus('#resizeGrip')
    await key('ArrowDown')
    assert.equal((await rect('#request')).height,before.height+16)
    await key('Home')
    await p.fill('#request','保留这份草稿')
    await click('#menuBar button:nth-child(2)')
    await click('[data-cmd=selectAll]')
    await p.waitForFunction(()=>document.querySelector('#request').selectionStart===0&&document.querySelector('#request').selectionEnd===6)
    await click('#toggleSide')
    assert(!await p.isVisible('aside'))
    await key('Control+b')
    assert(await p.isVisible('aside'))
    await click('[data-do=nav][data-id=history]')
    await click('#prevPage')
    assert.equal(await p.inputValue('#request'),'保留这份草稿')
    await key('Alt+ArrowRight')
    await p.waitForFunction(()=>document.querySelector('#title').textContent==='运行历史')
    await key('Alt+ArrowLeft')
    await click('#menuBar button:nth-child(4)')
    await screenshot('help')
    await key('Enter')
    await p.waitForSelector('#releases summary')
    assert.equal(await p.innerText('#releases summary small'),'当前版本')
    assert((await p.locator('#releases details').count())>=4)
    await screenshot('updates')
    await key('Escape')
    await click('[data-do=changelog]')
    await p.waitForSelector('#releases summary')
    await key('Escape')
    await click('[data-do=preferences]')
    await p.fill('#prefLimit','0')
    await click('#savePrefs')
    await p.waitForSelector('#dialogError:not(:empty)')
    await key('Escape')
    await key('Control+,')
    await p.waitForSelector('#defaultRunner')
    assert.equal(await p.inputValue('#prefLimit'),'256')
    await p.selectOption('#defaultRunner','cursor')
    await p.selectOption('#prefHeight','180')
    await p.fill('#prefLimit','360')
    await screenshot('settings')
    await click('#savePrefs')
    await p.waitForSelector('#modal',{state:'hidden'})
    assert.equal(await p.inputValue('#provider'),'cursor')
    assert.equal(await p.inputValue('#request'),'保留这份草稿')
    await app.close()
    await launch()
    assert.equal(await p.inputValue('#provider'),'cursor')
    assert.equal((await rect('#request')).height,180)
    await click('[data-do=preferences]')
    assert.equal(await p.inputValue('#prefLimit'),'360')
    assert.equal(await p.locator('.channel').count(),7)
    const data=JSON.parse(fs.readFileSync(path.join(profile,'workspace.json')))
    assert.equal(data.runs.length,0)
    assert.equal(data.issues.length,0)
    assert.deepEqual(errors,[])
    console.log('PASS desktop shell',version,'16 layouts, drag, reset, menus, navigation, settings, restart; no job launched')
  }finally{
    await app?.close()
    if(!capture)fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:300})
  }
}
main().catch(err=>{console.error(err);process.exitCode=1})
