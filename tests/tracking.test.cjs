'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const path=require('node:path'),os=require('node:os'),fs=require('node:fs')
const {setTimeout:wait}=require('node:timers/promises')
const {createApp}=require('../workspace.cjs')
const locate=require('../web/match.js')

test('旧工单没有摘要或只记录入口时，不用新结果覆盖人工核对要求',async t=>{
 const {root,folder,start,run}=setup(t)
 fs.writeFileSync(path.join(folder,'submit.test.cjs'),"require('node:assert/strict').equal(require('./drive.cjs'),1)")
 fs.writeFileSync(path.join(folder,'drive.cjs'),"module.exports=require('./submit.cjs')")
 await run()
 const file=path.join(root,'workspace.json'),db=JSON.parse(fs.readFileSync(file))
 fs.writeFileSync(path.join(folder,'submit.cjs'),'module.exports=1')
 for(const proof of [undefined,'a'.repeat(64)]){
   db.issues[0].proof=proof
   fs.writeFileSync(file,JSON.stringify(db))
   const reopened=createApp(root),id=reopened.action('start',start)
   while(reopened.isBusy())await wait(25)
   assert.equal(reopened.action('run',id).items[0].status,'pass')
   const issue=reopened.action('state').issues[0]
   assert.equal(issue.state,'待处理')
   assert.match(issue.reviewReason,/核对/)
   assert.equal(issue.proof,proof)
 }
})

function setup(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-tracking-'))
  const folder=path.join(root,'app'),other=path.join(root,'unrelated')
  for(const p of [folder,other]){
    fs.mkdirSync(p)
    fs.writeFileSync(path.join(p,'submit.test.cjs'),"require('node:test')('submit',()=>require('node:assert/strict').equal(require('./submit.cjs'), 1))")
    fs.writeFileSync(path.join(p,'submit.cjs'),'module.exports=2')
  }
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}))
  const {action}=createApp(root)
  const {id}=action('project',{folder})
  const start={project:id,folder,url:'',keys:['test:submit.test.cjs']}
  async function run(input={}){
    const r=action('start',{...start,...input})
    for(let i=0;i<200;i++){
      if(!action('ping').id)return action('run',r)
      await wait(50)
    }
    throw Error('Probe did not finish')
  }
  return {root,folder,other,action,id,start,run}
}
test('独立提及的短名与长名都应列为候选',()=>{
  const short={name:'Probe'},long={name:'Probe Pro'}
  assert.deepEqual(locate('检查 Probe Pro',[short,long]),[long])
  assert.deepEqual(locate('Probe 和 Probe Pro 都失败',[short,long]),[short,long])
  assert.deepEqual(locate('Probes 出错',[short,long]),[])
})
test('扫描源码上级目录可以发现 Probe 自身，重复目录不会重复入选',t=>{
  const {root,folder}=setup(t)
  fs.writeFileSync(path.join(folder,'package.json'),'{"name":"probe-desktop"}')
  const entry=path.join(folder,'catalog.cjs')
  fs.copyFileSync(require.resolve('../catalog.cjs'),entry)
  const {discover}=require(entry)
  assert.equal(discover([root,root]).filter(p=>p.folder===folder).length,1)
})
test('同一场景再次失败保留人工标注，通过后待验证，关闭后复发另开问题',async t=>{
  const {folder,action,run}=setup(t)
  const first=await run()
  const [issue]=action('state').issues
  action('tag',{id:issue.id,frequency:'偶发',priority:'紧急',state:'待处理'})
  const next=await run({rounds:2})
  let list=action('state').issues
  assert.equal(list.length,1,'重复创建了问题')
  const current=action('detail',issue)
  assert.equal(current.run,first.id)
  assert.equal(current.latestRun,next.id)
  assert.equal(current.priority,'紧急')
  assert.equal(current.frequency,'偶发')
  assert.equal(current.count,2)
  const f=path.join(folder,'submit.test.cjs')
  const original=fs.readFileSync(f)
  fs.writeFileSync(f,"require('node:test')('submit',()=>{})")
  const notFixed=await run()
  assert.match(notFixed.reviewReason,/已变化/)
  const unchanged=action('detail',issue)
  assert.equal(unchanged.state,'待处理')
  assert.equal(unchanged.failed,2)
  assert.match(unchanged.reviewReason,/已变化/)
  fs.writeFileSync(f,original)
  fs.writeFileSync(path.join(folder,'submit.cjs'),'module.exports=1')
  const pass=await run()
  const after=action('detail',issue)
  assert.equal(after.state,'待验证')
  assert(!after.reviewReason)
  assert.equal(after.latestRun,pass.id)
  assert.equal(after.failed,0)
  assert.equal(after.count,1)
  action('tag',{id:issue.id,frequency:'偶发',priority:'紧急',state:'已关闭'})
  fs.writeFileSync(f,"require('node:test')('submit',()=>{throw Error('again')})")
  await run()
  list=action('state').issues
  assert.equal(list.length,2)
  assert.equal(list[1].state,'已关闭')
})
test('项目改绑目录后，旧问题和旧运行不能直接在新目录复测',async t=>{
  const {action,run,other,id,start}=setup(t)
  const old=await run()
  const [issue]=action('state').issues
  action('project',{id,folder:other})
  for(const link of [{issue:issue.id},{sourceRun:old.id}]){
    await assert.rejects(run({...link,folder:other}),/地址|目录/)
  }
})
