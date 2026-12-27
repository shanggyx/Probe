'use strict'
const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const paths={
 tune:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 issue:'M12 7v6m0 4h.01 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 history:'M3 4v6h6 M3 10a9 9 0 1 1 1 7 M12 7v5l3 2',
 manage:'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z',
 add:'M12 5v14 M5 12h14',close:'M6 6l12 12M6 18 18 6',
 suite:'M4 4h5v5H4z M15 15h5v5h-5z M6.5 9v6a2.5 2.5 0 0 0 2.5 2.5h6M15 4h5v5h-5z M9 6.5h6',
 audit:'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z M20 2v5m-2.5-2.5h5',
 cycle:'M4 10a8 8 0 0 1 14-3l2 2m0-5v5h-5 M20 14a8 8 0 0 1-14 3l-2-2m0 5v-5h5 M9 12l2 2 4-4',
 manual:'M15 5l4 4M4 16 17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1z',
 play:'M6 4l14 8-14 8z',arrow:'M5 12h14m-6-6 6 6-6 6',
 list:'M10 6h11M10 12h11M10 18h11M3 5l1.5 1.5L7 4M3 11l1.5 1.5L7 10M3 17l1.5 1.5L7 16',
 sg:'M5 7l5 5-5 5m8 0h6',day:'M6 2v4m12-4v4M3 10h18M4 4h16q1 0 1 1v15q0 1-1 1H4q-1 0-1-1V5q0-1 1-1z M8 15h2m4 0h2',
 toy:'M8 6h8q4 0 5 6l1 5q0 4-4 1l-2-2H8l-2 2q-4 3-4-1l1-5q1-6 5-6zM6 11h4m-2-2v4m7-1h.1m2-2h.1',
 cloud:'M6 18a4 4 0 1 1 0-8 6 6 0 0 1 12 0 4 4 0 0 1 0 8z'
}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
const btn=(op,label,id='',cls='',extra='')=>'<button class="'+cls+'" data-do="'+op+'" data-id="'+esc(id)+'" '+extra+'>'+label+'</button>'
const opt=(v,label,current)=>'<option value="'+esc(v)+'" '+(current===v?'selected':'')+'>'+esc(label)+'</option>'
const select=(id,items,value,aria)=>'<select aria-label="'+esc(aria||id)+'" id="'+id+'">'+items.map(v=>opt(v,v,value)).join('')+'</select>'
const pill=(s,c='')=>'<span class="pill '+c+'">'+esc(s)+'</span>'
const date=t=>new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
const empty=(k,msg)=>'<div class="empty">'+icon(k)+esc(msg)+'</div>'
const modes={suite:'流水线巡检',audit:'模型排查',cycle:'自动修复',manual:'登记问题',repair:'模型修复'}
const nav={home:'调试工作台',issue:'问题清单',history:'运行历史',manage:'项目管理'}
const states={waiting:'等待选择',clear:'未发现缺陷',found:'已发现',skipped:'未执行',pass:'通过',fail:'失败',running:'运行中',queued:'等待中',blocked:'受阻',stopped:'已停止',changed:'已修改',done:'完成'}
const priorities=['紧急','一般','低优先'],frequencies=['待确认','必现','偶发'],statuses=['待处理','待验证','已关闭']
let provider='codex',automaticTags={}
const repeatByMode={suite:1,audit:1}
const selectedProvider=()=>db.providers.find(p=>p.id===provider)
const infoOptions=()=>(provider?'':'<option value="" disabled selected>'+(db.providers.length?'选择执行器':'无已启用执行器')+'</option>')+db.providers.map(p=>opt(p.id,p.label+(p.ready?'':p.id.endsWith('-api')?' · 待配置':' · 未检测到'),provider)).join('')
function availability(info){
  if(!info)return '请选择执行器，或打开执行器管理重新接入。'
  if(info.id.endsWith('-api'))return Connections.summary(info)
  if(!info.ready&&info.custom)return '自定义路径不可用，请在执行器管理中修改路径或恢复自动检测。'
  if(!info.ready)return '未检测到客户端，请检查安装或 '+info.env
  const last=db.runs.find(r=>r.provider===info.id&&r.status==='done')?.items.filter(c=>c.kind==='agent'&&c.status!=='skipped').at(-1)
  return last?.status==='blocked'?'上次调用受阻，请查看运行历史':last?'已有运行记录':'已检测到，尚未验证登录'
}
const providerMenu=id=>'<select id="'+id+'" aria-label="执行器">'+infoOptions()+'</select>'
let db,project,mode='suite',view='home',rounds=1,vary=false,selected=[],candidates=[],matches=[],current,index=0,following=true,issue,filter={},toastTimer,posting=false
const get=id=>db.projects.find(p=>p.id===id)
const badge=id=>'<span class="badge '+esc(id)+'">'+icon(['sg','day','toy'].includes(id)?id:get(id)?.url?'cloud':'manage')+'</span>'
const focusProject=id=>{stopOnFailure=false;project=get(id)||db.projects[0];selected=project.cases.filter(c=>c.kind!=='npm'||!project.cases.some(t=>t.kind==='test')).map(c=>c.key)}
function resetTags(){
  automaticTags={}
  $('priority').value='一般'
  $('frequency').value='待确认'
}
const sameTarget=(record,p)=>p&&p.id===record.project&&record.folder===p.folder&&record.url===p.url
const variantLabel=c=>c.variant>1?' · 输入 '+c.variant:''
const body=()=>$('request').value.trim()
// A transient result belongs to the draft or view that produced it.
function dismissNotice(){
  clearTimeout(toastTimer)
  $('toast').hidden=true
  $('toast').textContent=''
}
function notice(msg){
  if($('modal').open){$('dialogError').textContent=msg;return}
  dismissNotice();$('toast').textContent=msg;$('toast').hidden=false;toastTimer=setTimeout(dismissNotice,4000)
}
async function api(route,values={}){
  const data=await window.probe.action(route,values)
  if(data?.error)throw Error(data.error)
  return data
}
function dialog(title,html,toolbar=''){
  dismissNotice()
  const box=$('modal')
  if(box.classList.contains('shot-open')){
    PreviewArrows.clear(box)
    box.classList.remove('shot-open')
  }
  $('modal').scrollTop=0
  $('modal').innerHTML='<div class="spread"><h2>'+esc(title)+'</h2>'+toolbar+btn('close',icon('close'),'','flat','aria-label="关闭"'+(toolbar?' autofocus':''))+'</div>'+html+'<p class="error" id="dialogError" role="alert"></p>'
  if(!$('modal').open)$('modal').showModal()
}
async function refresh(){
  db=await api('state')
  $('version').textContent='v'+db.version
  if(!db.projects.length)project=null
  else if(!get(project?.id))focusProject(db.projects[0].id)
  else {project=get(project.id);selected=selected.filter(k=>project.cases.some(c=>c.key===k))}
  $('health').textContent='本地工作区'
}
function draw(){
  DesktopShell.track()
  ShotPreview.bind(project)
  $('workspace').hidden=view!=='home'
  $('other').innerHTML=''
  $('title').textContent=nav[view]||'运行详情'
  const n=db.issues.filter(i=>i.state!=='已关闭').length
  $('nav').innerHTML=Object.keys(nav).map(k=>btn('nav',icon(k)+nav[k]+(k==='issue'&&n?'<i>'+n+'</i>':''),k,view===k?'active':'')).join('')
  $('projects').innerHTML=db.projects.map(p=>btn('pick',badge(p.id)+'<span class="ellip">'+esc(p.name)+'</span>',p.id,project.id===p.id?'active':'','title="'+esc(p.folder||p.url)+'"')).join('')
  $('tools').innerHTML=(db.active?btn('run',db.pendingReview?'等待修复选择':'查看运行中任务',db.active,'link'):providerMenu('provider')+btn('connections',icon('tune')+'<span>'+(provider.endsWith('-api')?'接口设置':'执行器管理')+'</span>','','openConnections','title="执行器管理与接口设置" aria-label="执行器管理与接口设置"'))+btn('add',icon('add')+'接入项目')
  if(view==='home'&&!project){
    $('workspace').hidden=true
    $('other').innerHTML='<section class="hero welcome"><div class="wave">'+$('wave').innerHTML+'</div><h2>接入第一个项目</h2><p>选择源码目录，或添加云端健康检查地址。</p><div class="row">'+btn('add',icon('add')+'接入项目','','primary')+btn('scanRoot',icon('manage')+'扫描项目目录')+'</div></section><div class="grid"><section class="panel panelhead"><h3>'+icon('suite')+'流水线巡检</h3><p>自动识别项目测试，重复运行并统计失败次数。</p></section><section class="panel panelhead"><h3>'+icon('issue')+'问题跟踪</h3><p>记录复现情况和紧急程度，关联模型排查与修复。</p></section></div>'
    return
  }
  if(view==='home'){
    $('target').innerHTML=db.projects.map(p=>opt(p.id,p.name,project.id)).join('')
    $('modes').innerHTML=['suite','audit','cycle','manual'].map(k=>btn('mode',icon(k)+modes[k],k,k===mode?'active':'')).join('')
    $('request').placeholder=({suite:'输入项目名自动定位，也可以直接勾选下方场景。',cycle:'描述一个可以复现的问题，如切换项目后旧标签仍留在输入框。',audit:'例如，检查客户端快速连点两次发送，是否会重复创建任务。',manual:'描述操作步骤、实际现象和预期结果，可直接写项目名。'})[mode]
    $('start').innerHTML=icon(mode==='suite'?'play':mode)+({suite:'开始巡检',audit:'开始排查',cycle:'核对修复范围',manual:'登记问题'})[mode]
    $('start').disabled=!!db.active&&mode!=='manual'||mode==='cycle'&&(!project.local||!selected.length)
    scenario()
    routeHint()
    $('recent').innerHTML='<div class="panelhead"><h3>'+icon('history')+'最近运行</h3>'+btn('nav','全部记录 '+icon('arrow'),'history','flat')+'</div>'+(db.runs.slice(0,4).map(runRow).join('')||empty('history','开始第一次巡检后，在这里查看结果'))
  }else if(view==='report')report()
  else listPage()
}
function editRounds(){
  const amount=mode==='suite'?selected.length:1
  dialog('轮数设置',
    '<p class="muted">本次只调整'+(mode==='suite'?'巡检':'只读排查')+'轮数。上限保存在本机，巡检、工作流与只读排查共用。修复仍需每次确认。</p>'+
    '<div class="flowLine"><label>本次轮数<input id="batchRounds" type="number" min="1" step="1" value="'+rounds+'"></label>'+
    '<label>本机轮数上限<input id="maxRounds" type="number" min="1" max="'+RoundLimits.maximum+'" step="1" value="'+db.maxRounds+'"></label></div>'+
    '<p class="muted">上限可设 1 至 '+RoundLimits.maximum+' 轮。单批不超过 '+RoundLimits.items+' 项检查。降低上限会重置超限的临时轮数，已存方案保留原值。</p>'+
    '<p class="note" id="batchQuote" role="status"></p>'+
    '<div class="actions">'+btn('resetLimit','恢复默认上限')+btn('close','取消')+btn('setLimit','保存设置','','primary')+'</div>')
  const quote=()=>{
    $('dialogError').textContent=''
    const n=Number($('batchRounds').value)
    $('batchRounds').max=$('maxRounds').value
    $('batchQuote').textContent=Number.isSafeInteger(n)&&n>0&&n<=RoundLimits.maximum?
      (mode==='suite'?n+' 轮，共 '+(n*amount)+' 项检查。':n+' 次模型调用，可能产生费用。')+'保存后不会自动开始。':'请输入有效的本次轮数。'
  }
  $('batchRounds').oninput=quote;$('maxRounds').oninput=quote;quote()
  $('batchRounds').select()
}
function applyLimit(maxRounds){
  db.maxRounds=maxRounds
  for(const key of ['suite','audit'])if(repeatByMode[key]>maxRounds)repeatByMode[key]=1
  rounds=repeatByMode[mode]||1
}
async function saveRounds(){
  const maxRounds=RoundLimits.limit(Number($('maxRounds').value))
  const count=RoundLimits.batch(Number($('batchRounds').value),maxRounds,mode==='suite'?selected.length:1)
  if(maxRounds!==db.maxRounds){
    await api('roundLimit',{maxRounds})
    applyLimit(maxRounds)
  }
  rounds=repeatByMode[mode]=count
  $('modal').close()
  scenario()
  document.querySelector('[data-do="roundSettings"]')?.focus({preventScroll:true})
}
function scenario(){
  const p=project
  const options='<div class="options">执行 '+select('rounds',[...new Set([1,3,5,10,20,50,64,100,128,256,db.maxRounds,rounds])].filter(n=>n<=db.maxRounds).sort((a,b)=>a-b).map(String),String(rounds),'执行轮数')+' 轮 <label><input id="vary" type="checkbox" '+(vary?'checked':'')+'>逐轮变化</label><small>'+(mode==='suite'?selected.length*rounds+' 项检查':rounds+' 次模型调用')+'</small>'+btn('roundSettings','轮数设置','','tiny')+'</div>'
  let title,content
  if(mode==='suite'||mode==='cycle'){
    title='巡检场景 <small>'+selected.length+' / '+p.cases.length+'</small>'
    content=(mode==='suite'?orderedCases(selected):p.cases).map(c=>'<label class="check" title="'+esc(c.file)+'"><input type="checkbox" data-key="'+esc(c.key)+'" '+(selected.includes(c.key)?'checked':'')+'>'+esc(c.title)+'<small>'+({probe:'探针',http:'云端',node:'回归',test:'回归'}[c.kind]||c.kind)+'</small></label>').join('')||'<p class="hint">未找到项目入口，请在项目管理核对目录。</p>'
    if(mode==='cycle'){
      title='修复后复测 <small>'+selected.length+' / '+p.cases.length+'</small>'
      const reason=!p.local?'请先关联本地源码目录。':!selected.length?'请至少选择一项回归测试。':'先只读排查，确认缺陷后再尝试修复和复测。'
      content='<p class="hint">'+reason+'</p>'+content
      $('start').disabled=!!db.active||!p.local||!selected.length
     }else content+=options+(stopOnFailure?'<p class="routehint">遇到失败或受阻时，跳过后续检查</p>':'')+'<p class="muted">逐轮变化仅对支持变体的探针生效。固定场景重复失败可判断必现。</p>'
  }else if(mode==='audit'){
    title='排查计划'
    content='<div class="hint wrap"><strong>'+esc(p.name)+'</strong><p>'+esc(p.folder||'云端项目需补充本地源码目录才能排查。')+'</p>使用所选执行器只读排查。开启逐轮变化后，会依次从常规流程、边界、重复提交、中断恢复等角度提问。<p>按所选服务计费。要求和相关源码可能发送给模型。</p></div>'+options
  }else{
    title='登记到 '+esc(p.name)
    content='<div class="hint">记录问题后，可从问题清单发起复测或交给模型。<p>【必现】相同步骤每次都能触发<br>【偶发】只有部分尝试能触发<br>【待确认】暂时没有足够证据</p>紧急程度单独标记，后续可随时调整。</div>'
  }
  if(['cycle','audit'].includes(mode)){
    const info=selectedProvider()
    content='<p class="routehint">'+(info?esc(info.label)+' · ':'')+esc(availability(info))+'</p>'+content
  }
  $('scenario').innerHTML='<div class="panelhead"><h3>'+icon('list')+title+'</h3><div class="flowTools">'+(['suite','cycle'].includes(mode)?btn('generateCases','生成用例','','flat'):'')+(mode==='suite'?btn('workflow','工作流','','flat'):'')+(['suite','cycle'].includes(mode)?btn('all',selected.length===p.cases.length?'清空':'全选','','flat'):'')+'</div></div><div class="panelbody">'+content+'</div>'
}
function result(r){
  if(r.question)return 'waiting'
  if(r.status!=='done')return r.status
  if(r.verification?.blocked||r.reviewReason&&!r.items.some(c=>c.status==='fail'))return 'blocked'
  return ['fail','blocked','changed','found'].find(s=>r.items.some(c=>c.status===s))||(r.mode==='audit'||r.mode==='cycle'?'clear':'pass')
}
function runRow(r){
  const s=result(r),cycle=r.mode==='cycle',checks=cycle?r.items.slice(2):r.items
  const n=checks.filter(c=>c.status==='pass').length
  const count=r.verification?.blocked||r.reviewReason?'原测试待核对':cycle&&checks.every(c=>c.status==='skipped')?'未复测':(cycle?'复测 ':'')+n+'/'+checks.length
  return btn('run',badge(r.project)+'<div class="grow"><b class="ellip">'+esc(r.name)+'</b><small>'+date(r.created)+' · '+(r.providerLabel?esc(r.providerLabel)+' · ':'')+modes[r.mode]+' · '+count+'</small></div>'+pill(states[s],s),r.id,'listrow')
}
function listPage(){
  const isIssue=view==='issue',isManage=view==='manage'
  $('other').innerHTML='<div class="filters"><input id="search" placeholder="搜索项目、别名或描述" aria-label="搜索" value="'+esc(filter.search)+'">'+(isManage?btn('discover','重新扫描目录'):'<select id="filterProject" aria-label="筛选项目">'+opt('','所有项目',filter.filterProject)+db.projects.map(p=>opt(p.id,p.name,filter.filterProject)).join('')+'</select>')+(isIssue?select('filterPriority',['全部优先级',...priorities],filter.filterPriority)+select('filterFrequency',['全部复现情况',...frequencies],filter.filterFrequency)+select('filterStatus',['全部状态',...statuses],filter.filterStatus)+btn('mode','登记问题','manual','primary'):'')+'</div><section class="panel" id="listing"></section>'
  listing()
}
function listing(){
  const f=filter
  const list=(view==='issue'?db.issues:view==='manage'?db.projects:db.runs).filter(r=>{
    if(f.filterProject&&r.project!==f.filterProject)return false
    if(![r.name,r.title,r.request,r.folder,r.url,...(r.aliases||[])].join(' ').toLowerCase().includes((f.search||'').toLowerCase()))return false
    return ![[f.filterPriority,r.priority],[f.filterFrequency,r.frequency],[f.filterStatus,r.state]].some(([v,x])=>v&&!v.startsWith('全部')&&v!==x)
  })
  $('listing').innerHTML=list.map(r=>{
    if(view==='history')return runRow(r)
    if(view==='manage')return '<div class="listrow">'+badge(r.id)+'<div class="grow"><b>'+esc(r.name)+' '+pill(r.type+' '+(r.version||''))+'</b><small>'+esc([r.folder,r.url].filter(Boolean).join(' · '))+'</small><small>'+r.cases.length+' 个场景</small></div>'+btn('edit','编辑',r.id)+btn('pick','巡检',r.id,'primary')+'</div>'
    return btn('issue',badge(r.project)+'<div class="grow"><b>'+esc(r.title)+'</b><small>'+esc(r.name)+' · '+date(r.created)+(r.count?variantLabel(r)+' · 最近失败 '+r.failed+'/'+r.count:'')+'</small></div>'+pill(r.priority,r.priority==='紧急'?'fail':'')+pill(r.frequency)+pill(r.state,r.state==='已关闭'?'pass':'running'),r.id,'listrow')
  }).join('')||empty(view,view==='issue'?'没有符合条件的问题':'暂无记录')
}
function usageText(item){
  const u=item.usage
  if(!u||!Number.isFinite(u.input_tokens))return ''
  const cached=Number.isFinite(u.cached_input_tokens)?' · 缓存输入 '+u.cached_input_tokens.toLocaleString():''
  const out=Number.isFinite(u.output_tokens)?' · 输出 '+u.output_tokens.toLocaleString():''
  return '<p class="muted">输入 '+u.input_tokens.toLocaleString()+cached+out+' tokens</p>'
}
const reviewNames={fix:'授权本次修复',test:'只运行测试',record:'仅登记问题',custom:'已保存补充要求',timeout:'等待超时，未授权',stop:'已中止',interrupted:'已中断，原确认已失效'}
const reviewDrafts=new Map()
function reviewCard(r){
  const q=r.question
  if(!q){
    if(!r.review)return ''
    const line=r.review.note?' · '+esc(r.review.note):''
    return '<p class="review-result">本轮选择　'+esc(reviewNames[r.review.choice]||'已结束')+line+'</p>'
  }
  const checks=r.items.filter(x=>x.kind!=='agent').map(x=>x.title)
  const scope=r.provider==='codex'?'选 A 后，Codex 可修改本项目内的文件。':['related','project'].includes(r.scope)?'选 A 后，须先复现失败，仅允许修改快照中已确认的源码（共 '+r.files.length+' 份文件）。':'选 A 后，仅允许修改 '+r.files[0]+'，须先复现失败。'
  return '<section id="reviewCard" data-ticket="'+esc(q.id)+'" aria-labelledby="reviewHeading">'+
    '<div class="review-header"><h3 id="reviewHeading">已发现问题，下一步怎么做？</h3><small>等待至 '+esc(new Date(q.expires).toLocaleTimeString())+'，超时只登记</small></div>'+
    '<p class="review-context">'+esc(r.providerLabel+' · '+r.model+'　'+scope)+' 测试会运行项目脚本，可能产生文件。</p>'+
    '<details><summary>排查证据与 '+checks.length+' 项测试</summary><pre>'+esc(r.items[0].output)+'</pre><p>'+esc(checks.join(' · '))+'</p></details>'+
    '<div class="review-choices" role="group" aria-label="本轮修复选择">'+
    btn('decide','A　允许修复并复测','fix','primary')+btn('decide','B　只跑测试，不修复','test')+btn('decide','C　仅登记问题','record')+'</div>'+
    '<div class="review-custom"><input id="reviewNote" maxlength="1000" autocomplete="off" aria-label="自定义要求，记录到问题单" placeholder="填写其他要求，仅保存到问题单" value="'+esc(reviewDrafts.get(q.id)||'')+'">'+btn('decide','保存要求','custom')+'</div></section>'
}
async function answerReview(choice){
  if(posting)return
  const r=current,card=$('reviewCard'),note=$('reviewNote')?.value.trim()||''
  if(!card||card.dataset.ticket!==r.question?.id)throw Error('确认已过期，请重新查看运行记录')
  if(choice!=='custom'&&note||choice==='custom'&&!note){
    $('reviewNote').focus()
    throw Error(note?'请先保存其他要求，或清空后选择操作。':'请先填写其他要求。')
  }
  const ticket=r.question.id
  posting=true
  try{
    await api('review',{choice,note,id:r.id,project:r.project,ticket})
    reviewDrafts.delete(ticket)
    if(card.isConnected)card.querySelectorAll('button,input').forEach(el=>el.disabled=true)
  }finally{
    posting=false;schedulePoll(20)
  }
}
function report(){
  const r=current,s=result(r),done=r.items.filter(i=>!['queued','running'].includes(i.status)).length
  if(following){
    index=0
    for(const status of ['running','fail','blocked','changed']){
      const next=r.items.findIndex(i=>i.status===status)
      if(next!==-1){index=next;break}
    }
  }
  const c=r.items[index],busy=!!db.active,valid=sameTarget(r,get(r.project))
  const prev=$('logtext')?.scrollTop
  const proof=r.verification
  const note=r.reviewReason?'<p class="note" id="originalWarning" role="alert">'+esc(r.reviewReason)+'</p>':proof?.blocked?'<p class="note" id="verifyWarning" role="alert">'+esc(proof.message)+'</p>':
    proof?.count&&r.status==='done'&&r.items.some(item=>item.kind!=='agent'&&['pass','fail'].includes(item.status))?
    '<small id="verifyStatus">核对了 '+proof.count+' 份测试或配置文件，内容保持一致。</small>':''
  $('other').innerHTML='<div class="filters">'+btn('pick','← 返回工作台',r.project)+btn('copy','复制报告')+(r.status==='running'?btn('stop','停止运行',r.id,'danger'):valid?btn('again','重新运行',r.id):'')+(r.issue?btn('issue','关联问题',r.issue):'')+'</div><section class="panel"><div class="panelhead"><h3>'+esc(r.name)+' · '+modes[r.mode]+' '+pill(states[s],s)+'</h3><small>'+done+' / '+r.items.length+' 项 · '+date(r.created)+'</small></div><div class="summary">'+note+(valid?'':'<p class="note">项目地址已变更。此记录仅供查看，请回到工作台选择当前项目。</p>')+'<small>'+(r.providerLabel?esc(r.providerLabel+' · '+(c.reportedModel||r.model))+' · ':'')+esc(r.folder||r.url)+' · '+r.frequency+' · '+r.priority+'</small><div>'+esc(r.request)+'</div></div><progress class="progress" value="'+done+'" max="'+r.items.length+'"></progress>'+reviewCard(r)+'<div class="report"><div>'+r.items.map((i,k)=>btn('item','<span class="grow">'+(r.rounds>1?'第 '+i.round+' 轮 · ':'')+esc(i.title)+'</span>'+pill(states[i.status],i.status),k,'listrow '+(k===index?'active':''))).join('')+'</div><div class="log"><h3>'+esc(c.title)+'</h3><small>'+states[c.status]+' · 第 '+c.round+' 轮'+variantLabel(c)+' · '+((c.ms??(c.start?Date.now()-c.start:0))/1000).toFixed(2)+' s</small>'+usageText(c)+'<pre id="logtext">'+esc([c.command,c.output||'暂无输出'].filter(Boolean).join('\n\n'))+'</pre><div class="actions">'+(valid&&!busy&&c.kind!=='agent'?btn('retry','单项复测'):'')+(valid&&!busy&&get(r.project)?.local?btn('agent','交给模型排查')+btn('repair','排查并修复','','primary'):'')+'</div></div></div></section>'
  if(prev)$('logtext').scrollTop=prev
}
const handoffLimit=5800
function handoffText(text,limit=handoffLimit){
  if(text.length<=limit)return text
  const gap='\n…（中间已省略）…\n',head=Math.floor(limit/2),tail=limit-head-gap.length
  return text.slice(0,head).replace(/[\uD800-\uDBFF]$/,'')+gap+text.slice(-tail).replace(/^[\uDC00-\uDFFF]/,'')
}
function issueRequest(i){
  const body=(i.detail||'').trim()
  return body.split(/\r?\n/,1)[0]===i.title.trim()?body:[i.title,body].filter(Boolean).join('\n')
}
function ticketText(r,c){
  const header=[r.request,c.title,c.command].filter(Boolean).join('\n')
  const prefix=header&&c.output?header+'\n':header
  // Apply the log and overall limits in one pass so the second cut cannot lose the error.
  return handoffText(prefix+(c.output||''),Math.min(handoffLimit,prefix.length+3400))
}
async function openRun(id){
  current=await api('run',{id});index=0;following=true;view='report';draw()
}
async function openIssue(id){
  issue=await api('detail',{id})
  const i=issue,p=get(i.project),valid=sameTarget(i,p)
  const canRetry=valid&&!db.active&&p.cases.some(c=>c.key===i.key)
  const links=new Map([[i.run,'首次记录']])
  if(i.latestRun!==i.run)links.set(i.latestRun,'最近复测')
  const lastAgent=db.runs.find(r=>r.id===i.lastAgentRun)
  if(lastAgent)links.set(lastAgent.id,['repair','cycle'].includes(lastAgent.mode)?'最近修复':'最近排查')
  const history=[...links].filter(([id])=>db.runs.some(r=>r.id===id)).map(([id,title])=>btn('run',title,id)).join('')
  dialog('问题详情','<h3 class="wrap">'+esc(i.title)+'</h3><small>'+esc(i.name)+' · '+date(i.created)+variantLabel(i)+(i.count?' · 最近失败 '+i.failed+'/'+i.count:'')+'</small>'+
    (valid?'':'<p class="note">原项目地址已更改或无法确认，已保留历史内容。请在工作台选择项目后重新登记。</p>')+
    (i.reviewReason?'<p class="note" id="issueWarning" role="alert">'+esc(i.reviewReason)+'</p>':'')+
    '<pre>'+esc(i.detail||i.title)+'</pre><div class="row">'+select('ip',priorities,i.priority,'紧急程度')+select('ifreq',frequencies,i.frequency,'复现')+select('is',statuses,i.state,'状态')+btn('tag','保存标注')+'</div>'+
    '<div class="actions">'+history+btn('copyIssue','复制问题')+(canRetry?btn('retryIssue',i.reviewReason?'按当前用例复测':'按原输入复测'):'')+(valid&&p.local?btn('iaudit','模型排查')+btn('ifix','排查并修复','','primary'):'')+'</div>')
}
function addForm(p={},edit=false){
  dialog(edit?'编辑项目':'接入项目','<div class="form"><label>项目名称<input id="pname" value="'+esc(p.name)+'" placeholder="留空时自动识别"></label><label>本地源码目录<span class="folderPicker"><input id="folder" value="'+esc(p.folder)+'" placeholder="例如 D:\\Projects\\my-app">'+btn('browse','浏览…')+'</span></label><label>云端检查地址<input id="url" value="'+esc(p.url)+'" placeholder="https://example.com/health"></label><label>别名或会话链接（逗号分隔）<input id="aliases" value="'+esc(p.aliases?.join('，'))+'" placeholder="日报，DailyScope，codex://threads/…"></label><p class="hint">目录和网址至少填写一项。只接入可信项目，巡检会执行选中的项目测试。云端仅发送一次不带凭据的 GET 请求，填写源码目录后可交给模型。</p></div><div class="actions">'+btn('discover','扫描目录')+btn('saveProject',edit?'保存':'接入并选择',edit?p.id:'','primary')+'</div>')
}
async function scan(){
  candidates=await api('discover')
  dialog('发现项目','<div class="hint wrap">'+esc(db.roots.join(' · '))+'</div><input id="find" aria-label="按名称或路径搜索" placeholder="按名称或路径搜索"><div class="panel" id="found"></div><div class="actions">'+btn('scanRoot','选择扫描目录')+btn('addManual','手动填写目录或网址','','primary')+'</div>')
  found()
}
function found(){
  $('found').innerHTML=candidates.map((p,i)=>JSON.stringify(p).toLowerCase().includes($('find').value.toLowerCase())?btn('choose','<div class="grow"><b>'+esc(p.name)+'</b><small>'+esc(p.folder)+'</small></div>'+pill(p.type),i,'listrow'):'').join('')||empty('manage','未找到新项目，可手动接入')
}
// Suggestions never start a task, select a project or grant write access.
function recommendedRoute(){
  const request=body().replace(/【(?:一般|紧急|低优先|必现|偶发|待确认)】|\[(?:一般|紧急|低优先|必现|偶发|待确认)\]/g,'').trim()
  if(!request||!project||matches.length>1||matches.some(p=>!p.id))return null
  const advice=LocalRouting.decide(request)
  const localOnly=!project.local
  if(localOnly&&['audit','cycle'].includes(advice.label))return {...advice,label:'',source:'cloud'}
  return {...advice,...RunnerRouting.select(advice.label,request,db.providers)}
}
function routeHint(){
  const node=$('routeHint'),hint=recommendedRoute()
  node.replaceChildren()
  if(!hint)return
  if(!hint.label){
    node.textContent=hint.source==='cloud'?'这个目标只有云端检查地址，模型排查需要本地源码。':
      hint.source==='guard'?'已识别暂停要求。不会启动新任务，正在进行的任务须单独停止。':'意图不够明确，请手选模式。'
    return
  }
  const name=hint.label==='workflow'?'工作流':modes[hint.label]
  const manual=hint.runner&&hint.runner.id!==provider
  const different=hint.label!==mode
  const next=different||manual
  const label=(hint.source==='svm'?'本机 SVM':'本机规则')+' · '+(different?'建议':'已选')+name
  node.innerHTML='<span>'+esc(label)+'</span>'+
    (hint.runner?'<span>'+esc((manual?'可用 ':'当前 ')+hint.runner.label)+'</span>':'')+
    (hint.reason?'<span>'+esc(hint.reason)+'</span>':'')+
    (next&&!(hint.wanted&&!hint.runner)?btn('routeChoice',hint.label==='workflow'?'编辑方案':different?'采用建议':'切换执行器',hint.label,'tiny'):'')
  node.title='仅切换选项，不会提交。实际执行仍需核对项目与权限。'
}
function identify(){
  const text=body()
  matches=locate(text,[...db.projects,...candidates])
  if(matches.length===1&&matches[0].id){
    if(project?.id!==matches[0].id){resetTags();focusProject(matches[0].id);draw()}
    $('match').innerHTML='已定位到 '+esc(project.name)+(mode==='suite'?' · 巡检只执行下方场景。'+btn('mode','按描述交给模型','audit','tiny'):'')
  }else if(matches.length){
    $('match').innerHTML=(matches.length>1?'请确认目标项目 ':'发现未接入的项目 ')+matches.map(p=>p.id?btn('resolve',esc(p.name),p.id,'tiny'):btn('choose',esc(p.name),candidates.indexOf(p),'tiny')).join(' ')
  }else if(text&&mode==='suite'){
    $('match').innerHTML='可按描述生成用例，也可清空输入巡检已选场景，或'+btn('mode','按描述排查','audit','tiny')
  }else $('match').textContent=text?'未识别到项目名，将使用下方选中的项目。':''
  routeHint()
}
let pending
function confirmJob(p,data){
  if(db.active)throw Error('请先等待当前任务完成')
  if(!p||!p.local)throw Error('请先在项目管理中关联本地源码')
  if(data.provider&&!db.providers.some(x=>x.id===data.provider))throw Error('原执行器已停用或移除。请重新接入，或在工作台重新选择任务范围。')
  if(data.provider){provider=data.provider;RunnerManager.refreshSelection()}
  const requested=RunnerRouting.select(data.mode,data.request,db.providers)
  const excluded=requested.excluded?.includes(provider)
  if((excluded||requested.wanted)&&!requested.runner)throw Error(requested.reason)
  if((!selectedProvider()||requested.wanted||excluded)&&requested.runner){
    provider=requested.runner.id
    RunnerManager.refreshSelection()
  }
  if(!selectedProvider())throw Error('请先在右上角选择可用的执行器或重新接入')
  const cycle=data.mode==='cycle',fix=cycle||data.mode==='repair'
  const scope=data.scope||(data.files?.length?'file':'related')
  pending={p,data,scope,scan:0,single:requested.kind==='file',file:scope==='file'?data.files?.[0]:'',selections:{[scope]:data.files}}
  const description=cycle?'先只读排查。默认在写入前询问，最多启动两个模型任务。':fix?'本轮允许写入修复。修复后会运行勾选的回归检查。':'将发起 '+data.rounds+' 次只读排查。'
  const checks=fix?'<details '+(cycle?'open':'')+'><summary>修复后复测</summary>'+p.cases.map(c=>'<label class="check"><input name="after" type="checkbox" value="'+esc(c.key)+'" '+(data.keys.includes(c.key)?'checked':'')+'>'+esc(c.title)+'</label>').join('')+'</details>':''
  dialog(cycle?'确认排查与修复范围':fix?'确认交给模型修复':'确认交给模型排查',
    '<div class="jobBody"><p><b>'+esc(p.name)+'</b> · '+data.priority+' · '+data.frequency+'</p><p class="muted wrap">'+esc(p.folder)+'</p><div class="note">'+description+' 要求和相关源码可能发送给模型，并消耗当前账户额度。'+(fix?'勾选的脚本在本机运行。测试依据变更时暂停复测，已写入的代码会保留。':'')+'</div>'+
    '<label class="taskLabel" for="task">问题描述</label><textarea id="task" spellcheck="false" rows="3" placeholder="说说哪里不对，例如打开两个文件时只识别了一个" maxlength="6000">'+esc(data.request)+'</textarea><div id="scope"></div>'+(cycle?'<label class="check review-pref"><input id="autoRepair" type="checkbox">本轮提前授权写入，发现问题后直接修复并复测</label>':'')+checks+
    '</div><div class="actions">'+btn('close','取消')+btn('confirm',cycle?'开始排查，修复前询问':fix?'确认写入并修复':'确认只读排查','','primary')+'</div>',
    '<div class="selectProvider"><label for="jobProvider">执行器</label>'+providerMenu('jobProvider')+'</div>')
  const footer=$('modal').querySelector('.actions')
  footer.classList.add('jobFooter')
  footer.prepend($('dialogError'))
  updateScope()
}
let scopeTimer
function shares(){
  return [...$('projectList').querySelectorAll('input:checked')].map(el=>el.value)
}
function revokeRepair(){
  if($('autoRepair')?.checked)$('autoRepair').click()
}
async function projectList(){
  const list=$('projectList'),confirm=document.querySelector('[data-do=confirm]')
  const info=selectedProvider(),{p,selections,single}=pending
  const scope=$('jobScope').value,related=scope==='related',previous=selections[scope]
  const ticket=++pending.scan
  const add=$('scope').querySelector('[data-do=includeFile]')
  confirm.disabled=add.disabled=true
  list.onchange=null
  list.textContent='正在本机查找相关源码…'
  try{
    const {files,limited,fallback}=previous&&related?{files:[...previous]}:
      await api('projectPreview',{project:p.id,folder:p.folder,request:$('task').value,related,single})
    if(!list.isConnected||pending.scan!==ticket)return
    if(previous)for(const name of previous)if(!files.includes(name))files.push(name)
    list.innerHTML=files.map(f=>'<label><input type="checkbox" name="share" value="'+esc(f)+'" '+(!previous||previous.includes(f)?'checked':'')+'>'+esc(f)+'</label>').join('')
    function summary(){
      const count=shares().length,max=related?4:48
      $('sourceCount').textContent=count>max?'最多勾选 '+max+' 份':'将发送 '+count+' 份源码'
      confirm.disabled=!info.ready||!count||count>max
    }
    list.onchange=()=>{
      selections[scope]=shares()
      summary()
      revokeRepair()
    }
    add.disabled=false
    summary()
    if(!files.length)list.textContent='未找到匹配源码。试试补充操作、页面名称或报错，也可以手动添加。'
    $('scopeLimit').textContent=(fallback&&files.length?'线索较少，暂列出项目入口或候选文件。':'')+(limited?'部分文件因范围或大小限制未纳入。':'')
  }catch(e){if(list.isConnected&&pending.scan===ticket)list.textContent=e.message}
}
function updateScope(){
  clearTimeout(scopeTimer)
  const info=selectedProvider(),fix=pending.data.mode!=='audit',file=info.id!=='codex'
  const cloud=info.id.endsWith('-api')
  const scope=pending.scope==='file'?'file':pending.scope==='project'&&!cloud?'project':'related'
  const multi=file&&scope!=='file',related=scope==='related'
  const selector=file?'<div class="selectProvider"><label for="jobScope">源码范围</label><select id="jobScope">'+opt('related','按描述自动定位',scope)+(cloud?'':opt('project','项目快照 · 多文件',scope))+opt('file','手动指定单文件',scope)+'</select></div>':''
  const config=cloud?'<details class="session" '+(info.ready&&!info.temporary?'':'open')+'><summary>本次会话的 API 设置</summary><p class="muted">仅覆盖当前会话，地址和推理强度沿用「接口设置」。清除会话密钥会恢复已保存的配置。</p><label>模型名称<input id="apiModel" value="'+esc(info.model)+'" spellcheck="false"></label><label>API 密钥<input type="password" id="apiSecret" autocomplete="off" spellcheck="false"></label>'+btn('config','本次使用')+(info.temporary?btn('forget','清除此密钥'):'')+'</details>':''
  const help=availability(info)
  $('scope').innerHTML='<p class="routehint">'+esc(help)+'</p>'+config+selector+(multi?
    '<p class="muted">'+(related?'无需选文件，Probe 会按描述在本机筛选。只发送勾选的源码、要求和相关日志，最多 4 份、合计 64 KiB。':'只发送勾选的源码、要求和相关日志。最多 48 份、合计 192 KiB。')+(fix?'仅在本地复现后修改，测试文件只读。':'')+'</p>'+
    '<div class="scopeHead"><b id="sourceCount"></b>'+btn('includeFile','添加源码','','flat')+btn('refreshList','重新筛选','','flat')+'</div><div id="projectList"></div><p class="muted" id="scopeLimit"></p>':file?
    '<label for="sourcePath">指定源码文件 · UTF-8，最多 64 KiB</label><div class="folderPicker"><input id="sourcePath" placeholder="项目相对路径，例如 src/main.js" value="'+esc(pending.file||'')+'">'+btn('pickSource','选择文件')+'</div><p class="muted">'+(fix?'模型只接收此文件、要求及关联日志。修复前先执行本地测试，仅当复现失败才允许精确修改此文件。':'只发送此文件、要求和随附的日志。')+'</p>':
    '<p class="muted">'+(fix?'Codex 修复时可写入整个项目工作区。':'Codex 可只读访问当前项目。')+'</p>')
  document.querySelector('[data-do=confirm]').disabled=!info.ready
  if(multi)projectList()
}
async function submit(p,data){
  if(posting)return
  posting=true
  try{
    const result=await api('start',{...data,project:p.id,folder:p.folder,url:p.url})
    dismissNotice()
    $('modal').close();await refresh();await openRun(result.id)
  }finally{posting=false;schedulePoll(300)}
}
async function start(){
  if(matches.length>1||matches.some(m=>!m.id))throw Error('请先在输入框下方确认项目')
  const request=body()
  if(request&&LocalRouting.blocksStart(request,mode))throw Error('要求包含暂停或仅预览指令，未执行。可在工作流中编辑草稿。')
  const data={mode,request,priority:$('priority').value,frequency:$('frequency').value,keys:selected,rounds,vary,stopOnFailure}
  if(mode==='manual'){
    if(!request)throw Error('请描述问题')
    await api('issue',{...data,project:project.id,title:request.split('\n')[0],detail:request})
    $('request').value='';resetTags();identify();await refresh();view='issue';filter={};draw()
  }else if(mode==='audit'||mode==='cycle'){
    if(mode==='cycle'&&LocalRouting.blocksWrite(request))throw Error('要求包含只读或暂停指令，请先核对或选择只读排查。')
    if(mode==='cycle')Object.assign(data,{rounds:1,vary:false})
    if(!request)throw Error('请填写要排查的问题')
    confirmJob(project,data)
  }else{
    if(request&&!matches.length)throw Error('未匹配到项目。自定义要求请选模型排查，或清空输入后直接巡检。')
    await submit(project,data)
  }
}
function choose(id){
  dismissNotice()
  if(id!==project?.id)resetTags()
  focusProject(id);matches=[];$('match').textContent='已选择 '+project.name
  if(view!=='home'){$('request').value='';resetTags();mode='suite';rounds=repeatByMode.suite}
  else if(mode==='suite')$('request').value=''
  view='home';draw()
}
function handoff(source,fix){
  const i=source?issue:null,r=current,c=!i?r.items[index]:null
  const p=get(i?.project||r.project)
  if(!sameTarget(i||r,p))throw Error('项目地址已变更，请重新选择')
  const request=i?handoffText(issueRequest(i)):ticketText(r,c)
  const key=i?i.key:c.key
  const keys=p.cases.some(k=>k.key===key)?[key]:p.cases.filter(k=>k.kind!=='http'&&k.kind!=='npm').map(k=>k.key)
  confirmJob(p,{mode:fix?'repair':'audit',request,rounds:1,keys,priority:(i||r).priority,frequency:(i||r).frequency,issue:i?.id||r?.issue,variant:(i||c).variant,sourceRun:i?undefined:r.id})
}
async function copy(text){
  await api('copy',{text})
  if($('modal').open)$('dialogError').textContent='已复制'
  else notice('已复制到剪贴板')
}
async function handle(op,id){
  if(op==='generateCases')return editCases()
  if(op==='runners')return Connections.open(true)
  if(op==='connections')return Connections.open(!$('modal').open&&!provider.endsWith('-api'))
  if(op==='preferences'||op==='changelog')return DesktopShell.action(op)
  if(op==='decide')return answerReview(id)
  if(op==='nav'){if(['home','manage'].includes(id))await refresh();view=id;filter={};draw()}
  if(op==='pick'||op==='resolve'){await refresh();choose(id)}
  if(op==='roundSettings')return editRounds()
  if(op==='setLimit')return saveRounds()
  if(op==='resetLimit'){$('maxRounds').value=RoundLimits.normal;$('maxRounds').oninput();return}
  if(op==='routeChoice'){
    const hint=recommendedRoute()
    if(!hint?.label||hint.label!==id||!project)return routeHint()
    dismissNotice()
    if(hint.runner)provider=hint.runner.id
    mode=id==='workflow'?'suite':id
    rounds=repeatByMode[mode]||1;view='home';draw();identify()
    if(id==='workflow'){editFlow();$('flowPrompt').value=body().slice(0,1200)}
    else $('request').focus()
    return
  }
  if(op==='mode'){
    dismissNotice()
    if(!project)return addForm()
    if(view==='issue'&&id==='manual'){
      if(get(filter.filterProject))focusProject(filter.filterProject)
      $('request').value='';resetTags()
    }
    mode=id;rounds=repeatByMode[mode]||1;view='home';draw();identify();$('request').focus()}
  if(op==='all'){selected=selected.length===project.cases.length?[]:project.cases.map(c=>c.key);scenario()}
  if(op==='add'||op==='addManual')addForm()
  if(op==='edit')addForm(get(id),true)
  if(op==='browse'){const f=await api('browse');if(f)$('folder').value=f}
  if(op==='scanRoot'&&await api('scanRoot')){await refresh();await scan()}
  if(op==='discover'){if(db.roots.length)await scan();else if(await api('scanRoot')){await refresh();await scan()}}
  if(op==='choose')addForm(candidates[Number(id)])
  if(op==='close')$('modal').close()
  if(op==='saveProject'){
    const result=await api('project',{id,name:$('pname').value,aliases:$('aliases').value,folder:$('folder').value,url:$('url').value})
    $('modal').close();await refresh();candidates=await api('discover');choose(result.id)
  }
  if(op==='start')await start()
  if(op==='run'){$('modal').close();await openRun(id)}
  if(op==='stop'){await api('stop',{id});notice('正在停止本次任务')}
  if(op==='issue')await openIssue(id)
  if(op==='item'){following=false;index=Number(id);report()}
  if(op==='copy')await copy([current.name,current.folder||current.url,current.priority,current.frequency,current.request,current.verification?.message||'',...current.items.map(c=>'第 '+c.round+' 轮 · '+states[c.status]+' · '+c.title+'\n'+(c.command||'')+'\n'+c.output)].join('\n\n'))
  if(op==='copyIssue')await copy([issue.name,issue.title,issue.frequency,issue.priority,issue.detail].join('\n'))
  if(op==='tag'){
    await api('tag',{id:issue.id,priority:$('ip').value,frequency:$('ifreq').value,state:$('is').value})
    $('modal').close();await refresh();draw()
  }
  if(['agent','repair','iaudit','ifix'].includes(op))handoff(op.startsWith('i'),['repair','ifix'].includes(op))
  if(op==='config'||op==='forget'){
    const id=provider
    if($('sourcePath'))pending.file=$('sourcePath').value
    const info=await api('configure',{id,model:$('apiModel').value,key:op==='forget'?null:$('apiSecret').value})
    if($('autoRepair')){$('autoRepair').checked=false;$('autoRepair').dispatchEvent(new Event('input',{bubbles:true}))}
    Connections.invalidate(id)
    db.providers=db.providers.map(x=>x.id===id?info:x)
    if($('provider'))$('provider').innerHTML=infoOptions()
    $('jobProvider').innerHTML=infoOptions()
    updateScope()
    if(info.temporary)$('task').focus()
    $('dialogError').textContent=''
    if(view==='home'&&project)scenario()
  }
  if(op==='refreshList'){
    if($('autoRepair')?.checked)$('autoRepair').click()
    delete pending.selections[$('jobScope').value]
    clearTimeout(scopeTimer)
    projectList()
    return
  }
  if(op==='includeFile'){
    const list=$('projectList')
    const chosen=await api('pickSource',{project:pending.p.id,multi:true})
    if(!chosen||!list.isConnected||!$('modal').open)return
    let item=[...list.querySelectorAll('input')].find(t=>t.value===chosen)
    if(!item){
      if(!list.childElementCount)list.replaceChildren()
      list.insertAdjacentHTML('beforeend','<label><input type="checkbox" name="share" value="'+esc(chosen)+'">'+esc(chosen)+'</label>')
      item=list.lastElementChild.querySelector('input')
    }
    item.checked=true
    item.scrollIntoView({block:'nearest'})
    list.dispatchEvent(new Event('change'))
    $('scopeLimit').textContent='已添加指定源码，请核对勾选范围。'
    return
  }
  if(op==='pickSource'){
    const chosen=await api('pickSource',{project:pending.p.id})
    if(chosen&&$('sourcePath')){$('sourcePath').value=chosen;revokeRepair();$('dialogError').textContent=''}
  }
  if(op==='confirm'){
    const {p,data}=pending
    if(provider!==$('jobProvider').value)throw Error('执行器已改变，请重新确认。')
    RunnerRouting.checkChoice($('task').value,provider)
    const keys=Array.from(document.querySelectorAll('input[name=after]:checked'),el=>el.value)
    if($('apiSecret')?.value)throw Error('请先点击「本次使用」或清空未应用的密钥。')
    if($('apiModel')&&$('apiModel').value.trim()!==selectedProvider().model)throw Error('模型名称尚未应用。请填写密钥并点击「本次使用」，或还原模型名称。')
    if(data.mode==='cycle'&&!keys.length)throw Error('请至少选择一项回归测试。')
    const scope=provider==='codex'?'workspace':$('jobScope')?.value||'file'
    const files=scope==='workspace'?[]:scope!=='file'?shares():[$('sourcePath').value.trim()]
    if(['project','related'].includes(scope)&&!files.length)throw Error('请先勾选项目源码')
    if(files.length&&!files[0])throw Error('请指定文件，或将源码范围改为「按描述自动定位」。')
    await submit(p,{...data,provider,files,scope,request:$('task').value,keys,authorizeRepair:data.mode==='cycle'&&$('autoRepair').checked,confirm:p.id})
  }
  if(op==='retryIssue'){
    const p=get(issue.project)
    if(!sameTarget(issue,p))throw Error('项目地址已变更，请重新选择')
    await submit(p,{mode:'suite',issue:issue.id,keys:[issue.key],variant:issue.variant,priority:issue.priority})
  }
  if(op==='again'||op==='retry'){
    const r=current,p=get(r.project),c=r.items[index]
    if(r.folder!==p.folder||r.url!==p.url)throw Error('项目地址已变更，请在工作台重新选择')
    const data={mode:r.mode,provider:r.provider,scope:r.scope,files:r.files,sourceRun:r.id,issue:r.issue,variant:r.rounds===1?Math.max(...r.items.map(x=>x.variant||1)):undefined,keys:[...new Set(r.items.filter(x=>x.kind!=='agent').map(x=>x.key))],rounds:r.rounds,vary:r.vary,stopOnFailure:r.stopOnFailure,request:r.request,priority:r.priority,frequency:r.frequency}
    if(op==='retry')Object.assign(data,{mode:'suite',rounds:1,keys:[c.key],variant:c.variant,vary:false,frequency:'待确认'})
    if(data.mode==='suite')await submit(p,data)
    else confirmJob(p,data)
  }
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-do]')
  if(!el)return
  const op=el.dataset.do
  if(op==='workflow')return editFlow()
  if(op.startsWith('flow'))return flowAction(op,el).catch(err=>notice(err.message))
  handle(op,el.dataset.id).catch(err=>notice(err.message))
})
document.addEventListener('change',e=>{
  const t=e.target
  if(t.id==='flowProvider')Connections.updateFlow()
  if(t.id==='provider'){
    provider=t.value
    RunnerManager.refreshSelection()
  }
  if(t.id==='jobScope'||t.id==='jobProvider'){
    if($('jobScope'))pending.scope=$('jobScope').value
    if($('sourcePath'))pending.file=$('sourcePath').value
    if(t.id==='jobProvider')provider=t.value
    RunnerManager.refreshSelection()
    if($('autoRepair')){$('autoRepair').checked=false;$('autoRepair').dispatchEvent(new Event('input',{bubbles:true}))}
    updateScope()
    if(t.id==='jobProvider'){
      // The chooser stays visible while the list scrolls. Show the new scope after a switch.
      const body=$('modal').querySelector('.jobBody'),area=$('scope')
      const edges=body.getBoundingClientRect(),top=area.getBoundingClientRect().top
      if(top<edges.top||top>edges.bottom-70)body.scrollTop+=top-edges.top-12
    }
    $('dialogError').textContent=''
    if(view==='home'&&project){scenario();routeHint()}
  }
  if(['priority','frequency'].includes(t.id))delete automaticTags[t.id]
  if(t.id==='target')choose(t.value)
  if(t.id==='rounds'){rounds=Number(t.value);repeatByMode[mode]=rounds;scenario()}
  if(t.id==='vary'){vary=t.checked;scenario()}
  if(t.hasAttribute('data-key')){
    selected=Array.from($('scenario').querySelectorAll('[data-key]:checked'),n=>n.dataset.key)
    if(mode==='suite'){
      $('scenario').querySelector('h3 small').textContent=selected.length+' / '+project.cases.length
      $('scenario').querySelector('.options small').textContent=selected.length*rounds+' 项检查'
      $('scenario').querySelector('[data-do=all]').textContent=selected.length===project.cases.length?'清空':'全选'
    }else scenario()
  }
  if(t.id.startsWith('filter')){filter[t.id]=t.value;listing()}
})
document.addEventListener('input',e=>{
  const t=e.target
  if(t.id==='autoRepair')document.querySelector('[data-do=confirm]').textContent=t.checked?'确认排查并授权写入':'开始排查，修复前询问'
  if(t.id==='task'||t.id==='sourcePath'){
    revokeRepair()
    $('dialogError').textContent=''
    if(t.id==='task'&&$('jobScope')?.value==='related'){
      if(pending.selections.related){
        $('scopeLimit').textContent='已保留你的选择。需要按新描述匹配时，点击「重新筛选」。'
      }else{
        const list=$('projectList')
        pending.single=RunnerRouting.select(pending.data.mode,t.value,db.providers).kind==='file'
        pending.scan++
        list.textContent='正在更新推荐…'
        document.querySelector('[data-do=confirm]').disabled=true
        $('scope').querySelector('[data-do=includeFile]').disabled=true
        clearTimeout(scopeTimer)
        scopeTimer=setTimeout(()=>{if(list.isConnected&&$('modal').open)projectList()},400)
      }
    }
  }
  if(t.id==='reviewNote')reviewDrafts.set($('reviewCard').dataset.ticket,t.value)
  if(t.id==='request'){
    dismissNotice()
    const tag=values=>values.find(v=>body().includes('【'+v+'】')||body().includes('['+v+']'))
    identify()
    for(const [id,values] of [['priority',priorities],['frequency',frequencies]]){
      const found=tag(values)
      if(found){
        automaticTags[id]??=$(id).value
        $(id).value=found
      }else if(id in automaticTags){
        $(id).value=automaticTags[id]
        delete automaticTags[id]
      }
    }
  }
  if(t.id==='search'){filter.search=t.value;listing()}
  if(t.id==='find')found()
})
document.addEventListener('keydown',e=>{
  if(e.target.id==='reviewNote'&&e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){
    e.preventDefault();if(!e.repeat)answerReview('custom').catch(err=>notice(err.message))
  }
})
let pollTimer,polling=false,pollPending=false
// A completion event can arrive while start/review is awaiting IPC. Keep one
// wake-up and never let an older response replace it with the idle timer.
function watchedRun(){
  return db?.active||(view==='report'&&current?.status==='running'?current.id:null)
}
function schedulePoll(delay){
  if(posting||polling){pollPending=true;return}
  clearTimeout(pollTimer)
  pollTimer=setTimeout(poll,pollPending?20:delay)
  pollPending=false
}
async function poll(){
  if(posting||polling){pollPending=true;return}
  polling=true
  try{
    const active=watchedRun()
    if(active){
      if(view==='report'&&current.id===active){
        const id=current.id,res=await api('run',{id})
        if(view==='report'&&id===current.id){
          // Polling must not replace the input, focus, selection or expanded evidence.
          const same=res.question&&$('reviewCard')?.dataset.ticket===res.question.id
          if(current.question&&!res.question)reviewDrafts.delete(current.question.id)
          current=res
          db.pendingReview=!!res.question
          if(!same)report()
        }
        if(res.status!=='running'){await refresh();draw()}
      }else{await refresh();draw()}
    }else{
      const r=await api('ping')
      if(r.id){await refresh();draw()}
    }
    $('health').textContent='本地工作区'
  }catch{$('health').textContent='连接中断，请重启'}
  finally{
    polling=false
    schedulePoll(watchedRun()?700:8000)
  }
}
$('wave').innerHTML='<svg viewBox="0 0 580 180" preserveAspectRatio="none">'+Array.from({length:34},(_,i)=>'<path d="M0 '+(125+i)+' C155 '+(160-i*1.8)+' 184 '+(15+i*4)+' 322 '+(75+i*1.5)+' S474 '+(-34+i*3)+' 625 '+(4+i*1.4)+'" fill="none" stroke="#696be8" stroke-width="1.1" opacity="'+(0.05+i/130)+'"/>').join('')+'</svg>'
// Keep the exit prompt independent of refreshes and any open edit/approval form.
window.probe.onConfirmClose(({ticket,done})=>{
  const existing=$('exitPrompt')
  if(existing?.dataset.ticket===ticket){
    if(done){existing.close();existing.remove()}
    return
  }
  if(done)return
  if(existing){existing.close();existing.remove()}
  dismissNotice()
  const box=document.createElement('dialog')
  box.id='exitPrompt'
  box.dataset.ticket=ticket
  box.setAttribute('role','alertdialog')
  box.setAttribute('aria-labelledby','exitTitle')
  box.setAttribute('aria-describedby','exitHint')
  box.innerHTML='<div class="spread"><h2 id="exitTitle">当前任务仍在运行</h2></div>'+
    '<p id="exitHint">停止后，未完成的检查将标记为「已停止」。已写入的文件会保留。</p>'+
    '<div class="actions"><button id="exitStop" class="danger">停止并退出</button>'+
    '<button id="exitKeep" class="primary" autofocus>继续运行</button></div>'
  let answered=false
  async function reply(choice){
    if(answered)return
    answered=true
    try{
      await api('closeAnswer',{ticket,choice})
    }catch(err){
      if(box.isConnected)notice(err.message)
    }finally{
      if(box.isConnected){box.close();box.remove()}
    }
  }
  box.addEventListener('cancel',e=>{e.preventDefault();reply('continue')})
  box.querySelector('#exitKeep').onclick=()=>reply('continue')
  box.querySelector('#exitStop').onclick=()=>reply('stop')
  document.body.append(box)
  box.showModal()
  $('exitKeep').focus({preventScroll:true})
})
async function init(){
  $('modal').addEventListener('close',()=>{
    if($('modal').open)return
    discardProposal()
    if($('apiSecret'))$('apiSecret').value=''
    pending=null
  })
  await refresh()
  provider=db.defaultProvider
  DesktopShell.init()
  draw();poll()
  window.probe.onUpdated(()=>{
    if(posting||watchedRun())schedulePoll(20)
  })
  candidates=await api('discover')
  if(body())identify()
}
init().catch(e=>notice(e.message))
