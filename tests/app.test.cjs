const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http')
const {setTimeout:wait}=require('node:timers/promises')
const {createApp}=require('../workspace.cjs')
const {project,describe,discover}=require('../catalog.cjs')
const {plan,execute,clean,prompt}=require('../engine.cjs')
const locate=require('../web/match.js')
function temp(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'probe-test-'))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  return folder
}
async function finish(action,id){
  for(let i=0;i<450;i++){
    if(!action('ping').id)return action('run',{id})
    await wait(60)
  }
  throw Error('timeout')
}
test('按名、别名、目录定位，遇到歧义保留选择',()=>{
  const a={name:'拾光 Daylog',aliases:['拾光','管理器'],folder:'E:\\demo\\manager'}
  const b={name:'Manager Pro',aliases:['管理器']}
  const f=q=>locate(q,[a,b])
  assert.deepEqual(f('帮我查拾光是否误触'),[a])
  assert.deepEqual(f('检查 manager pro'),[b])
  assert.deepEqual(f('管理器'),[a,b])
  assert.deepEqual(f('未知'),[])
  assert.deepEqual(f('拾光和Manager Pro'),[a,b])
})
test('发现新项目并从真实退出状态推断复现情况，保存人工修订',async t=>{
  const root=temp(t),folder=path.join(root,'demo')
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder,'package.json'),'{"name":"probe-demo"}')
  fs.writeFileSync(path.join(folder,'bad.test.cjs'),'throw Error("always fails")')
  fs.writeFileSync(path.join(folder,'sometimes.test.cjs'),"const fs=require('fs');if(!fs.existsSync('seen')){fs.writeFileSync('seen','1');throw Error('once')}")
  fs.writeFileSync(path.join(folder,'missing.test.cjs'),"require('probe-nonexistent-fixture')")
  assert.equal(discover([root])[0].name,'probe-demo')
  const {action}=createApp(root)
  const {id}=action('project',{folder,aliases:'小项目'})
  const p=action('state').projects.find(p=>p.id===id)
  const data={project:id,folder,url:'',keys:p.cases.map(c=>c.key),rounds:3,priority:'紧急'}
  const run=action('start',data)
  assert.throws(()=>action('start',data))
  const done=await finish(action,run.id)
  assert.equal(done.items.length,12)
  assert.equal(done.items.filter(c=>c.status==='blocked').length,3)
  const issues=action('state').issues
  assert.deepEqual(issues.map(i=>i.frequency).sort(),['必现','偶发'].sort())
  assert.equal(issues.find(i=>i.frequency==='偶发').failed,1)
  assert(issues.every(i=>i.priority==='紧急'))
  action('tag',{id:issues[0].id,frequency:'待确认',priority:'一般',state:'已关闭'})
  assert.equal(createApp(root).action('state').issues[0].state,'已关闭')
  assert.throws(()=>action('start',{...data,keys:['fake']}))
})
test('受控 HTTP 服务成功、失败和重定向',async t=>{
  const srv=http.createServer((req,res)=>{res.writeHead(Number(req.url.slice(1)));res.end()})
  for(const s of [srv]){await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close())}
  for(const [code,want] of [[204,'pass'],[500,'fail'],[302,'blocked']]){
    const p=describe(project({url:'http://127.0.0.1:'+srv.address().port+'/'+code}))
    const run=plan(p,{keys:['http']})
    await execute(run,new AbortController().signal,()=>{})
    assert.equal(run.items[0].status,want)
  }
  assert.throws(()=>project({url:'file:///abc'}))
  assert.throws(()=>project({url:'https://example.com/?token=test'}))
})
test('修复必须确认且不能多轮写入，排查按轮次变换角度',()=>{
  const p={local:true,id:'p',cases:[]}
  const data={mode:'repair',request:'重复操作'}
  assert.throws(()=>plan(p,data))
  assert.throws(()=>plan(p,{...data,confirm:p.id,rounds:3}))
  assert.equal(plan(p,{...data,confirm:p.id}).items.length,1)
  const r=plan(p,{...data,mode:'audit',rounds:3,vary:true})
  assert.notEqual(prompt(r,r.items[0]),prompt(r,r.items[1]))
  assert(!clean('api_key=demo123').includes('demo123'))
})
test('停止流水线保留已完成结果',async()=>{
  const signal=new AbortController()
  const run=plan({cases:[{key:'a'}]},{keys:['a'],rounds:3})
  await execute(run,signal.signal,()=>{},async (r,c)=>{if(c.round===2)signal.abort();return 'pass'})
  assert.deepEqual(run.items.map(c=>c.status),['pass','stopped','stopped'])
})
test('模拟 Codex 进程核对读写模式、标准输入、结构化结果与复测',async t=>{
  const {perform,executable}=require('../engine.cjs')
  if(!executable('codex'))return t.skip('本机没有 Codex')
  const folder=temp(t)
  fs.writeFileSync(path.join(folder,'app.js'),'let x=1')
  const p=describe(project({folder}))
  for(const mode of ['repair','audit']){
    const r=plan(p,{mode,confirm:p.id,request:'测试中文 & 重试',keys:['check']})
    const mock=async(bin,args,opts)=>{
      assert.equal(opts.cwd,folder)
      assert(opts.input.includes('测试中文 & 重试'))
      assert(!args.join(' ').includes('测试中文'))
      assert.equal(args[args.indexOf('--sandbox')+1],mode==='repair'?'workspace-write':'read-only')
      fs.writeFileSync(args[args.indexOf('-o')+1],JSON.stringify({result:mode==='repair'?'changed':'issue',summary:'模拟回复',evidence:'步骤',verification:'结果'}))
      return {code:0}
    }
    await execute(r,new AbortController().signal,()=>{},(run,c,signal)=>perform(run,c,signal,mock))
    assert.deepEqual(r.items.map(i=>i.status),mode==='repair'?['changed','pass']:['fail'])
  }
})
