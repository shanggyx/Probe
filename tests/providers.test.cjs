'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const path=require('node:path'),os=require('node:os'),fs=require('node:fs')
const {ids,snapshot,replaceExact,clientEnv}=require('../providers.cjs')
const api=require('../api-providers.cjs')
const {plan,execute}=require('../engine.cjs')
const {project,describe}=require('../catalog.cjs')
function sample(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'probe-route-'))
  t.after(()=>fs.rmSync(folder,{force:true,recursive:true}))
  fs.writeFileSync(path.join(folder,'src.js'),'const value=5\r\nmodule.exports=value\r\n')
  fs.writeFileSync(path.join(folder,'math.test.cjs'),"require('node:test')('sum',()=>require('node:assert/strict').equal(require('./src'),5))")
  return describe(project({folder}))
}
test('选中执行器后不静默回落，未授权、无复现用例与无来源不会写入',t=>{
  const p=sample(t),data={mode:'cycle',confirm:p.id,files:['src.js'],request:'验证计算',keys:['test:math.test.cjs']}
  for(const provider of ids){
    const r=plan(p,{...data,provider})
    assert.equal(r.provider,provider)
    assert.deepEqual(r.items.map(c=>c.key),['audit','repair','test:math.test.cjs'])
    assert.throws(()=>plan(p,{...data,provider,confirm:'wrong'}))
    if(provider!=='codex'){
      assert.throws(()=>plan(p,{...data,provider,keys:['check']}))
      assert.throws(()=>plan(p,{...data,provider,files:[]}))
    }
  }
  assert.throws(()=>plan(p,{...data,provider:'invalid'}))
})
test('只有唯一、不重叠且基线仍一致的改动可落盘，保留 CRLF',t=>{
  const p=sample(t),file=snapshot(p.folder,'src.js'),signal=new AbortController().signal
  const patch=[{before:'value=5',after:'value=8'}]
  assert.throws(()=>replaceExact(file,[{before:'value',after:'num'}],signal))
  assert.throws(()=>replaceExact(file,[...patch,...patch],signal))
  assert.throws(()=>replaceExact(file,patch,AbortSignal.abort()))
  assert.equal(fs.readFileSync(file.dest,'utf8'),file.text)
  replaceExact(file,patch,signal)
  assert.equal(fs.readFileSync(file.dest,'utf8'),file.text.replace('=5','=8'))
  assert.throws(()=>replaceExact(file,patch,signal),/源码已改变/)
})
test('源码交接拒绝越界、凭据、二进制、硬链接和超限内容',t=>{
  const {folder}=sample(t)
  for(const f of ['../src.js','/src.js','C:\\src.js','.env','index.js:ads'])assert.throws(()=>snapshot(folder,f))
  fs.linkSync(path.join(folder,'src.js'),path.join(folder,'link.js'))
  assert.throws(()=>snapshot(folder,'link.js'))
  for(const x of ['\0','x'.repeat(65537),'password="this-is-a-sample"']){
    fs.writeFileSync(path.join(folder,'bad.js'),x)
    assert.throws(()=>snapshot(folder,'bad.js'))
  }
})
test('API 会话配置只返回公开信息，清除后恢复原配置，子进程隔离模型密钥',t=>{
  for(const id of api.ids){
    const current=api.describe(id),key='local-only-no-network'
    t.after(()=>api.configure(id,null))
    api.configure(id,key,id.split('-')[0]+'-local')
    assert.equal(api.describe(id).temporary,true)
    assert(!JSON.stringify(api.describe(id)).includes(key))
    api.configure(id,null)
    assert.deepEqual(api.describe(id),current)
    assert(!Object.keys(clientEnv('tests')).includes(current.env))
  }
})
test('修复前再次执行真实测试，复现不了就不调用模型、不落盘、不伪报通过',async t=>{
  const p=sample(t),original=snapshot(p.folder,'src.js')
  api.configure('gpt-api','local-only-no-network','gpt-local')
  t.after(()=>api.configure('gpt-api',null))
  const run=plan(p,{mode:'repair',request:'复核',files:['src.js'],keys:['test:math.test.cjs'],confirm:p.id,provider:'gpt-api'})
  await execute(run,new AbortController().signal,()=>{})
  assert.deepEqual(run.items.map(c=>c.status),['blocked','skipped'])
  assert.match(run.items[0].output,/未复现失败/)
  assert.equal(fs.readFileSync(original.dest,'utf8'),original.text)
})