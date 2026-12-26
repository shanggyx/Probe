'use strict'
const fs=require('node:fs'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const catalog=require('./catalog.cjs')
const {local,clean,plan,execute,classify,priorities,frequencies,executable,chromium}=require('./engine.cjs')
function check(ok,message){if(!ok)throw Error(message)}
function createApp(root=local){
  fs.mkdirSync(root,{recursive:true})
  const file=path.join(root,'workspace.json')
  const db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{projects:[],roots:[],runs:[],issues:[]}
  db.roots??=[]
  let active=null,controller=null
  function save(){
    fs.writeFileSync(file+'.tmp',JSON.stringify(db))
    fs.renameSync(file+'.tmp',file)
  }
  for(const run of db.runs)if(run.status==='running'){
    run.status='stopped';run.end=Date.now()
    for(const c of run.items)if(['queued','running'].includes(c.status))c.status='stopped'
  }
  if(!fs.existsSync(file))save()
  const find=(list,id)=>{const x=list.find(i=>i.id===id);check(x,'找不到记录');return x}
  function addIssue(p,values){
    const {frequency='待确认',priority='一般'}=values
    check(frequencies.includes(frequency)&&priorities.includes(priority),'无效标签')
    const title=clean(String(values.title||'').trim()).slice(0,140)
    check(title,'请填写问题描述')
    const issue={id:randomUUID(),project:p.id,name:p.name,title,detail:clean(values.detail||'').slice(0,8000),frequency,priority,created:Date.now(),state:'待处理'}
    db.issues.unshift(issue)
    return issue
  }
  function collect(run){
    for(const key of new Set(run.items.filter(c=>c.status==='fail').map(c=>c.key))){
      const group=run.items.filter(c=>c.key===key)
      const c=group.find(c=>c.status==='fail')
      const stats=classify(group)
      const inferred=run.vary&&group.length>1?'待确认':stats.frequency
      const frequency=run.frequency==='待确认'?inferred:run.frequency
      const issue=addIssue({id:run.project,name:run.name},{frequency,priority:run.priority,title:c.kind==='agent'?run.request:c.title,detail:[run.request,c.command,c.output].filter(Boolean).join('\n\n')})
      Object.assign(issue,{run:run.id,key,variant:c.variant,count:stats.count,failed:stats.failed,vary:run.vary,manual:run.frequency!=='待确认'})
    }
  }
  const summary=({items,...r})=>({...r,items:items.map(({output,...c})=>c)})
  function state(){
    return {projects:db.projects.map(catalog.describe),runs:db.runs.map(summary),issues:db.issues.map(({detail,...i})=>i),
      active:active?.id,roots:db.roots,codex:!!executable('codex'),browser:!!chromium()}
  }
  function action(route,data){
    if(route==='state')return state()
    if(route==='ping')return {id:active?.id}
    if(route==='root'){
      if(!path.isAbsolute(data.folder)||!fs.statSync(data.folder).isDirectory())throw Error('无效目录')
      if(!db.roots.includes(data.folder))db.roots.push(data.folder)
      save();return {}
    }
    if(route==='discover')return catalog.discover(db.roots).filter(x=>!db.projects.some(p=>p.folder.toLowerCase()===x.folder.toLowerCase()))
    if(route==='run')return find(db.runs,data.id)
    if(route==='detail')return find(db.issues,data.id)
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
    if(route==='issue'){
      const issue=addIssue(p,data)
      save();return issue
    }
    if(route==='start'){
      check(!active,'已有任务正在运行')
      check(p.folder===data.folder&&p.url===data.url,'目标地址变了，请刷新后确认')
      const run=plan(p,data)
      if(data.issue){const i=find(db.issues,data.issue);check(i.project===p.id,'问题不属于此项目');run.issue=i.id}
      controller=new AbortController()
      db.runs.unshift(run)
      db.runs.length=Math.min(60,db.runs.length)
      active=run
      execute(run,controller.signal,save).then(()=>collect(run)).catch(err=>{
        run.status='stopped';console.error(err.message)
      }).finally(()=>{active=null;controller=null;save()})
      return {id:run.id}
    }
    throw Error('未知操作')
  }
  return {action,isBusy:()=>!!active,stop:()=>controller?.abort()}
}
module.exports={createApp}
