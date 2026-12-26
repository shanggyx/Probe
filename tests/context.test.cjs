'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {setTimeout:delay}=require('node:timers/promises')
const {createApp}=require('../workspace.cjs')

// Load the renderer without starting the desktop UI. Stop at the confirmation boundary.
function confirmationText(state,run,ticket){
  const source=fs.readFileSync(path.join(__dirname,'../web/ui.js'),'utf8')
  const ui={state,run,ticket}
  vm.runInNewContext(source.slice(0,source.indexOf('document.addEventListener('))+
    '\ndb=state;current=run;issue=ticket',ui)
  return (fromIssue,fix=false)=>{
    let text
    ui.confirmJob=(_project,data)=>{text=data.request}
    ui.handoff(fromIssue,fix)
    return text
  }
}

test('长日志的自动工单和交接文本保留要求与末尾断言',async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'probe-context-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const folder=path.join(root,'project')
  fs.mkdirSync(path.join(folder,'tests'),{recursive:true})
  fs.writeFileSync(path.join(folder,'package.json'),'{"name":"long-log"}')
  fs.writeFileSync(path.join(folder,'tests','tail.test.cjs'),`
    const assert=require('node:assert/strict')
    require('node:test')('tail',()=>{
      console.log('LOG_HEAD'.padEnd(9500,'x'))
      assert.fail('TAIL_KEY')
    })
  `)
  const app=createApp(path.join(root,'workspace'))
  const project=app.action('project',{folder})
  const p=app.action('state').projects.find(p=>p.id===project.id)
  const check=p.cases.find(c=>c.kind==='test')
  assert.ok(check,'应识别临时项目的 Node 测试')
  const request='排查长日志'.padEnd(2500,'要')
  const id=app.action('start',{project:p.id,folder:p.folder,url:p.url,keys:[check.key],request})
  while(app.isBusy())await delay(10)
  const run=app.action('run',id),[item]=run.items
  assert.equal(item.status,'fail')
  assert.ok(item.output.includes('LOG_HEAD'))
  assert.ok(item.output.includes('AssertionError')&&item.output.includes('TAIL_KEY'))
  assert.ok(item.output.endsWith('退出码 1'))
  const state=app.action('state')
  assert.equal(state.issues.length,1)
  const ticket=app.action('detail',state.issues[0])
  const confirm=confirmationText(state,run,ticket)
  function verify(text,limit){
    assert.ok(text.length<=limit)
    assert.ok(text.includes(request))
    assert.ok(text.includes('TAIL_KEY'),'缺少尾部断言 TAIL_KEY')
    assert.ok(text.includes('AssertionError'))
    assert.ok(text.endsWith('退出码 1'))
    assert.ok(text.includes('LOG_HEAD'))
    assert.ok(text.indexOf('省略')>text.indexOf('LOG_HEAD')&&text.indexOf('省略')<text.indexOf('TAIL_KEY'))
  }
  await t.test('自动工单',()=>verify(ticket.detail,8000))
  await t.test('从运行详情交接',()=>verify(confirm(false),5800))
  await t.test('从工单交接',()=>verify(confirm(true,true),5800))
  await t.test('短要求下日志仍不超过 3400 字符',()=>{
    const short={...run,request:'排查'}
    const text=confirmationText(state,short,ticket)(false)
    const header=[short.request,item.title,item.command].join('\n')+'\n'
    assert.ok(text.startsWith(header))
    assert.ok(text.length-header.length<=3400)
    assert.ok(text.includes('LOG_HEAD')&&text.includes('TAIL_KEY'))
  })
})
