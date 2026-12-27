'use strict'
const fs=require('node:fs'),path=require('node:path')
const {randomUUID}=require('node:crypto')
// Provider IDs are stable router targets. Credentials are bound to a full endpoint.
const catalog={
  'gpt-api':{label:'GPT API',env:'OPENAI_API_KEY',override:'PROBE_GPT_MODEL',model:'gpt-6.3-astra',
    url:'https://api.openai.com/v1/chat/completions',efforts:['auto','none','low','medium','high','xhigh']},
  'gemini-api':{label:'Gemini API',env:'GEMINI_API_KEY',override:'PROBE_GEMINI_MODEL',model:'gemini-4-neon',
    url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',efforts:['auto','low','medium','high','xhigh']},
  'deepseek-api':{label:'DeepSeek API',env:'DEEPSEEK_API_KEY',override:'PROBE_DEEPSEEK_MODEL',model:'deepseek-flash',
    url:'https://api.deepseek.com/chat/completions',efforts:['auto','none','low','high','max']}
}
const ids=Object.freeze(Object.keys(catalog))
function spec(id){
  if(!ids.includes(id))throw Error('未知 API 服务')
  return catalog[id]
}
function endpoint(input){
  if(typeof input!=='string'||input.length>1500||!/^https?:\/\/[^/]/i.test(input.trim())||/[?#\\\s]/.test(input.trim()))
    throw Error('请填写不含密钥、查询参数或片段的接口地址')
  let u
  try{u=new URL(input.trim())}catch{throw Error('请检查接口地址格式')}
  if(u.username||u.password||u.host.includes('@'))throw Error('请勿在地址中填写账号或密钥')
  if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','[::1]','localhost'].includes(u.hostname)))
    throw Error('请使用 HTTPS，只有本机回环地址可以使用 HTTP')
  const clean=u.pathname.replace(/\/+$/,'')
  if(!clean)u.pathname=u.origin==='https://api.deepseek.com'?'/chat/completions':'/v1/chat/completions'
  else if(/\/(?:v\d+(?:beta)?|openai)$/i.test(clean))u.pathname=clean+'/chat/completions'
  return u.href
}
function keyOK(value){return typeof value==='string'&&/^[!-~]{8,2048}$/.test(value)}
function modelOK(value){
  return typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,159}$/.test(value)&&!/(?:\/\/|^sk-|^AQ\.|^AIza|^Bearer)/i.test(value)
}
function createSettings(){
  const saved=new Map(),session=new Map(),failed=new Set()
  let dir,storage
  const file=id=>path.join(dir,'connection-'+id+'.bin')
  function validate(id,value){
    const p=spec(id)
    if(!value||value.id!==id||!p.efforts.includes(value.effort))throw Error('请检查推理强度')
    if(!modelOK(value.model))throw Error('请核对模型名称，不能使用网址或密钥')
    if(value.url!==endpoint(value.url))throw Error('请检查请求地址')
    if(value.key!==''&&!keyOK(value.key))throw Error('请输入有效的 API 密钥')
    if(!value.key&&value.url!==p.url)throw Error('自定义地址需要单独输入密钥，不能沿用环境变量')
    const keys=[value.key,...ids.flatMap(k=>[process.env[spec(k).env]?.trim(),saved.get(k)?.key,session.get(k)?.key])]
    if(keys.some(key=>keyOK(key)&&(value.model.includes(key)||value.url.includes(key))))throw Error('请勿在模型名或地址中放入密钥')
    return value
  }
  function init(root,cipher){
    dir=root;storage=cipher
    session.clear();saved.clear();failed.clear()
    for(const id of ids){
      try{
        const data=fs.readFileSync(file(id))
        const obj=JSON.parse(storage.decryptString(data))
        saved.set(id,validate(id,obj))
      }catch(e){if(e.code!=='ENOENT')failed.add(id)}
    }
  }
  function current(id,temporary=true){
    const p=spec(id),stored=(temporary&&session.get(id))||saved.get(id)
    if(!stored&&failed.has(id))return {id,url:p.url,model:p.model,effort:'auto',key:'',invalid:true}
    const value=stored||{id,url:p.url,model:process.env[p.override]?.trim()||p.model,effort:'auto',key:''}
    const key=value.key||(value.url===p.url?process.env[p.env]?.trim():'')||''
    const model=modelOK(value.model)&&(!key||!value.model.includes(key))?value.model:''
    return {...value,key,model}
  }
  function describe(id,temporary=true){
    const p=spec(id),c=current(id,temporary)
    const temp=temporary&&session.has(id)
    return {id,label:p.label,env:p.env,temporary:temp,model:c.model,url:c.url,effort:c.effort,
      ready:!!c.model&&keyOK(c.key),custom:c.url!==p.url,defaultUrl:p.url,defaultModel:p.model,
      efforts:p.efforts,invalid:!!c.invalid,saved:saved.has(id)||failed.has(id),
      keySource:temp?'session':saved.get(id)?.key?'local':c.key?'env':'missing'}
  }
  function draft(data){
    const id=data?.id,p=spec(id)
    const prev=saved.get(id)
    const url=endpoint(data.url)
    const key=typeof data.key==='string'?data.key.trim():''
    if(!key&&prev&&prev.url!==url&&url!==p.url)throw Error('地址已变化，请为新地址重新填写密钥')
    const keep=!data.clearKey&&prev?.url===url?prev.key:''
    return validate(id,{id,url,model:typeof data.model==='string'?data.model.trim():'',effort:data.effort,key:key||keep})
  }
  function save(data){
    const id=data?.id
    spec(id)
    if(!dir)throw Error('本机配置目录不可用')
    if(data.reset===true){
      try{fs.unlinkSync(file(id))}catch(e){if(e.code!=='ENOENT')throw Error('无法清除本机接口配置')}
      saved.delete(id)
    }else{
      const value=draft(data)
      const tmp=file(id)+'.'+randomUUID()+'.tmp'
      try{
        if(!storage?.isEncryptionAvailable()||process.platform==='linux'&&storage.getSelectedStorageBackend?.()==='basic_text')throw Error()
        const bytes=storage.encryptString(JSON.stringify(value))
        fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600})
        fs.renameSync(tmp,file(id))
      }catch{
        try{fs.unlinkSync(tmp)}catch{}
        throw Error('无法加密保存，请检查系统账户和配置目录。原设置未更改')
      }
      saved.set(id,value)
    }
    failed.delete(id);session.delete(id)
    return describe(id)
  }
  function configure(id,key,model){
    spec(id)
    if(key===null){session.delete(id);return}
    if(typeof key!=='string'||!keyOK(key.trim()))throw Error('请输入有效的 API 密钥')
    const {url,effort,invalid}=current(id)
    if(invalid)throw Error('本机配置读取失败，请先在接口设置中恢复或重设')
    session.set(id,validate(id,{id,url,effort,key:key.trim(),model:typeof model==='string'?model.trim():''}))
  }
  function preview(data){
    const value=draft(data)
    return {...value,key:value.key||process.env[spec(value.id).env]?.trim()||''}
  }
  return {init,configure,describe,current,save,preview}
}
module.exports={ids,spec,createSettings}
