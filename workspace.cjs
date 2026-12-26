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
    const repair=(run.mode==='repair'||run.mode==='cycle'&&run.items[0].status==='found')&&linked
    if(linked&&run.verification?.blocked){
      linked.detail=clip(clean(run.verification.message)+'\n\n'+linked.detail,8000)
    }
    if(repair&&repair.state!=='已关闭'){
      const agent=run.items.find(c=>c.key==='repair')
      const checks=run.items.filter(c=>c.kind!=='agent')
      const ready=!run.verification?.blocked&&run.status==='done'&&agent?.status==='changed'&&checks.length>0&&checks.every(c=>c.status==='pass')
      repair.state=ready?'待验证':'待处理'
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
      Object.assign(issue,{latestRun:run.id,count:stats.count,failed:stats.failed,vary:run.vary})
      // A matching case contributes stats, but cannot decide the whole repair.
      if(issue!==repair)issue.state=stats.failed?'待处理':'待验证'
    }
  }
  const summary=({items,...r})=>({...r,items:items.map(({output,...c})=>c)})
  // Executable discovery walks PATH. Refresh on a short TTL, always re-check at launch.
  let cli=new Map(),expires=0
  function state(){
    if(Date.now()>=expires){
      cli=new Map(providers.ids.filter(id=>!id.endsWith('-api')).map(id=>[id,providers.describe(id,executable)]))
      expires=Date.now()+30000
    }
    const options=providers.ids.map(id=>cli.get(id)||providers.describe(id,executable))
    return {maxRounds:db.maxRounds,providers:options,workflows:db.workflows,projects:db.projects.map(describeCached),runs:db.runs.map(summary),issues:db.issues.map(({detail,...i})=>i),
      active:active?.id,pendingReview:!!active?.question,roots:db.roots,codex:options[0].ready,browser:!!chromium()}
  }
  function action(route,data){
    if(route==='state')return state()
    if(route==='roundLimit'){
      check(!drafting&&!active,'任务或工作流正在运行，请完成后再调整上限')
      check(data?.maxRounds!==undefined,'缺少轮数上限')
      const previous=db.maxRounds
      db.maxRounds=limits.limit(data.maxRounds)
      try{save()}catch(e){db.maxRounds=previous;throw e}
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
    if(route==='saveFlow'||route==='suggestFlow'){
      check(p.folder===data.folder&&p.url===data.url,'项目地址已变更，请重新选择')
      const same=f=>f.project===p.id&&f.folder===p.folder&&f.url===p.url
      if(route==='suggestFlow'){
        check(!drafting,'已有提案正在生成')
        drafting=new AbortController()
        return workflow.suggest(p,data,drafting.signal,db.maxRounds).finally(()=>{drafting=null})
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
    if(route==='start'){
      check(!active,'已有任务正在运行')
      check(p.folder===data.folder&&p.url===data.url,'目标地址变了，请刷新后确认')
      const run=plan(p,data,db.maxRounds)
      if(run.provider)check(providers.describe(run.provider,executable).ready,'此执行器不可用，请核对安装与配置')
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
  return {action,isBusy:()=>!!active,stop:()=>controller?.abort()}
}
module.exports={createApp}
