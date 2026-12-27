'use strict'
// Workflows are drafts until the user saves. Saving never starts a run.
let stopOnFailure=false,flowRequest=null,flowProposal=null
const flowAddress=()=>({project:project.id,folder:project.folder,url:project.url})
const orderedCases=keys=>[...keys.map(k=>project.cases.find(c=>c.key===k)).filter(Boolean),...project.cases.filter(c=>!keys.includes(c.key))]
function editFlow(){
  const list=db.workflows.filter(f=>sameTarget(f,project))
  dialog('编辑工作流',
    '<p class="muted wrap">'+esc(project.name)+' · 仅用于流水线巡检</p>'+
    '<div class="flowLine"><label>已存方案<select id="flowList">'+opt('','新建工作流','')+list.map(f=>opt(f.id,f.name,'')).join('')+'</select></label>'+
    '<label>名称<input id="flowName" maxlength="60"></label></div>'+
    '<div class="flowSettings"><label>执行 <input id="flowRounds" type="number" min="1" max="'+db.maxRounds+'" step="1"> 轮</label>'+
    '<label><input id="flowVary" type="checkbox">逐轮变化</label><label><input id="flowStop" type="checkbox">失败或受阻即停</label></div>'+
    '<h3>工具与顺序</h3><p class="muted">按勾选后的顺序执行。只选用你信任的测试。</p><div id="flowSteps"></div>'+
    '<div class="flowAI"><h3>'+icon('audit')+' 让 AI 调整</h3><textarea id="flowPrompt" spellcheck="false" rows="2" maxlength="1200" aria-label="修改工作流的要求" placeholder="例如，先检查项目入口，再跑搜索回归。连续 10 轮，失败就停。"></textarea>'+
    '<div class="row">'+providerMenu('flowProvider')+btn('flowSuggest','生成预览')+'</div>'+
    '<p id="flowConnection" class="muted"></p>'+
    '<p class="muted">按服务计费。发送要求、工具名称（可能含测试文件名）与当前设置，不附带源码或日志。</p>'+
    '<div id="flowPreview" aria-live="polite"></div></div>'+
    '<div class="actions">'+btn('close','取消')+btn('flowSave','保存并应用','','primary')+'</div>')
  Connections.updateFlow()
  $('flowList').onchange=()=>loadFlow(list.find(f=>f.id===$('flowList').value))
  loadFlow()
}
function loadFlow(f){
  discardProposal()
  const flow=f||{name:'日常巡检',rounds,vary,stopOnFailure,keys:selected}
  $('flowName').value=flow.name
  $('flowRounds').value=flow.rounds
  $('flowVary').checked=flow.vary
  $('flowStop').checked=flow.stopOnFailure
  $('flowSteps').innerHTML=orderedCases(flow.keys).map(c=>
    '<div class="flowStep"><label><input type="checkbox" value="'+esc(c.key)+'" '+(flow.keys.includes(c.key)?'checked':'')+'><span>'+esc(c.title)+'</span></label>'+
    '<small>'+esc(c.kind)+'</small>'+btn('flowUp','↑','','flat','aria-label="上移"')+btn('flowDown','↓','','flat','aria-label="下移"')+'</div>').join('')
  $('dialogError').textContent=flow.rounds>db.maxRounds?'已存方案超过当前 '+db.maxRounds+' 轮上限，请先调整轮数。':flow.keys.some(k=>!project.cases.some(c=>c.key===k))?'部分工具已不可用，请重新核对后保存。':''
}
function flowInput(){
  return {name:$('flowName').value.trim(),rounds:Number($('flowRounds').value),vary:$('flowVary').checked,stopOnFailure:$('flowStop').checked,
    keys:Array.from($('flowSteps').querySelectorAll('input:checked'),t=>t.value)}
}
function discardProposal(){
  if(flowRequest){flowRequest=null;api('cancelFlow').catch(()=>{})}
  flowProposal=null
  if($('flowPreview')){
    $('flowPreview').textContent=''
    const b=$('modal').querySelector('[data-do=flowSuggest]')
    b.disabled=false
  }
}
async function flowAction(op,el){
  $('dialogError').textContent=''
  if(op==='flowUp'||op==='flowDown'){
    const row=el.closest('.flowStep')
    if(op==='flowUp')row.previousElementSibling?.before(row)
    else row.nextElementSibling?.after(row)
    el.focus()
  }
  if(op==='flowSuggest'){
    const before=flowInput(),provider=$('flowProvider').value,request=$('flowPrompt').value
    if(!provider)throw Error('请先选择可用执行器，或手动编排工作流')
    const choice=RunnerRouting.select('workflow',request,db.providers)
    if(choice.wanted&&!choice.runner)throw Error(choice.reason)
    RunnerRouting.checkChoice(request,provider)
    const token=flowRequest={}
    flowProposal=null
    el.disabled=true
    const preview=$('flowPreview')
    preview.textContent='正在生成预览…'
    try{
      const result=await api('suggestFlow',{...flowAddress(),flow:before,provider,request})
      if(token!==flowRequest||!$('modal').open)return
      flowProposal={before,result,provider,request}
      const titles=result.keys.map(k=>project.cases.find(c=>c.key===k).title)
      preview.innerHTML='<div class="note wrap"><b>预览 · 尚未应用</b><p>'+before.rounds+' → '+result.rounds+' 轮 · '+(result.vary?'逐轮变化':'固定输入')+' · '+(result.stopOnFailure?'遇错停止':'遇错继续')+'</p><ol>'+titles.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ol>'+btn('flowAccept','采用到草稿')+' '+btn('flowDiscard','舍弃')+'</div>'
      preview.scrollIntoView({block:'nearest'})
    }catch(e){
      if(token===flowRequest){preview.textContent='';notice(e.message)}
    }finally{if(token===flowRequest){flowRequest=null;el.disabled=false}}
  }
  if(op==='flowDiscard')discardProposal()
  if(op==='flowAccept'){
    if(!flowProposal||$('flowProvider').value!==flowProposal.provider||$('flowPrompt').value!==flowProposal.request||JSON.stringify(flowInput())!==JSON.stringify(flowProposal.before))throw Error('草稿已变更，请重新生成预览')
    loadFlow(flowProposal.result)
    $('flowName').focus()
  }
  if(op==='flowSave'){
    if(flowRequest||flowProposal)throw Error('请等待提案完成，并选择采用或舍弃预览')
    const f=await api('saveFlow',{...flowAddress(),id:$('flowList').value,flow:flowInput()})
    await refresh()
    if(!sameTarget(f,project))throw Error('项目已变更，请重新选择')
    rounds=repeatByMode.suite=f.rounds
    vary=f.vary
    stopOnFailure=f.stopOnFailure
    selected=[...f.keys]
    $('modal').close()
    scenario()
    notice('已应用「'+f.name+'」，点击开始巡检后运行')
  }
}
