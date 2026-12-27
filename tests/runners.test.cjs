'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createApp}=require('../workspace.cjs')
const routing=require('../web/runner-routing.js')
const ids=require('../providers.cjs').ids
const pool=ids.map(id=>({id,ready:true}))
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'probe-runner-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const {action}=createApp(dir)
  const folder=path.join(dir,'sample')
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder,'sample.test.cjs'),"require('node:test')('sample',()=>{})")
  action('project',{folder,name:'sample'})
  const p=action('state').projects[0]
  return {dir,action,args:{project:p.id,folder:p.folder,url:p.url,request:'检查错误',keys:p.cases.map(x=>x.key)}}
}
test('移除默认执行器时不自动更换，重启、旧任务、提案和隐式 Codex 都受限',t=>{
  const {dir,action,args}=setup(t)
  action('runnerPolicy',{id:'codex',from:'enabled',to:'removed'})
  const next=createApp(dir).action
  assert.equal(next('state').defaultProvider,'')
  assert.equal(next('state').codex,false)
  assert(!next('rescanRunners').providers.some(x=>x.id==='codex'))
  assert.throws(()=>next('start',{...args,mode:'audit'}),/停用或移除/)
  for(const id of ids){
    if(id!=='codex')next('runnerPolicy',{id,from:'enabled',to:'paused'})
    assert.throws(()=>next('preferences',{defaultProvider:id,maxRounds:12}),/停用或移除/)
    for(const mode of ['audit','cycle','repair'])assert.throws(()=>next('start',{...args,mode,provider:id,sourceRun:'old',authorizeRepair:true}),/停用或移除/)
    assert.throws(()=>next('suggestFlow',{...args,provider:id}),/停用或移除/)
  }
  assert.equal(next('state').providers.length,0)
  assert.equal(next('state').runs.length,0)
  assert.equal(next('state').maxRounds,256)
})
test('执行器变更拒绝旧请求、未知执行器和保存失败',t=>{
  const {dir,action}=setup(t)
  for(const id of ['__proto__','constructor','custom',null])assert.throws(()=>action('runnerPolicy',{id,from:'enabled',to:'removed'}))
  assert.throws(()=>action('runnerPolicy',{id:'codex',from:'enabled',to:'other'}))
  assert.throws(()=>action('runnerPolicy',{id:'codex',from:'paused',to:'removed'}))
  fs.mkdirSync(path.join(dir,'workspace.json.tmp'))
  assert.throws(()=>action('runnerPolicy',{id:'codex',from:'enabled',to:'paused'}))
  assert.equal(action('state').defaultProvider,'codex')
  assert.equal(action('state').providers.length,7)
})
test('重新接入后立即生效且重启保留，不恢复早先的默认选择',t=>{
  const {action,dir}=setup(t)
  for(const id of ids){
    action('runnerPolicy',{id,from:'enabled',to:'paused'})
    action('runnerPolicy',{id,from:'paused',to:'enabled'})
    assert(action('state').providers.some(p=>p.id===id))
    action('runnerPolicy',{id,from:'enabled',to:'removed'})
    action('runnerPolicy',{id,from:'removed',to:'enabled'})
  }
  const state=createApp(dir).action('state')
  assert.equal(state.defaultProvider,'')
  assert.deepEqual(state.providers.map(p=>p.id),ids)
})
test('运行过程中禁止切换通道状态',async t=>{
  const {action,args}=setup(t)
  action('start',{...args,mode:'suite'})
  assert.throws(()=>action('runnerPolicy',{id:'cursor',from:'enabled',to:'removed'}),/正在运行/)
  for(let n=0;n<200&&action('ping').id;n++)await new Promise(resolve=>setTimeout(resolve,50))
  assert.equal(action('ping').id,undefined)
  assert.equal(action('state').providers.length,7)
})
test('单文件不能静默扩为全项目，明确指定的执行器不可用时不改派',()=>{
  const remaining=pool.slice(1)
  assert.equal(routing.select('audit','请用 Gemini 检查',remaining).runner.id,'gemini-api')
  assert.equal(routing.select('audit','用 Gemini CLI 检查',remaining).runner.id,'gemini')
  assert.equal(routing.select('cycle','修复项目',remaining).runner.id,'cursor')
  assert.equal(routing.select('audit','检查 app.ts',remaining).runner.id,'cursor')
  assert.equal(routing.select('audit','检查 app.ts',[pool[0]]).runner,undefined)
  assert.equal(routing.select('audit','请用 Codex 查 app.ts',remaining).runner,undefined)
  assert.equal(routing.select('workflow','重排步骤',pool.filter(x=>x.id!=='gemini')).runner.id,'deepseek-api')
  assert.equal(routing.select('audit','检查 app.ts',pool.map(x=>({...x,status:'removed'}))).runner,undefined)
  assert.equal(routing.select('suite','请用 Cursor 跑本地任务',pool).runner,undefined)
})
