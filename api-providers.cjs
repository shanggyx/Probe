'use strict'
const {ids,spec,createSettings}=require('./api-settings.cjs')
const settings=createSettings()
const {init,describe,configure,save}=settings

function reasoning(id,effort){
  if(effort==='auto')return {}
  if(id!=='deepseek-api')return {reasoning_effort:effort}
  if(effort==='none')return {thinking:{type:'disabled'}}
  return {thinking:{type:'enabled'},reasoning_effort:effort}
}

function readUsage(u={}){
  const counts={
    input_tokens:u.prompt_tokens,
    cached_input_tokens:u.prompt_tokens_details?.cached_tokens??u.prompt_cache_hit_tokens,
    output_tokens:u.completion_tokens
  }
  // Missing usage data is different from a measured zero.
  return Object.fromEntries(Object.entries(counts).filter(([,n])=>Number.isSafeInteger(n)&&n>=0))
}

function httpError(label,status){
  const hint={
    400:'请检查模型名、推理强度和 JSON 支持',401:'请检查密钥',402:'请检查账户余额',
    403:'请检查模型权限',404:'请检查接口路径和模型名称',429:'请检查额度或稍后重试'
  }[status]||'请求未完成'
  return Error(label+' HTTP '+status+'，'+hint)
}

async function request(id,prompt,{signal}={}){
  return send(settings.current(id),prompt,signal)
}
async function testConnection(data,signal){
  const config=settings.preview(data)
  const nonce=String(require('node:crypto').randomInt(10000000,100000000))
  const start=Date.now()
  const result=await send(config,'Copy the exact JSON object below. Preserve all eight digits as a string. Return only this JSON object: '+JSON.stringify({probe:nonce}),signal,true)
  let received
  try{
    const text=result.text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')
    received=JSON.parse(text)?.probe
  }catch{throw Error('接口可达，但返回的内容无法解析为 JSON，请检查兼容格式。')}
  if(received!==nonce)throw Error('接口可达，但模型没有准确返回本次校验词。请重试或核对模型配置。')
  return {ms:Date.now()-start,model:config.model,url:config.url,effort:config.effort,reported:result.model||''}
}
async function send(config,prompt,signal,testing=false){
  const {id,key,model,url,effort,invalid}=config
  const provider=spec(id),{label,env}=provider
  if(invalid)throw Error('本机配置读取失败，请先在接口设置中恢复或重设')
  if(typeof prompt!=='string'||!prompt.trim())throw Error('请填写 API 请求内容')
  if(!model)throw Error('请检查模型配置 '+provider.override)
  if(!/^[!-~]{8,2048}$/.test(key))throw Error(label+' 需要填写接口密钥或设置 '+env)
  if(signal?.aborted)throw Error(label+' 请求已取消')
  const timeout=AbortSignal.timeout(testing?60000:180000)
  const body={
    model,...reasoning(id,effort),
    messages:[{role:'system',content:'仅输出要求的 JSON 对象，不要使用 Markdown 代码块。'},{role:'user',content:prompt}],
    response_format:{type:'json_object'},
    ...(id==='gpt-api'?{max_completion_tokens:testing?2048:16384,store:false}:{max_tokens:testing?2048:16384})
  }
  let response,data
  try{
    response=await fetch(url,{
      method:'POST',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
      body:JSON.stringify(body)
    })
    if(response.ok)data=await response.json()
    else await response.body?.cancel()
  }catch{
    // Never include server response bodies, raw transport errors or abort reasons in reports.
    if(signal?.aborted)throw Error(label+' 请求已取消')
    if(timeout.aborted)throw Error(label+' 请求超时')
    throw Error(label+(response?' 返回内容不完整或格式有误':' 连接失败，请检查网络或重定向'))
  }
  if(!response.ok)throw httpError(label,response.status)
  const choice=data?.choices?.[0],text=choice?.message?.content
  if(choice?.finish_reason==='length')throw Error(label+' 输出被截断，请缩小任务范围')
  if(choice?.finish_reason!=='stop'||choice.message?.refusal||typeof text!=='string'||!text.trim()){
    throw Error(label+' 未返回完整文本')
  }
  if(text.includes(key))throw Error(label+' 响应含有敏感凭据，已阻止保存')
  const reported=typeof data.model==='string'&&/^[\w./:-]{1,160}$/.test(data.model)&&!data.model.includes(key)?data.model:undefined
  return {text,usage:readUsage(data.usage??{}),model:reported}
}

module.exports={ids,describe,request,configure,save,init,testConnection}
