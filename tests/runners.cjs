'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {_electron}=require('playwright-core')
const version=require('../package.json').version
async function main(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-runners-'))
  const profile=path.join(root,'profile'),folder=path.join(root,'Atlas')
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder,'example.test.cjs'),"require('node:test')('example',()=>{})")
  const executablePath=process.argv[2]?path.resolve(process.argv[2]):require('electron')
  const args=['--user-data-dir='+profile,...(process.argv[2]?[]:[path.resolve(__dirname,'..')])]
  if(process.env.PROBE_TEST_BACKGROUND==='1')args.push('--window-position=-12000,-12000','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows')
  const env={...process.env},errors=[]
  delete env.ELECTRON_RUN_AS_NODE
  for(const name of ['OPENAI_API_KEY','GEMINI_API_KEY','DEEPSEEK_API_KEY'])delete env[name]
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
  const press=key=>p.keyboard.press(key)
  async function dimensions(width,height){
    await app.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setSize(w,h),[width,height])
    await p.waitForFunction(w=>Math.abs(innerWidth-w)<24,width)
  }
  const ipc=(route,data)=>p.evaluate(([r,d])=>window.probe.action(r,d),[route,data])
  const open=async()=>{
    await click('#tools .openConnections')
    await p.waitForSelector('#runnerPanel:not([hidden])')
  }
  const close=async()=>{
    await click('#apiClose')
    await p.waitForSelector('#connections',{state:'detached'})
  }
  const control=(id,op)=>'[data-runner="'+id+'"][data-policy="'+op+'"]'
  async function policy(id,to){
    if(to==='enabled'&&await p.locator('#reconnect [data-runner="'+id+'"]').count())await click('#reconnect summary')
    await click(control(id,to))
    if(to!=='enabled'){
      await p.waitForSelector('#runnerConfirm')
      assert.equal(await p.evaluate(()=>document.activeElement.dataset.policy),'cancel')
      if(id==='codex')await screenshot('impact')
      await click(control(id,'apply'))
    }
    await p.waitForFunction(([id,to])=>{
      const b=document.querySelector('#runnerPanel .runnerFeedback')
      const row=document.querySelector('[data-row="'+id+'"]')
      return b?.textContent&&row?.dataset.status===to
    },[id,to],{polling:40})
    const state=await ipc('state')
    assert.equal(state.runners.find(r=>r.id===id).status,to)
    assert.equal(state.providers.some(r=>r.id===id),to==='enabled')
  }
  try{
    await launch()
    await click('[data-do=add]')
    await p.fill('#folder',folder)
    await p.fill('#pname','Atlas · 示例应用')
    await click('[data-do=saveProject]')
    await p.waitForSelector('[data-key=check]')
    const draft='请检查整个项目的异常原因'
    await p.fill('#request',draft)
    await open()
    await screenshot('runners')
    assert.equal(await p.locator('.runnerRow').count(),7)
    await click(control('codex','removed'))
    await press('Escape')
    assert.equal((await ipc('state')).providers.length,7)
    await policy('codex','removed')
    await close()
    assert.equal(await p.inputValue('#provider'),'')
    assert.equal(await p.inputValue('#request'),draft)
    assert.equal(await p.locator('#provider option[value=codex]').count(),0)
    assert.equal((await ipc('state')).defaultProvider,'')
    await click('[data-id=audit][data-do=mode]')
    assert.match(await p.innerText('#routeHint'),/项目级排查需要|Cursor CLI|Antigravity CLI|Gemini CLI/)
    await app.close()
    await launch()
    assert.equal(await p.inputValue('#provider'),'')
    await open()
    await dimensions(850,650)
    await screenshot('compact')
    await policy('cursor','paused')
    await policy('agy','removed')
    await policy('cursor','enabled')
    await click('[data-policy=rescan]')
    await p.waitForFunction(()=>document.querySelector('.runnerFeedback')?.innerText.includes('更新'))
    await close()
    await click('[data-do=preferences]')
    assert.equal(await p.locator('#defaultRunner option[value=agy]').count(),0)
    await click('.prefs [data-do=runners]')
    await policy('agy','enabled')
    await policy('codex','enabled')
    await close()
    await p.selectOption('#defaultRunner','cursor')
    await click('#savePrefs')
    await p.waitForSelector('#modal',{state:'hidden'})
    assert.equal(await p.inputValue('#provider'),'cursor')
    await open()
    await policy('cursor','removed')
    await close()
    const item=(await ipc('state')).projects[0]
    const args={project:item.id,folder:item.folder,url:item.url,provider:'cursor',mode:'audit',request:'检查数据'}
    for(const route of ['start','suggestFlow']){
      const result=await ipc(route,args)
      assert.match(result.error,/停用或移除/)
    }
    assert.equal(await p.inputValue('#provider'),'')
    const id='gpt-api'
    const info=(await ipc('apiSettings')).find(t=>t.id===id)
    await ipc('saveConnection',{id,model:info.model,url:info.url,key:require('node:crypto').randomUUID(),effort:'auto'})
    const file=path.join(profile,'connection-gpt-api.bin')
    assert(fs.existsSync(file))
    await open()
    await policy(id,'paused')
    assert(fs.existsSync(file))
    for(const route of ['saveConnection','testConnection','configure'])assert.match((await ipc(route,{id})).error,/停用或移除/)
    await policy(id,'removed')
    assert(!fs.existsSync(file))
    for(const rest of ['codex','gemini','agy','gemini-api','deepseek-api'])await policy(rest,'removed')
    await screenshot('empty')
    await close()
    assert.equal((await ipc('state')).providers.length,0)
    await click('[data-do=mode][data-id=suite]')
    await click('[data-do=workflow]')
    assert.equal(await p.inputValue('#flowProvider'),'')
    await click('[data-do=flowSuggest]')
    await p.waitForSelector('#dialogError:not(:empty)')
    assert.match(await p.innerText('#dialogError'),/选择可用执行器/)
    await press('Escape')
    await p.waitForSelector('#modal',{state:'hidden'})
    await click('#start')
    await p.waitForSelector('.report .pill.pass',{timeout:20000})
    await p.waitForFunction(async()=>!(await window.probe.action('state')).active)
    await click('[data-do=nav][data-id=home]')
    await open()
    await policy('cursor','enabled')
    await close()
    assert.equal((await ipc('state')).providers.length,1)
    assert.equal((await ipc('state')).runs.length,1)
    assert.deepEqual(errors,[])
    console.log('PASS 7 runners, cancel / pause / remove / reconnect, cleared defaults, restart, stale requests, API deletion, offline suite')
  }catch(err){
    if(p&&!p.isClosed())console.error(await p.evaluate(()=>[document.querySelector('#connections .runnerFeedback')?.textContent,[...document.querySelectorAll('#runnerPanel .runnerRow')].map(x=>[x.dataset.row,x.dataset.status]),document.querySelector('#toast')?.textContent]),errors)
    throw err
  }finally{
    await app?.close()
    if(!capture)fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:300})
  }
}
main().catch(err=>{console.error(err);process.exitCode=1})
