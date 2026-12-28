'use strict'
// Keep drafts in the modal. Planning, creating a file and running it have separate actions.
function editCases(){
  if(!project||matches.length>1||matches.some(m=>!m.id))throw Error('请先在工作台确认项目')
  const target=flowAddress(),canWrite=project.local&&!!target.folder
  dialog('生成用例',
    '<section id="caseBook"><p class="muted wrap">'+esc(project.name)+' · 本地生成，无需选择源码</p>'+
    '<label>遇到了什么问题？<textarea id="caseProblem" spellcheck="false" rows="2" maxlength="3000" placeholder="例如，快速点两次提交后，出现两条相同记录"></textarea></label>'+
    '<label>预期结果（选填）<input id="caseGoal" maxlength="600" placeholder="例如，提交成功，只产生一条记录"></label>'+
    '<div class="caseLine">'+btn('casePlan','生成复现步骤','','primary')+'<span class="muted" id="caseStatus" role="status">生成后可复制，或带到自动修复</span></div>'+
    '<div id="caseList" hidden></div>'+
    (canWrite?'<details id="caseCode"><summary>从输入和预期值生成 Node.js 测试</summary>'+
      '<p class="muted">适用于项目中导出的函数。预览只读取源码，不运行程序。请使用虚构样例。</p>'+
      '<div class="caseFields"><label>模块相对路径<input id="caseFile" placeholder="src/total.cjs" maxlength="240"></label>'+
      '<label>函数名（默认导出留空）<input id="caseName" placeholder="total" maxlength="78"></label></div>'+
      '<label>样例数组<textarea id="caseExamples" rows="3" maxlength="16384" spellcheck="false" placeholder="'+esc('[{"args":[2,3],"expected":5}]')+'"></textarea></label>'+
      '<label>额外测试依据（选填）<textarea id="caseEvidence" rows="2" maxlength="16384" spellcheck="false" placeholder="tests/fixture.json"></textarea></label>'+
      '<p class="muted">动态加载的驱动、夹具等每行填写一个项目相对路径。不要填写待修源码或每次运行生成的输出。</p>'+
      btn('casePreview','预览测试代码')+'<div id="caseSource" hidden></div></details>':'')+
    '<p id="caseMessage" role="alert"></p></section>'+
    '<div class="actions">'+btn('close','关闭')+btn('caseCopy','复制步骤','','','disabled')+
      (canWrite?btn('caseUse','带入自动修复','','primary','disabled'):'')+'</div>')
  const book=$('caseBook'),problem=$('caseProblem'),status=$('caseStatus'),source=$('caseSource')
  const button=op=>$('modal').querySelector('[data-do="'+op+'"]')
  const alive=()=>book.isConnected&&$('modal').open&&sameTarget(target,project)
  let spec,preview,created,rev=0,busy=false
  const toggle=on=>{
    button('caseCopy').disabled=!on
    if(canWrite)button('caseUse').disabled=!on
  }
  const payload=()=>({file:$('caseFile').value,name:$('caseName').value,evidenceFiles:$('caseEvidence').value.split(/\r?\n/).map(f=>f.trim()).filter(Boolean),examples:$('caseExamples').value})
  const reveal=el=>el.scrollIntoView({block:'nearest'})
  function reset(){
    rev++
    $('caseMessage').textContent=''
    if(this===problem||this===$('caseGoal')){
      spec=null;toggle(false)
      $('caseList').hidden=true
      status.textContent='生成后可复制，或带到自动修复'
    }else if(!created){
      preview=null;source.hidden=true;source.replaceChildren()
    }
  }
  async function act(op){
    if(!alive()||busy)return
    const current=rev
    busy=true
    const trigger=button(op)
    trigger.disabled=true
    $('dialogError').textContent=''
    $('caseMessage').textContent=''
    try{
      if(op==='casePlan'){
        const result=await api('casePlan',{...target,request:problem.value,expectation:$('caseGoal').value})
        if(!alive()||current!==rev)return
        spec=result
        const list=$('caseList')
        list.innerHTML=result.cases.map(c=>'<article><b>'+esc(c.name)+'</b><div><small class="muted">'+esc(c.origin)+'</small><br>'+esc(c.steps)+'<p>预期 · '+esc(c.expect)+'</p></div></article>').join('')
        list.innerHTML+='<p class="muted">'+esc(result.review)+'</p>'
        list.hidden=false
        status.textContent=result.topic+' · 3 条手动用例，尚未运行'
        toggle(true);reveal(list)
      }
      if(op==='caseCopy'&&spec)await copy(spec.brief)
      if(op==='caseUse'&&spec){
        if(body()&&!spec.brief.startsWith(body()+'\n')&&body()!==problem.value.trim()){
          const draft=body()+'\n\n'+spec.brief
          if(draft.length>6000)throw Error('已有草稿较长，请复制步骤后自行合并')
          $('request').value=draft
        }else $('request').value=spec.brief
        mode='cycle';rounds=1;vary=false;view='home'
        if(created)selected=[created.key]
        $('modal').close();draw()
        matches=[];$('match').textContent='已带入 '+project.name+' · 请核对复测范围，尚未执行'
        routeHint();$('request').focus()
      }
      if(op==='casePreview'){
        const result=await api('casePreview',{...target,...payload()})
        if(!alive()||current!==rev)return
        preview=result
        source.innerHTML='<p class="wrap">'+esc(target.folder)+' / <b>'+esc(result.filename)+'</b></p>'+
          '<p class="wrap">验收依据 · 测试入口'+(result.evidenceFiles.length?'、'+result.evidenceFiles.map(f=>esc(f)).join('、'):'')+'</p>'+
          '<pre tabindex="0">'+esc(result.source)+'</pre><p class="muted">将新建 1 个测试文件，共 '+result.count+' 条样例。不会覆盖原文件，也不会自动运行。</p>'+
          btn('caseAdd','确认新建测试文件','','primary')
        source.hidden=false;reveal(source)
      }
      if(op==='caseAdd'&&preview&&!created){
        const fields=book.querySelectorAll('#caseCode input,#caseCode textarea')
        fields.forEach(el=>el.disabled=true)
        try{
          created=await api('caseAdd',{...target,...payload(),hash:preview.hash,confirm:target.project})
        }finally{if(!created)fields.forEach(el=>el.disabled=false)}
        await refresh()
        if(!alive()){if(!$('modal').open)draw();return}
        if(!project.cases.some(c=>c.key===created.key))throw Error('文件已创建，请刷新项目检查场景')
        selected=[created.key]
        draw()
        button('casePreview').hidden=true
        source.innerHTML='<p class="wrap">已新建 '+esc(created.filename)+'，已选中这一项。运行将执行本地项目代码。</p>'+btn('caseRun','仅运行新用例','','primary')
        reveal(source)
      }
      if(op==='caseRun'&&created)await submit(project,{mode:'suite',keys:[created.key],rounds:1,priority:$('priority').value,frequency:$('frequency').value})
    }catch(e){
      if(alive()){
        const error=$('caseMessage')
        error.textContent=e.message;reveal(error)
      }else notice(e.message)
    }finally{
      busy=false
      if(trigger.isConnected)trigger.disabled=(op==='caseUse'||op==='caseCopy')&&!spec
    }
  }
  book.querySelectorAll('input,textarea').forEach(el=>el.oninput=reset)
  $('modal').querySelectorAll('[data-do^="case"]').forEach(el=>el.onclick=()=>act(el.dataset.do))
  if(source)source.onclick=e=>{
    const op=e.target.closest('[data-do]')?.dataset.do
    if(op)act(op)
  }
  problem.value=body()
  problem.focus()
  if(problem.value.trim()&&problem.value.length<=3000)act('casePlan')
}