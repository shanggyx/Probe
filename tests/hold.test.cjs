'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {decide,blocksStart}=require('../web/route-engine.js')
const {plan}=require('../engine.cjs')
const p={id:'p',name:'测试',local:true,folder:__dirname,cases:[{key:'check',kind:'probe',title:'入口'}]}
for(const s of [
  '把索引检查步骤放在归档检查前，先别执行',
  '配置巡检方案中的停止条件，先不要运行',
  '先不要执行任务，把负载检查放到首位并调整流程',
  'Arrange the smoke test steps in a new order without running them.',
  "Set the sequence and stop on error. Don't run it.",
  'Draft a workflow to verify navigation, no execution yet.'
]){
  test('只编辑草稿 '+s,()=>{
    const advice=decide(s)
    assert.equal(advice.label,'workflow')
    for(const mode of ['suite','cycle','repair']){
      assert.equal(blocksStart(s,mode),true)
      assert.throws(()=>plan(p,{mode,confirm:p.id,request:s,keys:['check']}),/未启动/)
    }
  })
}
test('标签、项目名和额外要求不会覆盖暂停',()=>{
 for(const s of ['【紧急】 测试项目 先别执行','[一般] 账本 暂停本次任务','本轮只做预览，不要执行','保留入口，暂时不要跑测试','do not run any tests'])assert(blocksStart(s),s)
 for(const s of ['识别运行状态并复测','分别跑测试','跑一遍语法检查','再试一次修复启动失败的情况','Run the tests and stop on failure.'])assert(!blocksStart(s),s)
})

test('仅跟踪问题不能同意写入，即使修复字样出现在尾句',()=>{
 const {blocksWrite}=require('../web/route-engine.js')
 for(const s of ['Log the sorting issue in our backlog; no need to fix it.', 'Just record the glitch in the tracker, no patch needed.', 'Track the rendering defect in issues, without applying changes.', '先记下这个异常问题，不需要帮忙修复', '更新异常单的状态，暂不进行代码修改']){
   assert.equal(blocksWrite(s),true,s)
   assert.equal(decide(s).label,'manual',s)
   for(const mode of ['cycle','repair'])assert.throws(()=>plan(p,{mode,request:s,keys:['check'],confirm:p.id}))
 }
 for(const s of ['Please repair the error and run the unit tests','Find the defect, fix it, and rerun the tests.','请重写失败的转换逻辑并验证']){
   assert.equal(blocksWrite(s),false,s)
 }
})
test('排除只做登记的请求时，仍检查后文的禁止修改和暂停',()=>{
 const {blocksWrite}=require('../web/route-engine.js')
 for(const s of ['不要只登记工单，改好程序再验证','请勿仅记录问题，修复构建失败并复测','别只是跟踪故障单，修复错误并跑测试', "Don't just file a ticket, fix the bug and rerun the tests.", 'Do not only record this issue, please patch and verify.']){
   assert.equal(blocksWrite(s),false,s)
   assert.notEqual(decide(s).label,'manual',s)
 }
 for(const s of ['不要只登记工单，但先不要修改代码','仅仅记录故障单','别只是标记工单，暂停本次执行','Only file a ticket.',"Don't just log this issue, inspect the files without making changes."]){
   assert.equal(blocksWrite(s),true,s)
 }
})
