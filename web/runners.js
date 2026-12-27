'use strict'
const RunnerManager=(()=>{
  const defaults=value=>opt('','每次手选',value)+db.providers.map(p=>opt(p.id,p.label,value)).join('')
  const summary=()=>'<summary>执行器状态 · '+db.providers.length+' 个已启用</summary>'+
    db.providers.map(p=>'<div class="channel"><b>'+esc(p.label)+'</b><small>'+esc(availability(p))+'</small></div>').join('')
  function refreshSelection(){
    if(!selectedProvider())provider=''
    if($('provider')){
      $('provider').innerHTML=infoOptions()
      document.querySelector('#tools .openConnections span').textContent=provider.endsWith('-api')?'接口设置':'执行器管理'
    }
    if($('modal').open&&$('defaultRunner')){
      const choice=$('defaultRunner').value
      $('defaultRunner').innerHTML=defaults(db.providers.some(p=>p.id===choice)?choice:'')
      $('runnerSummary').innerHTML=summary()
    }
    if(view==='home'&&project){scenario();routeHint()}
  }
  function impact(id){
    // Re-evaluate only on this device. The text never leaves the renderer.
    const recent=db.runs.filter(r=>r.provider&&['cycle','audit','repair'].includes(r.mode)).slice(0,100)
    const after=db.providers.filter(p=>p.id!==id)
    const kinds=[['project','项目排查','audit',''],['file','单文件','audit','single file'],['workflow','AI 编排','workflow','']]
    const changes=kinds.map(([,name,label,text])=>{
      const pick=pool=>RunnerRouting.select(label,text,pool).runner?.label||'无可用推荐'
      const before=pick(db.providers),next=pick(after)
      return '<div><span>'+name+'</span><b>'+esc(before)+(before===next?' · 不变':' → '+esc(next))+'</b></div>'
    }).join('')
    let changed=0,blocked=0,used=0
    for(const r of recent){
      if(r.provider===id)used++
      const text=r.request||''
      const pick=pool=>RunnerRouting.select(r.mode,text,pool,r.scope).runner?.id
      const a=pick(db.providers),b=pick(after)
      if(a&&a!==b){if(b)changed++;else blocked++}
    }
    return '<div class="runnerImpact">'+changes+'</div>'+
      '<p>'+(recent.length?'最近 '+recent.length+' 次模型任务中，实际使用过此执行器 '+used+' 次。按当前规则重算建议，'+changed+' 条会改荐，'+blocked+' 条会失去推荐。':'暂无模型历史，以上为标准任务的推荐预览。')+
      ' 仅按本机检测状态估算，不验证登录，不调用模型。</p>'
  }
  const button=(op,id,label,cls='')=>'<button class="'+cls+'" data-policy="'+op+'" data-runner="'+id+'">'+label+'</button>'
  function row(p){
    const on=p.status==='enabled',removed=p.status==='removed'
    const tag=removed?'已移除':!on?'已停用':!p.ready?(p.id.endsWith('-api')?'待配置':'未检测到'):p.id.endsWith('-api')?'已配置':'已检测到'
    const extra=(p.custom?'<small class="runnerDefault">自定义</small>':'')+(p.id===db.defaultProvider?'<small class="runnerDefault">默认</small>':'')
    const detail=p.location||p.model||(!on?'':p.env)
    const display=detail.replace(/^\w:[\\/]Users[\\/][^\\/]+[\\/]AppData[\\/]Local[\\/]/i,'%LOCALAPPDATA%\\')
    return '<div class="runnerRow" data-status="'+p.status+'" data-row="'+p.id+'"><div class="runnerName"><b>'+esc(p.label)+'</b>'+extra+
      '<small title="'+esc(detail)+'">'+tag+(detail?' · '+esc(display):'')+'</small></div>'+
      (on&&!p.id.endsWith('-api')?button('path',p.id,'路径','flat'):'')+
      button(on?'paused':'enabled',p.id,on?'停用':removed?'重新接入':'启用','flat')+
      (removed?'':button('removed',p.id,'移除','flat danger'))+'</div>'
  }
  function render(message=''){
    const root=$('runnerPanel')
    const all=db.runners,kept=all.filter(p=>p.status!=='removed'),removed=all.filter(p=>p.status==='removed')
    const group=(name,items)=>items.length?'<h3>'+name+'</h3>'+items.map(row).join(''):''
    root.innerHTML='<div class="runnerHead"><span>'+db.providers.length+' 个已启用 · '+db.providers.filter(p=>p.ready).length+' 个检测就绪</span>'+
      button('rescan','','重新检测','flat')+'</div><div class="runnerFeedback" role="status">'+esc(message)+'</div>'+
      group('CLI 客户端 · 项目排查与修复',kept.filter(p=>!p.id.endsWith('-api')))+group('模型 API · 自动定位或指定文件',kept.filter(p=>p.id.endsWith('-api')))+
      (removed.length?'<details id="reconnect"><summary>重新接入 · '+removed.length+'</summary>'+removed.map(row).join('')+'</details>':'')+
      '<p class="apiGuide">停用保留配置。移除只影响 Probe，不卸载电脑上的程序。登录和额度以实际调用为准。</p>'
  }
  function confirm(p,to){
    const removing=to==='removed',name=removing?'移除':'停用'
    const effect=removing?(p.id.endsWith('-api')?'将清除 Probe 保存的地址、模型和密钥。系统环境变量不受影响。':'清除自定义路径，不会卸载客户端或退出登录。重新接入后默认自动检测。'):'配置会保留，重新启用即可使用。'
    const reset=db.defaultProvider===p.id||provider===p.id?'对应的当前或默认选择会清空，请手动另选执行器。':''
    const root=$('runnerPanel')
    root.innerHTML='<div id="runnerConfirm"><h3>'+name+' '+esc(p.label)+'？</h3><p>'+effect+reset+
      ' 已有记录会保留。不会自动改派历史任务。</p><h4>路由影响预览</h4>'+impact(p.id)+
      '<div class="runnerFeedback" role="alert"></div><div class="runnerButtons">'+button('cancel',p.id,'取消')+
      button('apply',p.id,'确认'+name,removing?'danger':'primary')+'</div></div>'
    root.querySelector('[data-policy=cancel]').focus({preventScroll:true})
    $('connections').scrollTop=0
  }
  function bind(box,reopen,message){
    const root=$('runnerPanel')
    let pending,busy=false
    render(message)
    box.addEventListener('cancel',e=>{
      if(busy)e.preventDefault()
      else if(pending&&!root.hidden){e.preventDefault();pending=null;render()}
    })
    root.onclick=async e=>{
      const el=e.target.closest('button[data-policy]')
      if(!el||busy)return
      const {policy:op,runner:id}=el.dataset
      const p=db.runners.find(x=>x.id===id)
      if(op==='cancel'){pending=null;render();return}
      if(op==='path'){
        pending={id}
        root.innerHTML='<div id="runnerConfirm"><h3>'+esc(p.label)+' · 客户端路径</h3>'+
          '<p>请指定可信的 CLI 可执行文件（.exe）'+(id==='codex'?'':'或 Node.js 脚本入口（.js、.cjs、.mjs）')+'。不要附加参数。保存时仅检查文件，发起任务才运行。</p>'+
          '<label for="cliPath">文件绝对路径</label><div class="folderPicker"><input id="cliPath" spellcheck="false" placeholder="留空使用自动检测" value="'+esc(p.custom)+'">'+button('browse',id,'浏览…')+'</div>'+
          '<p class="wrap">当前路径　'+esc(p.location||'未检测到')+'</p><div class="runnerFeedback" role="alert"></div>'+
          '<div class="runnerButtons">'+button('resetPath',id,'恢复自动检测','flat')+button('cancel',id,'取消')+button('savePath',id,'保存路径','primary')+'</div></div>'
        box.scrollTop=0
        $('cliPath').focus()
        return
      }
      if(op==='resetPath'){$('cliPath').value='';$('cliPath').focus();return}
      if(op==='paused'||op==='removed'){pending={id,to:op};confirm(p,op);return}
      if(op==='apply'&&pending?.id!==id)return
      if(op!=='rescan'&&box.querySelector('[data-dirty]')){
        root.querySelector('.runnerFeedback').textContent='另一个接口页有未保存的更改，请先保存或关闭设置后重试。'
        return
      }
      busy=true
      const locked=[...box.querySelectorAll('button:not(:disabled)')]
      locked.forEach(b=>b.disabled=true)
      try{
        let msg='已更新本机检测结果'
        if(op==='browse'){
          const file=await api('pickRunner',{id})
          if(file&&box.open)$('cliPath').value=file
          return
        }
        if(op==='savePath'){
          const result=await api('runnerPath',{id,path:$('cliPath').value})
          Connections.invalidate(id)
          msg=p.label+(result.custom?' 已保存路径':' 已恢复自动检测')
        }else if(op!=='rescan'){
          const to=op==='apply'?pending.to:'enabled'
          const res=await api('runnerPolicy',{id,from:p.status,to})
          Connections.invalidate(id)
          msg=res.warning||p.label+' '+({enabled:'已启用',paused:'已停用',removed:'已移除'})[to]
        }
        db=await api('rescanRunners')
        if(project)project=get(project.id)
        refreshSelection()
        pending=null
        if(op==='rescan')render(msg)
        else await reopen(msg)
      }catch(err){root.querySelector('.runnerFeedback').textContent=err.message}
      finally{busy=false;locked.forEach(b=>b.disabled=false)}
    }
    return ()=>{pending=null;render()}
  }
  return {defaults,summary,refreshSelection,bind}
})()
