'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const {createEvidence}=require('../test-evidence.cjs')
const {execute,prompt}=require('../engine.cjs')

test('普通巡检中驱动自改不能作为通过凭证',async t=>{
 const {run,write}=fixture(t)
 run.mode='suite'
 run.items[0].status='queued'
 write('tests/original.test.cjs',"require('node:test')('exercise',()=>require('../drive.cjs')())")
 write('drive.cjs',"module.exports=()=>require('node:fs').appendFileSync(__filename,'\\n// changed')")
 await execute(run,new AbortController().signal,()=>{})
 assert.equal(run.items[0].status,'blocked')
 assert.match(run.items[0].output,/驱动/)
 assert.equal(run.items[0].proof,null)
})
test('已有入口识别相对驱动、嵌套夹具和清单指定的动态测试脚本，忽略产品和输出',t=>{
 const {run,write}=fixture(t)
 const main=run.items[0].file
 write(main,"import {exercise} from '../drive.cjs'\n// require('../ignored-driver.js')\nexercise()")
 write('drive.cjs',"require('./fixtures/input.json');require('./src/helper.js');require('./src/feature.js')")
 write('fixtures/input.json','{}')
 write('src/helper.js','code')
 write('scripts/headless.cjs','run')
 write(main+'.evidence.json',JSON.stringify(['scripts/headless.cjs']))
 for(const f of ['drive.cjs','fixtures/input.json','scripts/headless.cjs',main+'.evidence.json']){
  const guard=createEvidence(run)
  assert.equal(run.verification.count,5)
  write('src/feature.js','different')
  write('src/helper.js','different')
  write('observed.json','[]')
  guard('业务修复')
  const file=path.join(run.folder,f),before=fs.readFileSync(file)
  fs.appendFileSync(file,'\n')
  assert.throws(()=>guard('复测前'),/需核对/)
  fs.writeFileSync(file,before)
 }
 for(const input of ['../other','absent','src']){
  write(main+'.evidence.json',JSON.stringify([input]))
  assert.throws(()=>createEvidence(run),/无法核对/)
 }
})

function fixture(t,kind='test',entry='tests/original.test.cjs'){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'probe-evidence-'))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  function write(f,content){fs.mkdirSync(path.dirname(path.join(folder,f)),{recursive:true});fs.writeFileSync(path.join(folder,f),content)}
  const first="require('node:test')('original',()=>require('node:assert/strict').equal(1,1))"
  write('tests/original.test.cjs',first)
  write('src/feature.js','function sum(a,b){return a-b}')
  const run={folder,mode:'cycle',provider:'codex',items:[{key:'run',kind,file:entry,output:''}],request:'修复计算并复测'}
  return {run,folder,write,first}
}
test('verification tracks a test file by content, not the app being repaired',t=>{
 const {run,write}=fixture(t),guard=createEvidence(run)
 write('src/feature.js','function sum(a,b){return a+b}')
 write('tests/separate.test.cjs','// additional case not selected')
 guard('修复后')
 assert.equal(run.verification.count,1)
 assert(!run.verification.blocked)
 assert(!JSON.stringify(run.verification).includes('function sum'))
 assert.match(prompt(run,{key:'repair',variant:1}),/保持原测试/)
})
for(const mode of ['cycle','repair']){
 for(const action of ['append','replace','delete','rename']){
  test(mode+' detects '+action+' and never reuses the new result',t=>{
   const {run,write,folder,first}=fixture(t)
   run.mode=mode
   const verify=createEvidence(run),file=path.join(folder,'tests/original.test.cjs'),time=fs.statSync(file).mtime
   if(action==='append')write('tests/original.test.cjs',first+'\n// extra assertion')
   if(action==='replace'){
    write('tests/original.test.cjs',first.replace('1,1','0,0'))
    fs.utimesSync(file,time,time)
   }
   if(action==='delete')fs.unlinkSync(file)
   if(action==='rename')fs.renameSync(file,path.join(folder,'tests/another.test.cjs'))
   assert.throws(()=>verify('复测前'),/停止自动复测/)
   assert.equal(run.verification.blocked,true)
   write('tests/original.test.cjs',first)
   assert.throws(()=>verify('复测后'),/手动运行/)
  })
 }
}
for(const [kind,file] of [['npm','package.json'],['npm','src/parse.spec.ts'],['python','tests/test_day.py'],['go','pkg/data_test.go'],['cargo','tests/read.rs'],['node','scripts/workflow.cjs']]){
 test('suite guard covers '+file,t=>{
  const {run,write}=fixture(t,kind,file)
  write(file,'one')
  const verify=createEvidence(run)
  write(file,'two')
  assert.throws(()=>verify('回归前'),/已变更/)
  assert.equal(run.verification.changed,1)
 })
}
test('a selected check must exist before a model is contacted',async t=>{
 const {run}=fixture(t,'test','tests/not-found.test.cjs')
 run.items.unshift({key:'audit',kind:'agent',status:'queued'})
 await execute(run,new AbortController().signal,()=>{})
 assert(run.verification.blocked)
 assert.deepEqual(run.items.map(i=>i.status),['blocked','skipped'])
})
test('a test runner that changes its own assertions cannot turn a new exit code into a pass',async t=>{
 const {run,write,folder}=fixture(t)
 // Exercise the real Node test process without invoking a model.
 run.mode='cycle';run.reviewRepair=false
 run.items[0].status='queued'
 write('tests/original.test.cjs', "require('node:test')('x',()=>require('node:fs').appendFileSync(__filename,'\\n// changed'))")
 const check=createEvidence(run)
 check('复测前')
 const result=await require('../engine.cjs').perform(run,run.items[0],new AbortController().signal)
 assert.equal(result,'pass')
 assert.throws(()=>check('复测后'),/回归依据/)
 assert(fs.existsSync(path.join(folder,'tests/original.test.cjs')))
})
test('no project traversal for ordinary inspection, suites or paths outside the selected root',t=>{
 const {run}=fixture(t,'test','../outside.test.cjs')
 assert.equal(createEvidence({...run,mode:'suite'}),undefined)
 assert.equal(createEvidence({...run,mode:'audit'}),undefined)
 assert.throws(()=>createEvidence(run),/无法核对/)
})