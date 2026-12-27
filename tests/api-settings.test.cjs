'use strict'
const assert=require('node:assert/strict')
const {test}=require('node:test')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createSettings,ids}=require('../api-settings.cjs')

function setup(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-connection-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const s=createSettings()
  s.init(root,undefined)
  return {s,root}
}
const draft={id:'gpt-api',key:'unit-test-only',model:'deployment/llm-1:chat',url:'https://proxy.example/v1',effort:'auto'}
test('自定义地址必须显式提供独立密钥，禁止凭据、远端 HTTP 和片段',t=>{
  const {s}=setup(t)
  assert.throws(()=>s.preview({...draft,key:''}),/密钥/)
  for(const url of ['http://example.org','http://localhost.example.org','https://user:password@example.org','https://example.org/?key=private','https://example.org/#x','file:///config','https://example.org/'+draft.key])
    assert.throws(()=>s.preview({...draft,url}))
  for(const model of ['sk-test-only','https://example.org',draft.key,'','line\nbreak'])
    assert.throws(()=>s.preview({...draft,model}))
  assert.throws(()=>s.preview({...draft,effort:'xxx'}))
  assert.throws(()=>s.preview({...draft,id:'__proto__'}))
})
test('DeepSeek 基础地址与原完整地址使用同一密钥边界和请求路径',t=>{
  const {s}=setup(t)
  for(const url of ['https://api.deepseek.com','https://api.deepseek.com/','https://api.deepseek.com/chat/completions']){
    assert.equal(s.preview({...draft,id:'deepseek-api',url,key:''}).url,'https://api.deepseek.com/chat/completions')
  }
  assert.throws(()=>s.preview({...draft,id:'deepseek-api',url:'https://api.deepseek.com.other.test',key:''}),/密钥/)
})
test('部署别名、完整路径和回环地址均独立于模型和路由',t=>{
  const {s}=setup(t)
  for(const id of ids){
    const before=s.describe(id)
    for(const [url,expected] of [
      ['https://proxy.example/v1/','https://proxy.example/v1/chat/completions'],
      ['https://proxy.example/team/respond','https://proxy.example/team/respond'],
      ['http://[::1]:9090/v1','http://[::1]:9090/v1/chat/completions'],
      ['https://proxy.example/v1beta/openai','https://proxy.example/v1beta/openai/chat/completions']
    ]){
      const info=s.preview({...draft,id,url})
      assert.equal(info.url,expected)
      assert.equal(info.model,draft.model)
    }
    assert.deepEqual(s.describe(id),before)
  }
})
test('加密不可用时拒绝明文写盘，损坏的配置不会自动转向官方服务',t=>{
  const {s,root}=setup(t)
  assert.throws(()=>s.save(draft),/加密/)
  assert.deepEqual(fs.readdirSync(root),[])
  const file=path.join(root,'connection-gpt-api.bin')
  fs.writeFileSync(file,'unreadable')
  s.init(root,undefined)
  assert.equal(s.describe('gpt-api').invalid,true)
  assert.equal(s.describe('gpt-api').ready,false)
  assert.equal(s.current('gpt-api').key,'')
  assert.throws(()=>s.save(draft))
  assert.equal(fs.readFileSync(file,'utf8'),'unreadable')
  assert.equal(s.save({id:'gpt-api',reset:true}).invalid,false)
})
