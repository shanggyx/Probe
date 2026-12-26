'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {setTimeout:wait}=require('node:timers/promises')
const {createApp}=require('../workspace.cjs')

const fixtures=[
  ['全部跳过', "test.skip('skip',()=>{})", 'blocked'],
  ['全部待实现', "test.todo('todo')", 'blocked'],
  ['整组跳过', "test.describe.skip('suite',()=>test('skip',()=>{}))", 'blocked'],
  ['有通过也有跳过', "test('ok',()=>{});test.skip('skip',()=>{})", 'pass'],
  ['通过的用例名称含空测试提示', "test('reports no tests found',()=>{})", 'pass'],
  ['失败的用例名称含缺依赖提示', "test('reports MODULE_NOT_FOUND',()=>require('node:assert/strict').equal(1,2))", 'fail'],
  ['同一文件既缺依赖又有断言失败', "test('missing',()=>require('./missing.cjs'));test('wrong',()=>require('node:assert/strict').equal(1,2))", 'fail'],
  ['确实缺少依赖', "require('./missing-probe-fixture.cjs')", 'blocked']
]

test('巡检按真实 Node 执行结果判断状态，仅为失败用例登记问题',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-outcomes-'))
  const folder=path.join(root,'demo')
  fs.mkdirSync(folder)
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:3}))
  for(const [name,source] of fixtures){
    fs.writeFileSync(path.join(folder,name+'.test.cjs'),"const test=require('node:test')\n"+source)
  }
  const app=createApp(root)
  const id=app.action('project',{folder}).id
  const keys=fixtures.map(([name])=>'test:'+name+'.test.cjs')
  const run=app.action('start',{project:id,folder,url:'',keys})
  const deadline=Date.now()+30000
  while(app.isBusy()&&Date.now()<deadline)await wait(50)
  if(app.isBusy()){app.stop();assert.fail('巡检未在预期时间内结束')}
  const {items}=app.action('run',run)
  for(const [i,[name,,expected]] of fixtures.entries()){
    await t.test(name,()=>assert.equal(items.find(c=>c.key===keys[i])?.status,expected))
  }
  await t.test('问题清单保留断言失败',()=>{
    const issues=app.action('state').issues
    assert.deepEqual(issues.map(i=>i.key).sort(),keys.filter((_,i)=>fixtures[i][2]==='fail').sort())
    for(const issue of issues)assert.match(app.action('detail',{id:issue.id}).detail,/ERR_ASSERTION/)
  })
})
