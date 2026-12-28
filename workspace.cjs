'use strict'
const fs=require('node:fs'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const providers=require('./providers.cjs')
const catalog=require('./catalog.cjs')
const limits=require('./web/limits.js')
const workflow=require('./workflow.cjs')
const {RepairReview}=require('./repair-review.cjs')
const {local,clean,clip,plan,execute,classify,priorities,frequencies,executable,chromium}=require('./engine.cjs')
function check(ok,message){if(!ok)throw Error(message)}
function createApp(root=local,notify=()=>{}){
  fs.mkdirSync(root,{recursive:true})
  const file=path.join(root,'workspace.json')
  const db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{projects:[],roots:[],runs:[],issues:[]}
  try{db.maxRounds=limits.limit(db.maxRounds)}catch{db.maxRounds=limits.normal}
  db.roots??=[]
  db.workflows??=[]
  let drafting
  const describeCached=catalog.createDescribeCache()
  const review=new RepairReview()
  let active=null,controller=null
  function save(){
    fs.writeFileSync(file+'.tmp',JSON.stringify(db))
    fs.renameSync(file+'.tmp',file)
    notify(active?.id)
  }
  for(const run of db.runs)if(run.status==='running'){
    if(run.question){delete run.question;run.review={choice:'interrupted',at:Date.now()}}
    run.status='stopped';run.end=Date.now()
    for(const c of run.items)if(['queued','running'].includes(c.status))c.status='stopped'
  }
  // v0.1.0 tickets did not store an address. Only inherit one from an actual run.
  for(const issue of db.issues){
    if(issue.folder!==undefined)continue
    const r=db.runs.find(r=>r.id===issue.run&&r.project===issue.project)
    if(r){issue.folder=r.folder;issue.url=r.url}
  }
  if(!fs.existsSync(file)||db.runs.some(r=>r.review?.choice==='interrupted'))save()
  const sameTarget=(snapshot,p)=>snapshot.project===p.id&&snapshot.folder===p.folder&&snapshot.url===p.url
  const find=(list,id)=>{const x=list.find(i=>i.id===id);check(x,'找不到记录');return x}
  function addIssue(p,values){
    const {frequency='待确认',priority='一般'}=values
    check(frequencies.includes(frequency)&&priorities.includes(priority),'无效标签')
    const title=clean(String(values.title||'').trim()).slice(0,140).replace(/[\uD800-\uDBFF]$/,'')
    check(title,'请填写问题描述')
    const detail=clip(clean(values.detail||''),8000)
    const issue={id:randomUUID(),project:p.id,name:p.name,folder:p.folder,url:p.url,title,detail,frequency,priority,created:Date.now(),state:'待处理'}
    db.issues.unshift(issue)
    return issue
  }
  function collect(run){
    const project={id:run.project,name:run.name,folder:run.folder,url:run.url}
    let linked=db.issues.find(i=>i.id===run.issue)
    if(run.mode==='cycle'&&run.items[0].status==='found'&&!linked){
      const audit=run.items[0]
      linked=addIssue(project,{title:run.request.split('\n')[0],detail:[run.request,audit.output].join('\n\n'),frequency:run.frequency,priority:run.priority})
      Object.assign(linked,{run:run.id,lastAgentRun:run.id,key:'audit',variant:audit.variant})
      run.issue=linked.id
    }
    if(linked&&run.review?.note){
      linked.detail=clip('用户补充（尚未执行）\n'+run.review.note+'\n\n'+linked.detail,8000)
    }
    function checkOriginal(issue,items){
      if(!issue?.key||['audit','repair'].includes(issue.key))return true
      const match=items.find(c=>c.key===issue.key&&(c.variant||1)===(issue.variant||1))
      let why=''
      if(!match)why='本次未包含原失败场景，不能据此验收。'
      else if(match.proof!==undefined&&(!issue.proof||match.proof!==issue.proof))
        why=issue.proof?'用例、驱动、夹具或测试配置已变化，当前结果不能证明原问题已修复，请人工核对。':'原记录没有可比的用例摘要，请人工核对。'
      if(!why){delete issue.reviewReason;return true}
      issue.reviewReason=why
      run.reviewReason=why
      return false
    }
    const repair=(run.mode==='repair'||run.mode==='cycle'&&run.items[0].status==='found')&&linked
    if(linked&&run.verification?.blocked){
      linked.detail=clip(clean(run.verification.message)+'\n\n'+linked.detail,8000)
    }
    if(repair&&repair.state!=='已关闭'){
      const agent=run.items.find(c=>c.key==='repair')
      const checks=run.items.filter(c=>c.kind!=='agent')
      const ready=!run.verification?.blocked&&run.status==='done'&&agent?.status==='changed'&&checks.length>0&&checks.every(c=>c.status==='pass')&&checkOriginal(repair,checks)
      repair.state=ready?'待验证':'待处理'
    }
    for(const c of run.items){
      if(!c.evidenceError&&!(run.verification?.blocked&&['test','node','npm','python','go','cargo'].includes(c.kind)))continue
      const existing=db.issues.find(i=>i.state!=='已关闭'&&sameTarget(i,project)&&i.key===c.key&&(i.variant||1)===(c.variant||1))
      if(existing){
        existing.state='待处理'
        existing.latestRun=run.id
        existing.reviewReason=run.reviewReason=c.evidenceError||run.verification.message
      }
    }
    if(run.verification?.blocked)return
    const groups=new Map()
    for(const c of run.items){
      if(c.kind==='agent'&&linked){
        if(!repair&&c.status==='fail'&&linked.state!=='已关闭')linked.state='待处理'
        continue
      }
      if(!['pass','fail'].includes(c.status))continue
      // Only identical inputs can confirm or clear a previous failure.
      const k=JSON.stringify([c.key,c.variant])
      if(!groups.has(k))groups.set(k,[])
      groups.get(k).push(c)
    }
    for(const group of groups.values()){
      const c=group.find(c=>c.status==='fail')||group[0]
      const agent=c.kind==='agent'
      const stats=classify(group)
      const match=i=>i.key===c.key&&(i.variant||1)===c.variant
      let issue
      if(!agent)issue=db.issues.find(i=>i.state!=='已关闭'&&sameTarget(i,project)&&match(i))
      if(!issue&&!stats.failed)continue
      if(!stats.failed&&(run.status!=='done'||run.items.some(i=>match(i)&&i.status!=='pass')))continue
      const frequency=run.frequency==='待确认'?stats.frequency:run.frequency
      if(!issue){
        issue=addIssue(project,{frequency,priority:run.priority,title:agent?run.request:c.title,
          detail:[run.request,c.command,c.output].filter(Boolean).join('\n\n')})
        Object.assign(issue,{run:run.id,key:c.key,variant:c.variant,manual:run.frequency!=='待确认'})
      }else if(!issue.manual&&stats.failed){
        issue.frequency=frequency
        if(run.frequency!=='待确认')issue.manual=true
        if(run.priority==='紧急')issue.priority='紧急'
      }
      if(stats.failed&&issue.run===run.id&&!issue.proof&&c.proof)issue.proof=c.proof
      if(issue.run!==run.id&&!checkOriginal(issue,group)){
        issue.latestRun=run.id
        issue.state='待处理'
        continue
      }
      if(stats.failed)delete issue.reviewReason
      Object.assign(issue,{latestRun:run.id,count:stats.count,failed:stats.failed,vary:run.vary})
      // A matching case contributes stats, but cannot decide the whole repair.
      if(issue!==repair)issue.state=stats.failed?'待处理':'待验证'
    }
  }
  const summary=({items,...r})=>({...r,items:items.map(({output,...c})=>c)})
  // Executable discovery walks PATH. Refresh on a short TTL, always re-check at launch.
  let cli=new Map(),expires=0
  // Absence of a policy is the legacy seven-provider workspace.
  function status(id){
    check(providers.ids.includes(id),'未知执行器')
    const value=db.runnerPolicy?.[id]
    return value===undefined||value==='enabled'?'enabled':value==='paused'?'paused':'removed'
  }
  function requireRunner(id){
    check(status(id)==='enabled','执行器已停用或移除，请在执行器管理中重新接入')
  }
  function defaultRunner(){
    const id=db.defaultProvider??'codex'
    return providers.ids.includes(id)&&status(id)==='enabled'?id:''
  }
  function changeRunner(data){
    check(!drafting&&!active,'任务或工作流正在运行，请先完成或停止')
    const {id,from,to}=data||{}
    check(status(id)===from,'执行器状态已变化，请刷新')
    check(({enabled:['paused','removed'],paused:['enabled','removed'],removed:['enabled']})[from].includes(to),'无效的执行器操作')
    const previous={cliPaths:db.cliPaths,runnerPolicy:db.runnerPolicy,defaultProvider:db.defaultProvider}
    if(to!=='enabled'&&defaultRunner()===id)db.defaultProvider=''
    db.runnerPolicy={...db.runnerPolicy,[id]:to}
    if(to==='enabled')delete db.runnerPolicy[id]
    if(to==='removed'){db.cliPaths={...db.cliPaths};delete db.cliPaths[id]}
    try{save()}catch(e){Object.assign(db,previous);throw e}
    expires=0
    return {id,status:to}
  }
  function state(){
    if(Date.now()>=expires){
      cli=new Map(providers.ids.filter(id=>!id.endsWith('-api')&&status(id)==='enabled').map(id=>[id,providers.describe(id,executable,db.cliPaths?.[id])]))
      expires=Date.now()+30000
    }
    const runners=providers.ids.map(id=>{
      const condition=status(id)
      if(condition!=='enabled')return {id,label:providers.label(id),status:condition,ready:false}
      return {...(cli.get(id)||providers.describe(id,executable,db.cliPaths?.[id])),status:condition}
    })
    const options=runners.filter(p=>p.status==='enabled')
    return {defaultProvider:defaultRunner(),maxRounds:db.maxRounds,providers:options,runners,workflows:db.workflows,projects:db.projects.map(describeCached),runs:db.runs.map(summary),issues:db.issues.map(({detail,...i})=>i),
      active:active?.id,pendingReview:!!active?.question,roots:db.roots,codex:options.some(p=>p.id==='codex'&&p.ready),browser:!!chromium()}
  }
  function action(route,data){
    if(route==='state')return state()
    if(route==='rescanRunners'){expires=0;return state()}
    if(route==='runnerPolicy')return changeRunner(data)
    if(route==='runnerPath'){
      check(!active&&!drafting,'请等待当前任务结束')
      const id=data?.id
      requireRunner(id)
      const file=providers.validatePath(id,data.path,executable)
      const old=db.cliPaths
      db.cliPaths={...old,[id]:file}
      if(!file)delete db.cliPaths[id]
      try{save()}catch(e){db.cliPaths=old;throw e}
      expires=0
      return {id,custom:file}
    }
    if(route==='preferences'||route==='roundLimit'){
      check(!drafting&&!active,'任务或工作流正在运行，请完成后再调整上限')
      check(data?.maxRounds!==undefined,'缺少轮数上限')
      const maxRounds=limits.limit(data.maxRounds)
      const previous={maxRounds:db.maxRounds,defaultProvider:db.defaultProvider}
      if(route==='preferences'){
        if(data.defaultProvider!=='')requireRunner(data.defaultProvider)
        db.defaultProvider=data.defaultProvider
      }
      db.maxRounds=maxRounds
      try{save()}catch(e){Object.assign(db,previous);throw e}
      return {maxRounds:db.maxRounds}
    }
    if(route==='cancelFlow'){drafting?.abort();return {}}
    if(route==='ping')return {id:active?.id}
    if(route==='root'){
      if(!path.isAbsolute(data.folder)||!fs.statSync(data.folder).isDirectory())throw Error('无效目录')
      if(!db.roots.includes(data.folder))db.roots.push(data.folder)
      save();return {}
    }
    if(route==='discover')return catalog.discover(db.roots).filter(x=>!db.projects.some(p=>p.folder.toLowerCase()===x.folder.toLowerCase()))
    if(route==='run')return find(db.runs,data.id)
    if(route==='detail')return find(db.issues,data.id)
    if(route==='review')return review.respond(active,data,clean)
    if(route==='stop'){
      check(active&&active.id===data.id,'该任务已结束')
      controller.abort()
      return {}
    }
    if(route==='project'){
      check(!active,'请等当前任务结束后再修改项目')
      const p=catalog.project(data)
      check(!db.projects.some(t=>t.id!==data.id&&(p.folder&&p.folder.toLowerCase()===t.folder.toLowerCase()||p.url&&t.url===p.url)),'目录或网址已经接入，请编辑现有项目')
      if(data.id)Object.assign(find(db.projects,data.id),{...p,id:data.id})
      else db.projects.push(p)
      save();return {id:data.id||p.id}
    }
    if(route==='tag'){
      const issue=find(db.issues,data.id)
      check(frequencies.includes(data.frequency)&&priorities.includes(data.priority)&&['待处理','待验证','已关闭'].includes(data.state),'无效标签')
      Object.assign(issue,{priority:data.priority,frequency:data.frequency,state:data.state,manual:true})
      save();return {}
    }
    const p=catalog.describe(find(db.projects,data.project))
    if(['casePlan','casePreview','caseAdd'].includes(route)){
      check(sameTarget(data,p),'目标项目已变化，请重新选择')
      const book=require('./casebook.cjs')
      if(route==='casePlan')return book.design(data.request,data.expectation)
      if(route==='casePreview')return book.preview(p,data,clean)
      check(!active&&!drafting,'请先结束当前任务，再添加测试')
      return book.add(p,data,clean)
    }
    if(route==='saveFlow'||route==='suggestFlow'){
      check(p.folder===data.folder&&p.url===data.url,'项目地址已变更，请重新选择')
      const same=f=>f.project===p.id&&f.folder===p.folder&&f.url===p.url
      if(route==='suggestFlow'){
        check(!drafting,'已有提案正在生成')
        requireRunner(data.provider)
        drafting=new AbortController()
        return workflow.suggest(p,data,drafting.signal,db.maxRounds,db.cliPaths?.[data.provider]).finally(()=>{drafting=null})
      }
      const spec=workflow.validate(p,data.flow,false,db.maxRounds)
      const item=data.id?find(db.workflows,data.id):null
      check(!item||same(item),'工作流目标已变更')
      check(!db.workflows.some(f=>same(f)&&f.name===spec.name&&f.id!==data.id),'工作流名称已使用，请修改名称或选择原方案')
      const flow={...spec,id:item?.id||randomUUID(),project:p.id,folder:p.folder,url:p.url}
      if(item)Object.assign(item,flow)
      else db.workflows.push(flow)
      save()
      return flow
    }
    if(route==='issue'){
      const issue=addIssue(p,data)
      save();return issue
    }
    if(route==='projectPreview'){
      check(p.local&&p.folder===data.folder,'项目目录已变更，请刷新')
      const scope=require('./project-scope.cjs')
      return data.related?scope.related(p.folder,data.request,data.single===true):scope.preview(p.folder,data.request)
    }
    if(route==='start'){
      check(!active,'已有任务正在运行')
      check(p.folder===data.folder&&p.url===data.url,'目标地址变了，请刷新后确认')
      if(data.mode&&data.mode!=='suite')requireRunner(data.provider??'codex')
      const run=plan(p,data,db.maxRounds,db.cliPaths?.[data.provider??'codex'])
      if(run.provider)check(providers.describe(run.provider,executable,run.cliPath).ready,'此执行器不可用，请核对安装与配置')
      if(data.sourceRun){
        check(sameTarget(find(db.runs,data.sourceRun),p),'原记录与当前项目地址不一致，请重新选择项目')
      }
      if(data.issue){
        const i=find(db.issues,data.issue)
        check(sameTarget(i,p),'问题与当前项目地址不一致，请重新登记')
        run.issue=i.id
        // The agent runs first. Persist its link with the first save, even on interruption.
        if(run.items[0]?.kind==='agent')i.lastAgentRun=run.id
      }
      controller=new AbortController()
      db.runs.unshift(run)
      db.runs.length=Math.min(60,db.runs.length)
      active=run
      // Coalesce progress writes for long batches. Always persist the first
      // and final state and the start of any billable operation.
      let persisted=0
      function checkpoint(){
        const now=Date.now()
        if(run.items.length>128&&run.mode==='suite'&&run.status==='running'&&now-persisted<500)return
        save();persisted=now
      }
      execute(run,controller.signal,checkpoint,review).then(()=>collect(run)).catch(err=>{
        run.status='stopped';console.error(err.message)
      }).finally(()=>{active=null;controller=null;save()})
      return {id:run.id}
    }
    throw Error('未知操作')
  }
  return {action,requireRunner,isBusy:()=>!!active,connectionBusy:()=>!!active||!!drafting,stop:()=>controller?.abort()}
}
module.exports={createApp}
