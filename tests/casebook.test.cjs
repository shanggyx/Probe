'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const path=require('node:path'),os=require('node:os'),fs=require('node:fs')
const {setTimeout:wait}=require('node:timers/promises')
const {createApp}=require('../workspace.cjs')
const book=require('../casebook.cjs')
test('中英文主题识别保留独立词、常用词形和口语场景',()=>{
  const cases={
    连接与恢复: ["UPDATE","Update timeout","检查update失败","执行 update 后断网","API 断开","更新失败","network unreachable","检查更新","update","update failed","updates","updated","APIs","networks","updating","updater","任务跑到一半断网了","软件一检查更新就没反应"],
    日期与提醒: ["DATE","clock","日历","date picker","检查date格式","date","日期","reminder","reminders","dates","clocks","我设的提醒昨天响了两遍"],
    输入响应: ["lag","打字卡顿","typing delay","lagging","中文输入法选词时光标跳到最前面","切换项目之后打字特别慢，输入很卡"],
    上下文隔离: ["context","cache miss","会话丢失","contexts","caches","换了账号草稿串了"],
    窗口交互: ["dialog","鼠标消失","hover","dialogs","hovering","右上角的叉点了没反应","弹窗挡住了确定按钮"],
    文件处理: ["file","folder","search","搜索失败","files","folders","searching","searches","searched","拖入两个文件只出现了一个"],
    分页: ["翻页","page 2","offset 0","pages","offsets","limits","项目列表第二页漏了两条记录"],
    重复操作: ["submit","double click","连点两次","submitting","submitted","按两次回车会创建两条任务","表单提交了两遍"],
    基本行为: ["validate","candidate","profile","flag","rapid","research","unexpected","profiles","flagged","candidates","rapidly"]
  }
  for(const [topic,rows] of Object.entries(cases))for(const input of rows){
    assert.equal(book.design(input).topic,topic,input)
  }
})


test('保留原场景、条件和往返顺序，衍生测试不能代替原现象',()=>{
  const text='任务中心，我用主键盘输入没有任何动静，但是用旁边的小数字键盘输入就行，而且再回到主键盘就又可以输入了'
  const plan=book.design(text)
  const [first,bounds,restore]=plan.cases
  assert.match(first.steps,/任务中心.*主键盘 → 小数字键盘 → 主键盘/)
  assert.match(first.expect,/首次.*无需/)
  assert.doesNotMatch(first.steps,/长会话|重绘|找文件夹/)
  assert.match(bounds.steps,/重绘/)
  assert.match(plan.brief,/人工核对/)
  assert.equal(restore.origin,'衍生场景')
  for(const [question,re] of [
    ['在设置页，先切成深色，再打开预览，返回后又变白了',/设置页.*深色.*预览.*返回/],
    ['导出页面，选择压缩包，然后断网，再联网重试',/导出页面.*压缩包.*断网.*联网重试/],
    ['搜索栏，外接键盘失灵，软键盘正常，切回外接键盘恢复',/搜索栏.*外接键盘 → 软键盘 → 外接键盘/]
  ]){
    const result=book.design(question,'明确预期')
    assert.match(result.cases[0].steps,re)
    assert.equal(result.cases[0].expect,'明确预期')
    assert(result.brief.startsWith(question))
  }
  assert(book.design('长'.repeat(3000),'预'.repeat(600)).brief.length<=6000)
  assert.equal(book.design('update failed').topic,'连接与恢复')
})
test('测试驱动和动态夹具绑定到预览与工单，业务修复不改变依据',async t=>{
  const {folder,action,args,add,run,write}=setup(t)
  const set=(f,text)=>fs.writeFileSync(path.join(folder,f),text)
  const driver="exports.total=(...args)=>require('./累加函数.cjs').total(...args)"
  set('drive.cjs',driver)
  set('sample.json','{}')
  const spec={...args,file:'drive.cjs',evidenceFiles:['sample.json','sample.json']}
  const draft=action('casePreview',spec)
  assert.deepEqual(draft.evidenceFiles,['drive.cjs','sample.json'])
  set('sample.json','[]')
  assert.throws(()=>action('caseAdd',{...spec,confirm:args.project,hash:draft.hash}),/重新预览/)
  const {key}=add(spec)
  const red=await run(key)
  assert.equal(red.items[0].status,'fail')
  const issue=()=>action('state').issues.find(i=>i.key===key)
  assert.equal(issue().state,'待处理')
  write('exports.total=(a,b)=>a+b')
  for(const name of ['drive.cjs','sample.json']){
    fs.appendFileSync(path.join(folder,name),'\n')
    const result=await run(key)
    assert.equal(result.items[0].status,'pass')
    assert.notEqual(result.items[0].proof,red.items[0].proof)
    assert.match(result.reviewReason,/变化/)
    assert.equal(issue().state,'待处理')
    set(name,name==='drive.cjs'?driver:'[]')
  }
  const green=await run(key)
  assert.equal(green.items[0].proof,red.items[0].proof)
  assert.equal(issue().state,'待验证')
  fs.unlinkSync(path.join(folder,'sample.json'))
  assert.equal((await run(key)).items[0].status,'blocked')
  assert.equal(issue().state,'待处理')
  assert.match(issue().reviewReason,/夹具/)
})
test('显式测试依据拒绝越界、目录、缺失文件与目录联接',t=>{
  const {folder,action,args}=setup(t)
  fs.symlinkSync(folder,path.join(folder,'linked'),process.platform==='win32'?'junction':'dir')
  for(const file of ['../other','sub/../../else','C:\\outside.txt','/outside','linked/累加函数.cjs','missing.txt','bad::stream']){
    assert.throws(()=>action('casePreview',{...args,evidenceFiles:[file]}),/测试依据/)
  }
})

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