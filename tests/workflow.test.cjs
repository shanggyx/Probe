'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {validate,prepare,decode}=require('../workflow.cjs')
const {createApp}=require('../workspace.cjs')
const {plan,execute}=require('../engine.cjs')
const locate=require('../web/match.js')
const p={id:'p',folder:'F:/private',cases:[{key:'day-input',title:'意图',kind:'probe'},{key:'day-search',title:'搜索',kind:'probe'}]}
const flow={name:'常用',keys:['day-search','day-input'],rounds:37,vary:true,stopOnFailure:true}
test('描述中的轮数不会误选同名数字目录，显式数字别名可匹配',()=>{
  const project={id:'q',folder:'F:/work/27',name:'Alpha',aliases:[],keywords:['Alpha','27']}
  assert.deepEqual(locate('不存在的目标 27',[project]),[])
  project.aliases.push('27')
  assert.equal(locate('项目 27',[project])[0],project)
})
test('AI 仅提交工具编号，不能注入命令、未知工具或绕过轮数限制',()=>{
  const prompt=prepare(p,flow,'反转')
  assert(!prompt.includes('F:/private')&&!prompt.includes('day-search'))
  const spec={steps:[1,2],rounds:256,vary:false,stopOnFailure:false}
  const proposed=decode(p,flow,JSON.stringify(spec))
  assert.deepEqual(proposed.keys,['day-input','day-search'])
  assert.equal(flow.rounds,37)
  for(const data of [{steps:[]},{steps:[1,1]},{steps:[0]},{steps:[3]},{steps:['1']},{rounds:257},{rounds:-1},{vary:1},{stopOnFailure:'是'},{command:'other'}]){
    assert.throws(()=>decode(p,flow,JSON.stringify({...spec,...data})))
  }
  assert.throws(()=>validate(p,{...flow,keys:['other']}))
  assert.throws(()=>prepare(p,flow,'sk-'+'a'.repeat(32)))
})
test('方案持久化、修改、跨项目隔离、项目改绑后不得复用旧配置',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-flows-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  let app=createApp(root)
  const ref=app.action('project',{url:'https://example.invalid/health'})
  const a=app.action('state').projects[0]
  const data={project:ref.id,folder:a.folder,url:a.url,flow:{...flow,keys:[a.cases[0].key]}}
  const saved=app.action('saveFlow',data)
  assert.equal(app.isBusy(),false)
  assert.throws(()=>app.action('saveFlow',data))
  app=createApp(root)
  assert.equal(app.action('state').workflows[0].rounds,37)
  app.action('saveFlow',{...data,id:saved.id,flow:{...data.flow,rounds:1}})
  assert.equal(app.action('state').workflows.length,1)
  assert.equal(app.action('state').workflows[0].rounds,1)
  app.action('project',{id:ref.id,url:'https://example.invalid/new'})
  assert.throws(()=>app.action('saveFlow',data))
  assert.throws(()=>app.action('saveFlow',{...data,id:saved.id,url:'https://example.invalid/new'}))
})
test('工具严格按方案排序，首次失败后剩余任务显示为未执行',async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'probe-tools-'))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  fs.writeFileSync(path.join(folder,'first.cjs'),"require('node:test')('fixture',()=>{throw Error('fixture')})")
  const opts={folder,cases:[{key:'second',kind:'test',file:'never.cjs'},{key:'first',kind:'test',file:'first.cjs'}]}
  const run=plan(opts,{...flow,keys:['first','second']})
  assert.equal(run.items[0].key,'first')
  await execute(run,new AbortController().signal,()=>{})
  assert.equal(run.items[0].status,'fail')
  assert.equal(run.items.length,74)
  assert(run.items.slice(1).every(i=>i.status==='skipped'))
})