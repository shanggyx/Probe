'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {_electron}=require('playwright-core')

async function main(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-close-'))
  const profile=path.join(root,'profile'),folder=path.join(root,'示例项目')
  const gate=path.join(folder,'finish'),started=path.join(folder,'started')
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder,'wait.test.cjs'),`
    const fs=require('node:fs'),path=require('node:path')
    require('node:test')('wait for the actual close dialog',()=>{
      fs.writeFileSync(path.join(__dirname,'started'),'1')
      const end=Date.now()+25000
      while(!fs.existsSync(path.join(__dirname,'finish'))){
        if(Date.now()>end)throw Error('no release signal')
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20)
      }
    })
  `)
  const packaged=!!process.argv[2],executablePath=packaged?path.resolve(process.argv[2]):require('electron')
  const env={...process.env}
  delete env.ELECTRON_RUN_AS_NODE
  if(packaged&&process.platform==='win32')env.PATH=process.env.SystemRoot+'\\System32'
  const args=['--user-data-dir='+profile,...(packaged?[]:['.'])]
  if(env.PROBE_TEST_BACKGROUND==='1')args.push('--window-position=-12000,-12000','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows')
  let app
  try{
    app=await _electron.launch({executablePath,args,env,timeout:30000})
    const p=await app.firstWindow(),errors=[]
    p.setDefaultTimeout(12000)
    p.on('pageerror',err=>errors.push(err.message))
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile)
    const act=(route,data)=>p.evaluate(([r,d])=>window.probe.action(r,d),[route,data])
    const close=()=>app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].close()})
    const current=()=>JSON.parse(fs.readFileSync(path.join(profile,'workspace.json'))).runs[0]
    await p.waitForSelector('.welcome')
    await p.locator('[data-do=add]').first().click()
    await p.fill('#folder',folder)
    await p.fill('#pname','退出确认')
    await p.locator('[data-do=saveProject]').click()
    await p.waitForSelector('[data-key=check]')
    await p.locator('[data-do=mode][data-id=suite]').click()
    await p.locator('[data-do=start]').click()
    async function running(){
      for(let i=0;i<300&&!fs.existsSync(started);i++)await new Promise(resolve=>setTimeout(resolve,40))
      assert(fs.existsSync(started),'the test process must actually start')
      assert.equal((await act('ping')).id,current().id)
    }
    await running()
    await close()
    await p.waitForSelector('#exitPrompt[open]')
    const ticket=await p.getAttribute('#exitPrompt','data-ticket')
    await close()
    assert.equal(await p.locator('#exitPrompt').count(),1)
    assert.equal(await p.getAttribute('#exitPrompt','data-ticket'),ticket)
    assert.equal(await p.evaluate(()=>document.activeElement.id),'exitKeep')
    for(const id of ['exitKeep','exitStop']){
      assert(await p.locator('#'+id).evaluate(e=>{
        const r=e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&getComputedStyle(e).cursor==='pointer'
      }))
    }
    await p.keyboard.press('Escape')
    await p.waitForSelector('#exitPrompt',{state:'detached'})
    assert.match((await act('closeAnswer',{ticket,choice:'stop'})).error,/已失效/)
    assert.equal((await act('ping')).id,current().id)
    await close()
    await p.click('#exitKeep')
    await p.waitForSelector('#exitPrompt',{state:'detached'})
    await close()
    await p.waitForSelector('#exitPrompt[open]')
    const last=await p.getAttribute('#exitPrompt','data-ticket')
    fs.writeFileSync(gate,'done')
    await p.waitForSelector('#exitPrompt',{state:'detached'})
    await p.waitForSelector('.report .pill.pass')
    assert.equal(current().status,'done')
    assert.equal(current().items[0].status,'pass')
    assert.equal((await act('ping')).id,undefined)
    fs.unlinkSync(gate)
    fs.unlinkSync(started)
    await p.locator('[data-do=retry]').first().click()
    await running()
    await close()
    await p.waitForSelector('#exitPrompt[open]')
    assert.match((await act('closeAnswer',{ticket:last,choice:'stop'})).error,/已失效/)
    assert.equal((await act('ping')).id,current().id)
    const exited=app.waitForEvent('close',{timeout:20000})
    await p.locator('#exitStop').click()
    await exited
    app=null
    assert.equal(current().status,'stopped')
    assert.equal(current().items[0].status,'stopped')
    assert.deepEqual(errors,[])
    console.log('Exit OK: continue / Esc / duplicate / stale / completed during confirmation / stop and save')
  }finally{
    fs.writeFileSync(gate,'done')
    if(app){
      const page=app.windows()[0]
      for(let i=0;page&&i<250;i++){
        const active=await page.evaluate(()=>window.probe.action('ping')).catch(()=>null)
        if(!active?.id)break
        await new Promise(resolve=>setTimeout(resolve,40))
      }
      await app.close()
    }
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:300})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
