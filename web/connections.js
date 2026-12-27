'use strict'
const Connections=(()=>{
  const verified=new Map()
  const efforts={auto:'跟随服务默认',none:'关闭',low:'低',medium:'中',high:'高',xhigh:'超高',max:'最高'}
  const sources={env:'环境变量',local:'本机加密保存',missing:'未配置',session:'临时覆盖'}
  function baseAddress(url){
    // Shorten only paths that the main process can restore without changing hosts or routes.
    if(url==='https://api.deepseek.com/chat/completions')return 'https://api.deepseek.com'
    return url.replace(/(\/(?:v\d+(?:beta)?|openai))\/chat\/completions$/i,'$1')
  }
  function summary(info){
    if(info.invalid)return '本机配置读取失败，请在接口设置中恢复或重设'
    const check=verified.get(info.id)
    const status=!info.ready?'待配置':check?'本次已验证':'尚未验证'
    const endpoint=info.custom?baseAddress(info.url):new URL(info.url).hostname
    return [info.model||'模型无效',info.effort==='auto'?'默认推理':'推理 · '+efforts[info.effort],endpoint,
      sources[info.keySource]+' · '+status].join(' · ')
  }
  function updateFlow(){
    const info=db.providers.find(x=>x.id===$('flowProvider').value)
    $('flowConnection').textContent=info?.url?summary(info):''
  }
  function form(p,temporary){
    const choices=p.efforts.map(e=>opt(e,efforts[e]+(e==='auto'?'':' · '+e),p.effort)).join('')
    return '<section class="apiFields" data-api="'+p.id+'" hidden>'+
      (temporary?'<p class="apiWarning">任务确认框有临时配置。这里编辑本机设置，保存后会清除临时覆盖。</p>':'')+
      (p.invalid?'<p class="apiWarning">无法读取本机配置。请重新输入或恢复默认。</p>':'')+
      '<label>接口地址 <span>基础地址</span><input name="endpoint" aria-label="接口地址" type="url" spellcheck="false" autocomplete="off" maxlength="1500" value="'+esc(baseAddress(p.url))+'"></label>'+
      '<p class="apiGuide">填写服务地址即可，Probe 会自动补全标准请求路径。也可粘贴完整地址。</p>'+
      '<p class="apiWarning destination" hidden></p>'+
      '<label>API 密钥 <span class="source"></span><input name="secret" aria-label="API 密钥" type="password" autocomplete="new-password" spellcheck="false" maxlength="2048"></label>'+
      '<label class="apiForget" hidden><input type="checkbox" name="clearKey">移除已保存的密钥，改用 '+esc(p.env)+'</label>'+
      '<div class="apiPair"><label>模型名称<input name="model" aria-label="模型名称" autocomplete="off" spellcheck="false" maxlength="160" value="'+esc(p.model)+'"></label>'+
      '<label>推理强度<select name="effort" aria-label="推理强度">'+choices+'</select></label></div>'+
      '<p class="apiGuide">可输入服务商提供的模型 ID。跟随默认时不发送强度参数。</p>'+
      '<div class="apiMessage" role="status" aria-live="polite"></div></section>'
  }
  async function open(manage=false,message=''){
    if($('connections'))return
    dismissNotice()
    const box=document.createElement('dialog')
    box.id='connections'
    box.setAttribute('aria-labelledby','connectionsTitle')
    box.innerHTML='<div class="spread"><h2 id="connectionsTitle">执行器与接口</h2><button class="flat" aria-label="关闭接口设置" id="apiClose">'+icon('close')+'</button></div><p id="apiLoading">正在读取…</p>'
    document.body.append(box)
    box.addEventListener('close',()=>{
      box.querySelectorAll('[name=secret]').forEach(input=>input.value='')
      box.remove()
    },{once:true})
    $('apiClose').onclick=()=>box.close()
    box.showModal()
    let list
    try{
      const state=await api('rescanRunners')
      if(!box.open)return
      db=state
      if(project)project=get(project.id)
      RunnerManager.refreshSelection()
      list=await api('apiSettings')
    }catch(e){if(box.open)$('apiLoading').textContent=e.message;return}
    if(!box.open)return
    $('apiLoading').remove()
    box.insertAdjacentHTML('beforeend',
      '<div id="apiTabs"><button id="runnerTab">执行器管理</button>'+list.map(p=>'<button data-api-id="'+p.id+'">'+esc(p.label)+'</button>').join('')+'</div><div id="runnerPanel" hidden></div>'+
      list.map(p=>form(p,db.providers.find(x=>x.id===p.id)?.temporary)).join('')+
      '<p class="apiGuide apiPrivacy">密钥由系统加密保存在本机。测试只发送随机校验词，可能产生少量费用。保存不会发起调用。</p>'+
      '<div class="actions"><button id="apiDefaults" class="flat">恢复默认</button><button id="apiTest">测试连接</button><button id="apiSave" class="primary">保存此接口</button></div>')
    const tabs=[...box.querySelectorAll('[data-api-id]')]
    const panels=[...box.querySelectorAll('.apiFields')]
    let selected,busy=false
    const resetManager=RunnerManager.bind(box,async msg=>{
      box.close()
      box.remove()
      await open(true,msg)
    },message)
    function choose(i){
      if(selected===-1&&i!==-1)resetManager()
      selected=i
      $('runnerPanel').hidden=i!==-1
      $('runnerTab').setAttribute('aria-pressed',String(i===-1))
      box.querySelector('.apiPrivacy').hidden=i===-1
      box.querySelector('.actions').hidden=i===-1
      panels.forEach((el,j)=>{
        el.hidden=i!==j
        tabs[j].setAttribute('aria-pressed',String(i===j))
      })
      box.scrollTop=0
    }
    function fields(i){
      const panel=panels[i],get=name=>panel.querySelector('[name='+name+']')
      return {panel,url:get('endpoint'),key:get('secret'),model:get('model'),effort:get('effort'),clear:get('clearKey'),
        message:panel.querySelector('.apiMessage')}
    }
    function feedback(i,text,kind=''){
      const {message}=fields(i)
      message.textContent=text
      message.className='apiMessage '+kind
    }
    function edit(i){
      const p=list[i],{panel,url,key,clear}=fields(i)
      const target=baseAddress(url.value.trim())
      const changed=target!==baseAddress(p.url),official=target===baseAddress(p.defaultUrl)
      const warn=panel.querySelector('.destination')
      warn.hidden=official
      warn.textContent='自定义地址会收到密钥和发送给模型的内容。请确认目标可信。'+(changed?'更换地址需要重新提供密钥。':'')
      panel.querySelector('.source').textContent=changed?(official?'恢复系统配置':'新地址'):(p.keySource==='env'?p.env:sources[p.keySource])
      clear.closest('label').hidden=!(p.keySource==='local'&&official&&!changed)
      if(clear.closest('label').hidden||key.value)clear.checked=false
      key.placeholder=changed&&!official?'请输入新地址的密钥':clear.checked?'将移除本机密钥':changed?'留空使用环境变量':p.ready?'留空保留现有密钥，输入可替换':'请输入密钥'
      delete panel.dataset.checked
      feedback(i,'')
    }
    panels.forEach((panel,i)=>{
      tabs[i].onclick=()=>choose(i)
      panel.oninput=e=>{
        const f=fields(i)
        // Credentials typed for a different destination must never follow a URL change.
        const cleared=e.target===f.url&&!!f.key.value
        if(cleared||e.target===f.clear)f.key.value=''
        panel.dataset.dirty='true'
        panel.removeAttribute('data-reset')
        edit(i)
        if(cleared)feedback(i,'地址已变更，请重新输入密钥。')
      }
      edit(i)
    })
    const initial=($('modal').open&&$('defaultRunner')?.value)||provider
    $('runnerTab').onclick=()=>choose(-1)
    choose(manage||!list.length?-1:Math.max(0,list.findIndex(p=>p.id===initial)))
    $('apiDefaults').onclick=()=>{
      const i=selected,p=list[i],f=fields(i)
      f.url.value=baseAddress(p.defaultUrl);f.key.value='';f.clear.checked=true
      f.model.value=p.defaultModel;f.effort.value='auto'
      edit(i)
      f.panel.dataset.reset='true'
      f.panel.dataset.dirty='true'
      feedback(i,'保存后清除该接口的本机和临时配置，恢复官方地址、环境变量和默认模型。')
    }
    function lock(value){
      busy=value
      box.querySelectorAll('button,select,input').forEach(el=>el.disabled=!!value)
      $('apiTest').textContent=value==='test'?'取消测试':'测试连接'
      if(value==='test')$('apiTest').disabled=false
    }
    function cancel(){
      $('apiTest').disabled=true
      api('cancelConnection').catch(()=>{})
    }
    box.oncancel=e=>{
      if(busy)e.preventDefault()
      if(busy==='test')cancel()
    }
    async function apply(test){
      if(busy)return
      const i=selected,p=list[i],f=fields(i)
      const data={id:p.id,url:f.url.value.trim(),model:f.model.value.trim(),key:f.key.value,
        effort:f.effort.value,clearKey:f.clear.checked,reset:f.panel.dataset.reset==='true'}
      if(data.reset&&test){feedback(i,'请先保存恢复默认的操作，再测试恢复后的配置。');return}
      lock(test?'test':'save')
      feedback(i,test?'正在发起校验请求…':'正在保存…')
      try{
        if(test){
          const result=await api('testConnection',data)
          const same=!data.key&&!data.clearKey&&p.url===result.url&&p.effort===result.effort&&p.model===result.model
          const different=result.reported&&result.reported!==result.model
          if(different)throw Error('连接可用，但返回的模型是 '+result.reported+'，与请求不符。请核对网关映射。')
          f.panel.dataset.checked='true'
          if(same&&!db.providers.find(t=>t.id===p.id)?.temporary)verified.set(p.id,true)
          feedback(i,'校验通过 · '+result.ms+' ms · '+(result.reported||'服务未返回模型名')+(same?'':' · 尚未保存'),'ok')
        }else{
          const info=await api('saveConnection',data)
          verified.delete(p.id)
          if(f.panel.dataset.checked==='true')verified.set(p.id,true)
          list[i]=info
          db.runners=db.runners.map(t=>t.id===p.id?{...info,status:'enabled'}:t)
          delete f.panel.dataset.dirty
          db.providers=db.providers.map(t=>t.id===p.id?info:t)
          f.key.value='';f.clear.checked=false
          f.model.value=info.model;f.url.value=baseAddress(info.url);f.effort.value=info.effort
          delete f.panel.dataset.reset
          f.panel.querySelectorAll('.apiWarning:not(.destination)').forEach(el=>el.remove())
          edit(i)
          feedback(i,p.label+' 已保存'+(info.ready?'，后续调用将使用此配置。':'，请配置密钥后再使用。'),'ok')
          if($('provider'))$('provider').innerHTML=infoOptions()
          if($('modal').open&&$('defaultRunner')){
            const row=document.querySelectorAll('.channel small')[db.providers.findIndex(t=>t.id===p.id)]
            if(row)row.textContent=summary(info)
          }
        }
      }catch(e){
        delete f.panel.dataset.checked
        if(test)verified.delete(p.id)
        feedback(i,e.message,'error')
      }finally{
        data.key=''
        lock(false)
        if(view==='home'&&project){scenario();routeHint()}
        f.message.scrollIntoView({block:'nearest'})
      }
    }
    $('apiTest').onclick=()=>busy==='test'?cancel():apply(true)
    $('apiSave').onclick=()=>apply(false)
  }
  return {open,summary,updateFlow,invalidate:id=>verified.delete(id)}
})()
