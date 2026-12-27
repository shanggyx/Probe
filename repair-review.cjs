'use strict'
// A review is scoped to one active run. Persisted metadata can never resume it.
const fs=require('node:fs')
const {randomUUID,createHash}=require('node:crypto')
const {performance}=require('node:perf_hooks')
const providers=require('./providers.cjs')

function fingerprint(run){
  const root=fs.realpathSync.native(run.folder),stat=fs.statSync(root,{bigint:true})
  const hash=createHash('sha256').update(JSON.stringify([root,String(stat.dev),String(stat.ino),
    run.project,run.provider,run.model,run.request,run.files,run.items.filter(c=>c.kind!=='agent').map(c=>[c.key,c.kind,c.variant])]))
  if(run.scope==='project'||run.scope==='related'){
    const scope=require('./project-scope.cjs')
    hash.update(scope.stamp(scope.read(run.folder,run.files)))
  }else if(run.provider!=='codex')hash.update(providers.snapshot(run.folder,run.files[0]).text)
  return hash.digest('hex')
}
class RepairReview{
  constructor(timeout=300000){
    this.timeout=timeout
    this.pending=null
  }
  async ask(run,signal,save){
    if(this.pending)throw Error('上一项选择尚未处理')
    if(signal.aborted)return {choice:'stop'}
    const id=randomUUID(),until=performance.now()+this.timeout
    const started=Date.now()
    run.question={id,at:started,expires:started+this.timeout}
    const result=await new Promise((resolve,reject)=>{
      const finish=(choice,note='',err)=>{
        if(this.pending?.id!==id)return
        this.pending=null
        delete run.question
        clearTimeout(timer)
        signal.removeEventListener('abort',abort)
        if(err)return reject(err)
        resolve({choice,note,ms:Date.now()-started,at:Date.now()})
      }
      const abort=()=>finish('stop')
      const timer=setTimeout(()=>finish('timeout'),this.timeout)
      timer.unref?.()
      this.pending={id,run,finish,until}
      signal.addEventListener('abort',abort,{once:true})
      try{save()}catch(e){finish('stop','',e)}
    })
    return result
  }
  respond(run,data,clean){
    const pending=this.pending
    if(!pending||run!==pending.run||!run||run.status!=='running'||run.id!==data?.id||
       pending.id!==data.ticket||data.project!==run.project)throw Error('本次选择已结束，请刷新任务')
    if(performance.now()>=pending.until){
      pending.finish('timeout')
      throw Error('选择已超时，未授权任何操作')
    }
    const {choice,note=''}=data
    if(typeof note!=='string'||note.length>1000||!['fix','test','record','custom'].includes(choice))
      throw Error('请选择本次操作或填写补充要求')
    // Text may be a constraint or a correction, never a grant.
    if(choice==='custom'){
      if(!note.trim())throw Error('请填写补充要求')
      pending.finish('custom',clean(note.trim()))
    }else{
      if(note.trim())throw Error('请先记录补充要求，或清空后再选择执行')
      pending.finish(choice)
    }
    return {accepted:true}
  }
}
module.exports={RepairReview,fingerprint}
