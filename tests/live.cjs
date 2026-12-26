'use strict'
// Explicit, paid, write-capable integration. Never called by the regular suites.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const {createApp}=require('../workspace.cjs')
async function main(){
  const [consent,folder,requestFile,...keys]=process.argv.slice(2)
  if(consent!=='--confirm-write'||!folder||!requestFile||!keys.length){
    throw Error('需要确认写入、指定隔离项目目录、要求文本文件和至少一个回归检查键。')
  }
  const root=path.resolve(__dirname,'..','.local','live-'+Date.now())
  const app=createApp(root)
  const {id}=app.action('project',{folder:path.resolve(folder)})
  const p=app.action('state').projects[0]
  const request=fs.readFileSync(requestFile,'utf8').trim()
  const provider=process.env.PROBE_LIVE_PROVIDER||'codex'
  const files=provider==='codex'?[]:[process.env.PROBE_LIVE_FILE]
  console.log('Probe +',provider,p.folder,keys,'→',root)
  const run=app.action('start',{project:id,folder:p.folder,url:p.url,mode:'cycle',provider,files,keys,request,confirm:id,authorizeRepair:true})
  process.once('SIGINT',()=>app.stop())
  let last=''
  while(app.isBusy()){
    const r=app.action('run',run)
    const state=r.items.map(c=>c.status).join(' ')
    if(state!==last){console.log(state);last=state}
    await wait(500)
  }
  const r=app.action('run',run)
  for(const item of r.items)console.log(item.key,item.status,item.ms,item.usage||'',item.output.slice(-1000))
  assert.equal(r.items[0].status,'found','本次未确认缺陷，流程不会声称修复成功')
  assert.equal(r.items[1].status,'changed')
  assert(r.items.slice(2).every(c=>c.status==='pass'))
  const issue=app.action('detail',{id:r.issue})
  assert.equal(issue.lastAgentRun,r.id)
  assert.equal(issue.state,'待验证')
  console.log('真实调用已回写关联工单',issue.id)
}
main().catch(e=>{console.error(e);process.exitCode=1})
