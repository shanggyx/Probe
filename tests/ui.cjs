'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {_electron}=require('playwright-core')
async function main(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-desktop-'))
  const profile=path.join(root,'profile')
  const folder=path.join(root,'示例项目')
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder,'example.test.cjs'),"require('node:test')('hello',()=>{})")
  const executablePath=process.argv[2]?path.resolve(process.argv[2]):require('electron')
  const args=['--user-data-dir='+profile,...(process.argv[2]?[]:['.'])]
  if(process.env.PROBE_TEST_BACKGROUND==='1')args.push('--window-position=-12000,-12000','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows')
  const env={...process.env}
  delete env.ELECTRON_RUN_AS_NODE
  if(process.argv[2])env.PATH=process.env.SystemRoot+'\\System32'
  let app
  try{
    app=await _electron.launch({executablePath,args,env,timeout:25000})
    const p=await app.firstWindow(),errors=[]
    p.setDefaultTimeout(9000)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',msg=>{if(msg.type()==='error')console.log(msg.text())})
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile)
    assert.match(p.url(),/^file:/)
    await p.waitForSelector('.welcome')
    assert.equal(await p.evaluate(()=>typeof require),'undefined')
    const btn=(op,id)=>p.locator('[data-do="'+op+'"]'+(id?'[data-id="'+id+'"]':'')).first().click()
    await btn('add')
    await p.fill('#folder',folder)
    await p.fill('#pname','Atlas · 示例应用')
    await p.fill('#aliases','示例')
    await btn('saveProject')
    await p.waitForSelector('[data-key=check]')
    await btn('mode','cycle')
    await p.waitForSelector('#modes .active[data-id=cycle]')
    assert.match(await p.innerText('#scenario'),/修复后复测/)
    if(await p.isEnabled('[data-do=start]')){
      await p.fill('#request','检查示例项目重复提交的问题')
      await btn('start')
      await p.waitForSelector('#task')
      assert.match(await p.innerText('dialog'),/只读排查/)
      assert.equal(await p.locator('input[name=after]:checked').count(),2)
      if(await p.isEnabled('[data-do=confirm]')){
      await p.locator('input[name=after]').evaluateAll(list=>list.forEach(x=>x.checked=false))
      await btn('confirm')
      await p.waitForSelector('#dialogError:not(:empty)')
      assert.match(await p.innerText('#dialogError'),/至少/)
      }
      await btn('close')
      assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'workspace.json'))).runs.length,0)
    }
    await p.fill('#request','【紧急】【偶发】示例')
    await p.fill('#request','示例')
    assert.equal(await p.inputValue('#frequency'),'待确认')
    assert.equal(await p.inputValue('#priority'),'一般')
    await btn('mode','manual')
    await p.fill('#request','【偶发】【紧急】示例同步时重复提交')
    await btn('start')
    await btn('issue')
    assert.equal(await p.inputValue('#ip'),'紧急')
    assert.equal(await p.inputValue('#ifreq'),'偶发')
    await p.selectOption('#is','已关闭')
    await btn('tag')
    await p.waitForSelector('dialog',{state:'hidden'})
    await btn('nav','home')
    await btn('mode','suite')
    await btn('start')
    await p.waitForSelector('.report .pill.pass')
    await p.waitForSelector('.panelhead .pill.pass')
    await btn('retry')
    // A promise is truthy in several desktop runners. Poll the resolved state.
    const deadline=Date.now()+30000
    while(true){
      const state=await p.evaluate(()=>window.probe.action('state'))
      if(!state.active&&state.runs.length===2&&state.runs.every(r=>r.status==='done'))break
      if(Date.now()>deadline)throw Error('重试结果未在 30 秒内保存')
      await new Promise(resolve=>setTimeout(resolve,40))
    }
    await p.waitForSelector('.report .pill.pass')
    await btn('nav','history')
    await p.waitForSelector('#listing .listrow:nth-child(2)')
    await btn('nav','home')
    assert.equal(await p.locator('#recent .pill.pass').count(),2)
    assert.deepEqual(errors,[])
    if(process.env.PROBE_CAPTURE){
      fs.mkdirSync('docs',{recursive:true})
      await p.screenshot({path:'docs/desktop.png'})
    }
    console.log('Desktop OK',p.url())
  }finally{
    if(app)await app.close()
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:300})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
