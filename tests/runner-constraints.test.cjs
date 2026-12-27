'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const routing=require('../web/runner-routing.js')
const pool=require('../providers.cjs').ids.map(id=>({id,ready:true}))
test('排除优先于默认执行器，不忽略后面的明确改派',()=>{
  for(const [text,expected,excluded] of [
    ['这个项目不要使用 Codex，只读检查','cursor',['codex']],
    ['不用Codex，改用Cursor','cursor',['codex']],
    ['不要使用 Codex 和 Cursor，请用 Gemini API','gemini-api',['codex','cursor']],
    ['不允许使用 Gemini API，改用 Gemini CLI','gemini',['gemini-api']],
    ['do not use codex or cursor, use GPT API','gpt-api',['codex','cursor']],
    ['without Codex, use Antigravity','agy',['codex']],
    ['不要交给 DeepSeek，指定 Gemini','gemini-api',['deepseek-api']]
  ]){
    const r=routing.select('audit',text,pool)
    assert.equal(r.runner?.id,expected,text)
    assert.deepEqual(r.excluded,excluded)
    assert.doesNotThrow(()=>routing.checkChoice(text,expected))
    for(const id of excluded)assert.throws(()=>routing.checkChoice(text,id),/排除/)
  }
  assert.equal(routing.select('cycle','请用 Codex 但不要使用 Codex',pool).runner,undefined)
  assert.equal(routing.select('audit','不要用 Codex，改用 Cursor',pool.filter(x=>x.id!=='cursor')).runner,undefined)
  assert.equal(routing.select('audit','别用 Codex',pool.filter(x=>x.id==='codex')).runner,undefined)
  assert.equal(routing.select('audit','请用 Gemini 读取示例',pool).runner.id,'gemini-api')
})
test('直接请求和工作流都拒绝将任务交给被排除的客户端',async()=>{
  const request='不要使用 Codex，改用 Cursor 排查项目'
  assert.throws(()=>require('../engine.cjs').plan({id:'p',local:true,cases:[]},{mode:'audit',request,provider:'codex'}),/排除/)
  await assert.rejects(require('../workflow.cjs').suggest({},{request,provider:'codex'}),/排除/)
  await assert.rejects(require('../workflow.cjs').suggest({},{request:'请用 Gemini CLI 编排',provider:'gemini-api'}),/指定/)
})