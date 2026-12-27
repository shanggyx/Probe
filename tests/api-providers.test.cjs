'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {ids,describe,request}=require('../api-providers.cjs')

// Exercise configuration and rejection paths only. Never dispatch a paid request.
function isolated(t,env,modelEnv){
  for(const name of [env,modelEnv]){
    const prev=process.env[name]
    t.after(()=>{
      if(prev===undefined)delete process.env[name]
      else process.env[name]=prev
    })
    delete process.env[name]
  }
}
const cases=[
  ['gpt-api','OPENAI_API_KEY','PROBE_GPT_MODEL','gpt-6.3-astra','gpt-test'],
  ['gemini-api','GEMINI_API_KEY','PROBE_GEMINI_MODEL','gemini-4-neon','gemini-test'],
  ['deepseek-api','DEEPSEEK_API_KEY','PROBE_DEEPSEEK_MODEL','deepseek-flash','deepseek-test']
]

test('API 仅允许已登记的服务，拒绝任意目标和对象原型键',async()=>{
  assert.deepEqual(ids,cases.map(row=>row[0]))
  for(const id of ['constructor','__proto__','https://example.com',null,['gpt-api']]){
    assert.throws(()=>describe(id),/未知 API/)
    await assert.rejects(request(id,'JSON'),/未知 API/)
  }
})
for(const [id,env,modelEnv,model,override] of cases){
  test(id+' 未配置密钥时明确阻塞，不回退到其他服务',async t=>{
    isolated(t,env,modelEnv)
    const info=describe(id)
    assert.equal(info.id,id)
    assert.equal(info.env,env)
    assert.equal(info.ready,false)
    assert.equal(info.model,model)
    await assert.rejects(request(id,'JSON'),new RegExp(env))
    process.env[env]='  '
    assert.equal(describe(id).ready,false)
  })
  test(id+' 支持切换模型，配置与取消错误不泄露密钥',async t=>{
    isolated(t,env,modelEnv)
    const marker='local-config-only'
    process.env[env]=marker
    process.env[modelEnv]=override
    const info=describe(id)
    assert.equal(info.model,override)
    assert.equal(info.ready,true)
    assert(!JSON.stringify(info).includes(marker))
    const signal=AbortSignal.abort(new Error(marker))
    await assert.rejects(request(id,'JSON',{signal}),err=>/已取消/.test(err.message)&&!err.message.includes(marker))
    await assert.rejects(request(id,'  ',{signal}),/请求内容/)
    process.env[modelEnv]='https://example.com/'+marker
    const invalid=describe(id)
    assert.equal(invalid.ready,false)
    assert(!JSON.stringify(invalid).includes(marker))
    await assert.rejects(request(id,'JSON',{signal}),new RegExp(modelEnv))
  })
}
