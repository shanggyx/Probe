'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {_electron}=require('playwright-core')

// Only inspect the confirmation UI. Paid calls require a separate live run.
async function main(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-regression-'))
  const profile=path.join(root,'profile')
  const a=path.join(root,'Alpha'),b=path.join(root,'Beta'),moved=path.join(root,'Gamma')
  for(const folder of [a,b,moved])fs.mkdirSync(folder)
  fs.mkdirSync(path.join(a,'desktop'))
  fs.writeFileSync(path.join(a,'desktop','turns.js'),'module.exports={}')
  // Only the third question incorrectly interprets “do not open”.
  fs.writeFileSync(path.join(a,'desktop','folders.js'),[
    "exports.localIntent=text=>({open:text.includes('note.txt')})",
    "exports.inspectionIntent=(_,items)=>({query:items[0].text.split(' ').pop()})"
  ].join('\n'))
  const env={...process.env}
  delete env.ELECTRON_RUN_AS_NODE
  const executablePath=process.argv[2]?path.resolve(process.argv[2]):require('electron')
  const args=['--user-data-dir='+profile,...(process.argv[2]?[]:[path.resolve(__dirname,'..')])]
  if(process.env.PROBE_TEST_BACKGROUND==='1')args.push('--window-position=-12000,-12000','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows')
  const failures=[]
  function check(label,actual,expected){
    if(actual===expected)console.log('PASS',label)
    else{
      failures.push(label)
      console.error('FAIL',label,'expected',expected,'actual',actual)
    }
  }
  let app
  try{
    app=await _electron.launch({executablePath,args,env,timeout:25000})
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile)
    const p=await app.firstWindow()
    await require('./background.cjs')(app)
    p.setDefaultTimeout(12000)
    p.on('pageerror',e=>failures.push(e.message))
    const control=(op,id)=>p.locator('[data-do="'+op+'"]'+(id?'[data-id="'+id+'"]':'')+':visible').first()
    const click=(op,id)=>control(op,id).click()
    const nav=id=>click('nav',id)
    const modalClosed=()=>p.locator('#modal').waitFor({state:'hidden'})
    async function add(folder){
      await click('add')
      await p.fill('#folder',folder)
      await p.fill('#pname',path.basename(folder))
      await click('saveProject')
      await modalClosed()
      await p.waitForFunction(name=>document.querySelector('#target')?.selectedOptions[0]?.text===name,path.basename(folder))
      return p.inputValue('#target')
    }
    async function finish(previous=''){
      // "again" appears only after completion. Check the run id as well
      // because a very short task may finish before the next paint.
      await p.waitForFunction(id=>{
        const run=document.querySelector('[data-do="again"]')?.dataset.id
        return run&&run!==id&&!document.querySelector('.report .running')
      },previous)
      return control('again').getAttribute('data-id')
    }
    async function mayHandoff(op){
      const button=control(op)
      if(!await button.isVisible()||!await button.isEnabled())return false
      await button.click()
      const offered=await control('confirm').isVisible()
      if(offered){await click('close');await modalClosed()}
      return offered
    }
    await p.waitForSelector('.welcome')
    const beta=await add(b),alpha=await add(a)
    await click('mode','manual')
    await p.fill('#request','')
    await click('start')
    await p.waitForSelector('#toast:not([hidden])')
    check('验证提示说明缺少内容',await p.innerText('#toast'),'请描述问题')
    for(const collapsed of [false,true,false]){
      if(collapsed===await p.isVisible('aside'))await p.keyboard.press('Control+b')
      const free=await p.locator('#toast').evaluate(el=>{
        const r=el.getBoundingClientRect(),s=document.querySelector('main').getBoundingClientRect()
        return r.width>0&&r.height>0&&r.bottom<=innerHeight+1&&r.left>=0&&
          (r.right<=s.left+1||r.top>=s.bottom-1)&&getComputedStyle(el).pointerEvents==='none'
      })
      check('提示不覆盖工作区，侧栏'+(collapsed?'收起':'展开'),free,true)
    }
    await p.fill('#request','先复查表单的显示状态')
    check('改写草稿撤销过时提示',await p.isVisible('#toast'),false)
    check('过时提示不会被无障碍设备重复朗读',await p.textContent('#toast'),'')
    await p.fill('#request','')
    await click('mode','suite')
    await p.fill('#request','页面卡住，点一下会发两次')
    await p.click('#match [data-id=audit]')
    check('切换只读排查保留描述',await p.inputValue('#request'),'页面卡住，点一下会发两次')
    check('切换后项目提示同步',await p.innerText('#match'),'未识别到项目名，将使用下方选中的项目。')
    check('快捷切换没有提交',await p.isVisible('#modal'),false)
    await p.fill('#request','')
    await click('mode','suite')
    await p.selectOption('#priority','紧急')
    await p.selectOption('#frequency','必现')
    await p.selectOption('#target',beta)
    check('切换项目重置优先级',await p.inputValue('#priority'),'一般')
    check('切换项目重置复现情况',await p.inputValue('#frequency'),'待确认')

    await p.selectOption('#target',alpha)
    await nav('issue')
    await p.selectOption('#filterProject',beta)
    await click('mode','manual')
    check('从筛选后的清单登记问题时沿用项目',await p.inputValue('#target'),beta)
    await click('mode','suite')
    await p.selectOption('#target',alpha)
    await p.selectOption('#frequency','待确认')
    await p.selectOption('#priority','一般')
    await p.waitForSelector('[data-key="sg-input"]')
    for(const key of ['sg-long','sg-history','sg-folder']){
      const box=p.locator('[data-key="'+key+'"]')
      if(await box.isVisible()&&await box.isChecked())await box.click()
    }
    await p.locator('[data-key="sg-input"]').check()
    await p.selectOption('#rounds','3')
    await p.locator('#vary').check()
    await click('start')
    const initial=await finish()
    assert.equal(await p.locator('.report .pill.pass').count(),2)
    assert.equal(await p.locator('.report .pill.fail').count(),1)
    await click('item','2')
    assert.match(await p.innerText('#logtext'),/note\.txt/)
    await click('retry')
    const single=await finish(initial)
    check('单项复测保留第三轮输入',(await p.innerText('#logtext')).includes('note.txt'),true)
    await click('again')
    const again=await finish(single)
    check('从复测记录重新运行仍保留第三轮输入',(await p.innerText('#logtext')).includes('note.txt'),true)
    check('重新运行仍复现原缺陷',await p.locator('.report .pill.fail').count(),1)
    await nav('issue')
    check('复测失败仍只保留一个未关闭问题',await p.locator('#listing [data-do="issue"]').count(),1)
    await click('issue')
    await p.waitForSelector('#modal[open]')
    await click('retryIssue')
    await finish(again)
    check('从工单重放仍使用原输入',(await p.innerText('#logtext')).includes('note.txt'),true)
    check('从工单重放能返回关联问题',await control('issue').isVisible(),true)
    fs.writeFileSync(path.join(a,'desktop','folders.js'),"exports.localIntent=()=>({open:false});exports.inspectionIntent=(_,items)=>({query:items[0].text.split(' ').pop()})")
    await click('issue')
    await p.waitForSelector('#modal[open]')
    await click('retryIssue')
    await p.waitForSelector('.report .pill.pass')
    await click('issue')
    await p.waitForSelector('#modal[open]')
    check('同输入复测通过后保留问题，等待确认',await p.inputValue('#is'),'待验证')
    await click('close')
    await modalClosed()

    await nav('history')
    await click('run',initial)
    await p.waitForSelector('#logtext')
    // Positive control ensures a missing CLI cannot turn a broken guard green.
    if(await p.locator('#provider option[value=codex]').innerText().then(text=>!text.includes('未检测到')))assert(await mayHandoff('repair'),'原始目录必须可打开修复确认框')
    await nav('manage')
    await click('edit',alpha)
    await p.fill('#folder',moved)
    await click('saveProject')
    await modalClosed()
    await nav('history')
    await click('run',initial)
    await p.waitForSelector('#logtext')
    for(const op of ['agent','repair']){
      check('变更目录后旧运行禁止交接 '+op,await mayHandoff(op),false)
    }
    await nav('issue')
    const ticket=p.locator('#listing [data-do="issue"]').last()
    await ticket.waitFor()
    for(const op of ['iaudit','ifix']){
      await ticket.click()
      await p.waitForSelector('#modal[open]')
      check('变更目录后旧问题禁止交接 '+op,await mayHandoff(op),false)
      if(await p.locator('#modal').isVisible()){await click('close');await modalClosed()}
    }
    assert.deepEqual(failures,[])
    console.log('Desktop regressions OK')
  }finally{
    if(app)await app.close()
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:300})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
