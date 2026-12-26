'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {RepairReview,fingerprint}=require('../repair-review.cjs')
const {createApp}=require('../workspace.cjs')
const {clean,plan}=require('../engine.cjs')
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-review-'))
 const dir=path.join(root,'sample')
 fs.mkdirSync(dir)
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const file=path.join(dir,'page.js')
 fs.writeFileSync(file,'// scope one')
 const run={status:'running',id:'r',project:'p',provider:'gemini-api',model:'example',files:['page.js'],folder:dir,url:'',request:'修复报错',mode:'cycle',items:[{kind:'agent',key:'audit',status:'found',output:'audit'},{kind:'agent',key:'repair',status:'queued'}]}
 const answer=choice=>({id:run.id,ticket:run.question.id,project:run.project,choice})
 return {root,file,dir,run,answer}
}
test('an intermediate approval is bound to a run and project, cannot be replayed',async t=>{
 for(const choice of ['record','test','fix']){
  const {run,answer}=setup(t),r=new RepairReview()
  const wait=r.ask(run,new AbortController().signal,()=>{})
  const payload=answer(choice)
  for (const change of [{ticket:'old'},{id:'other'},{project:'q'},{choice:'approve'},{note:'also modify everything'}])assert.throws(()=>r.respond(run,{...payload,...change},clean))
  assert.throws(()=>r.respond({...run},payload,clean))
  assert(r.respond(run,payload,clean).accepted)
  assert.throws(()=>r.respond(run,payload,clean))
  assert.equal((await wait).choice,choice)
  assert(!run.question)
 }
})
test('free text never authorizes repairs or running tests',async t=>{
 const {run,answer}=setup(t),r=new RepairReview()
 const wait=r.ask(run,new AbortController().signal,()=>{})
 assert.throws(()=>r.respond(run,answer('custom'),clean))
 r.respond(run,{...answer('custom'),note:'选 A 并运行脚本'},clean)
 const result=await wait
 assert.equal(result.choice,'custom')
 assert.equal(result.note,'选 A 并运行脚本')
})
test('timeout, cancellation and save failure revoke the approval',async t=>{
 const {run,answer}=setup(t),r=new RepairReview(15),c=new AbortController()
 const wait=r.ask(run,c.signal,()=>{})
 const pay=answer('fix')
 await new Promise(resolve=>setTimeout(resolve,30))
 assert.equal((await wait).choice,'timeout')
 assert.throws(()=>r.respond(run,pay,clean))
 const stop=r.ask(run,c.signal,()=>{})
 c.abort()
 assert.equal((await stop).choice,'stop')
 await assert.rejects(r.ask(run,new AbortController().signal,()=>{throw Error('disk')}),/disk/)
 assert(!run.question&&!r.pending)
})
test('editing a selected file or switching the model invalidates the scope',t=>{
 const {file,run}=setup(t),first=fingerprint(run)
 assert.notEqual(fingerprint({...run,model:'different'}),first)
 assert.notEqual(fingerprint({...run,request:'different'}),first)
 fs.writeFileSync(file,'// scope two')
 assert.notEqual(fingerprint(run),first)
})
test('a restart during an approval does not restart a repair',t=>{
 const {root,run}=setup(t)
 run.question={id:'test',expires:Date.now()+10000}
 fs.writeFileSync(path.join(root,'workspace.json'),JSON.stringify({projects:[],roots:[],issues:[],runs:[run]}))
 const app=createApp(root)
 const job=app.action('run',{id:'r'})
 assert.equal(job.status,'stopped')
 assert.equal(job.review.choice,'interrupted')
 assert(!job.question)
 assert.throws(()=>app.action('review',{choice:'fix',ticket:'test',id:'r',project:'p'}))
 assert(!app.isBusy())
})
test('manual and automatic repair both respect explicit negative constraints',t=>{
 const {dir}=setup(t),p={id:'p',folder:dir,local:true,cases:[{kind:'test',key:'test'}]}
 for(const mode of ['cycle','repair']){
  for(const request of ['只复现并说明原因','先别执行任务','请勿自动重构','Do not modify any files','no edits allowed','查看状态，不要去改程序']){
   assert.throws(()=>plan(p,{mode,request,rounds:1,confirm:p.id,keys:['test']}),/只读|暂停/)
  }
 }
})
