'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const path=require('node:path'),os=require('node:os'),fs=require('node:fs')
const {setTimeout:wait}=require('node:timers/promises')
const {createApp}=require('../workspace.cjs')
const book=require('../casebook.cjs')
function setup(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-cases-'))
  const folder=fs.realpathSync.native(root),file='累加函数.cjs'
  const write=value=>fs.writeFileSync(path.join(folder,file),value)
  write('exports.total = (a,b) => a - b')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}))
  const {action}=createApp(path.join(root,'.qa'))
  const {id}=action('project',{folder})
  const args={folder,project:id,url:'',file,name:'total',examples:'[{"args":[3,2],"expected":5},{"args":[0,-2],"expected":-2}]'}
  const add=(input=args)=>action('caseAdd',{...input,confirm:id,hash:action('casePreview',input).hash})
  const run=async key=>{
    const task=action('start',{folder,project:id,url:'',keys:[key]})
    for(let i=0;i<500;i++){
      if(!action('ping').id)return action('run',task)
      await wait(40)
    }
    throw Error('test runner timeout')
  }
  return {action,folder,write,args,add,run}
}
test('普通描述得到三条包含预期的手动用例，云端也能预览',t=>{
  const {action}=setup(t)
  const url='https://example.invalid/',{id}=action('project',{url})
  const data={project:id,url,folder:'',request:'点提交后偶尔会生成两条记录',expectation:'只生成一条'}
  const plan=action('casePlan',data)
  assert.equal(plan.cases[0].expect,data.expectation)
  assert.deepEqual(plan.cases.map(x=>x.name),['复现','边界','恢复'])
  assert.match(plan.brief,/双击|连续点击/)
  assert.throws(()=>action('casePreview',data),/本地项目/)
  assert.equal(action('state').runs.length,0)
  for(const text of ['分页不正确','每天提醒','输入延迟','窗口遮挡','会话错位','搜索文件','网络断开','大概有点异常']){
    const plan=book.design(text)
    assert(plan.brief.includes(text)&&plan.cases.every(c=>c.steps&&c.expect))
  }
  assert.throws(()=>book.design('  '))
})
test('生成的测试必须能失败，原脚本通过后再进入待验证，拒绝覆盖',async t=>{
  const {action,folder,write,args,add,run}=setup(t)
  const draft=action('casePreview',args)
  const stored=path.join(folder,draft.filename)
  assert(!fs.existsSync(stored))
  assert.throws(()=>action('caseAdd',{...args,hash:draft.hash}),/确认/)
  assert.throws(()=>action('caseAdd',{...args,confirm:args.project,hash:draft.hash,examples:'[{"args":[],"expected":8}]'}),/确认/)
  write('exports.total = (a,b) => a - b\n')
  assert.throws(()=>action('caseAdd',{...args,hash:draft.hash,confirm:args.project}),/确认/)
  assert(!fs.existsSync(stored))
  const {key}=add()
  assert.equal(fs.readFileSync(stored,'utf8'),draft.source)
  assert.throws(()=>add(),/不会覆盖/)
  assert.equal(action('state').projects[0].cases.filter(c=>c.key===key).length,1)
  const red=await run(key)
  assert.equal(red.items[0].status,'fail')
  assert.equal(action('state').issues[0].state,'待处理')
  write('exports.total = async (a,b) => a + b')
  const green=await run(key)
  assert.equal(green.items[0].status,'pass')
  assert.equal(green.items[0].proof,red.items[0].proof)
  assert.equal(action('state').issues[0].state,'待验证')
  assert.equal(fs.readFileSync(stored,'utf8'),draft.source)
})
test('输入样例是数据，定位限制在选定项目的普通文件',async t=>{
  const {action,folder,args,add,run}=setup(t)
  for(const file of ['../other.js','..\\other.js','bad.cjs:stream','con.js','nested//fn.js','entry.test.cjs','//unc/host/path.js','C:\\work\\file.js','/root.js','foo.cjs?x','foo#1.js']){
    assert.throws(()=>action('casePreview',{...args,file}))
  }
  for(const name of ['a.b','constructor','prototype','__proto__','a()'])assert.throws(()=>action('casePreview',{...args,name}))
  for(const examples of ['{}','[]','[1]','[{"args":[]}]','[{"args":[1],"expected":1e999}]','[{"args":["password=private-demo"],"expected":false}]',JSON.stringify(Array(25).fill({args:[],expected:0}))])assert.throws(()=>action('casePreview',{...args,examples}))
  assert.throws(()=>action('casePreview',{...args,folder:folder+'x'}),/变化/)
  fs.writeFileSync(path.join(folder,'echo.mjs'),'export default async data=>data')
  const value="');throw Error('not data');//\n中文 $ {x} \u2028"
  const {key}=add({...args,file:'echo.mjs',name:'',examples:JSON.stringify([{args:[value],expected:value}])})
  assert.equal((await run(key)).items[0].status,'pass')
})
test('适配项目能发现生成用例，不挤占原有检查',t=>{
  const {folder,add,action}=setup(t)
  fs.mkdirSync(path.join(folder,'desktop'))
  for(const n of ['turns','folders'])fs.writeFileSync(path.join(folder,'desktop',n+'.js'),'')
  const {key}=add()
  const keys=action('state').projects[0].cases.map(c=>c.key)
  assert.deepEqual(keys,[key,'sg-input','sg-long','sg-history','sg-folder'])
})