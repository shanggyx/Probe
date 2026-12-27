'use strict'
// Opt-in live test. Uses only a fresh synthetic project and the selected real CLI.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
const [dir,base=path.resolve(__dirname,'..'),...ids]=process.argv.slice(2)
const {createApp}=require(path.resolve(base,'workspace.cjs'))
async function verify(provider){
  assert(['cursor','agy','gemini'].includes(provider))
  const home=fs.mkdtempSync(path.join(dir,'test-'+provider+'-')),folder=path.join(home,'Demo')
  fs.mkdirSync(path.join(folder,'src'),{recursive:true})
  const {action}=createApp(path.join(home,'profile'))
  const write=(file,s)=>fs.writeFileSync(path.join(folder,file),s+'\n')
  const original="const {offset}=require('./offset')\nexports.page=(items,n,size)=>items.slice(offset(n,size),offset(n,size)+size)"
  write('src/page.js',original)
  write('src/offset.js','// Page numbers start at 1.\nexports.offset=(n,size)=>n*size')
  const test="const {page}=require('./src/page')\nconst assert=require('node:assert/strict')\nrequire('node:test')('one-based pagination',()=>{assert.deepEqual(page([4,5,6,7],1,2),[4,5]);assert.deepEqual(page([4,5,6,7],2,2),[6,7])})"
  write('page.test.cjs',test)
  action('runnerPolicy',{id:'codex',from:'enabled',to:'removed'})
  const project=action('project',{folder}).id
  const state=action('state'),p=state.projects.find(x=>x.id===project)
  assert(!state.providers.some(t=>t.id==='codex'))
  assert(state.providers.some(t=>t.id===provider&&t.ready),provider+' not detected')
  const request='跨文件排查项目中分页取错数据的问题。找出调用链上的根因并修复，保留原有测试。'
  const data={project,folder:p.folder,url:p.url,provider,mode:'cycle',request,confirm:project,keys:['test:page.test.cjs'],scope:'project'}
  const {files}=action('projectPreview',data)
  assert.equal(files.length,3)
  const runTest=()=>spawnSync(process.execPath,['--test','page.test.cjs'],{cwd:folder,windowsHide:true}).status
  const before=runTest()
  assert.equal(before,1)
  console.log(provider,'before',before,'files',files)
  const {id}=action('start',{...data,files})
  let approved=false
  while(action('ping').id){
    await new Promise(resolve=>setTimeout(resolve,350))
    const r=action('run',{id})
    if(r.question&&!approved){
      assert.equal(r.items[0].status,'found')
      assert.equal(runTest(),1)
      action('review',{id,ticket:r.question.id,project,choice:'fix'})
      approved=true
      console.log(provider,'audit found, reproduced, approved')
    }
  }
  const run=action('run',{id}),after=runTest()
  const unchanged=fs.readFileSync(path.join(folder,'page.test.cjs'),'utf8')===test+'\n'
  const status=run.items.map(t=>t.status)
  const result={provider,removed:'codex',files,before,approved,status,after,unchanged,verified:run.verification,items:run.items.map(({key,ms,output})=>({key,ms,output:output.slice(0,1600)}))}
  fs.writeFileSync(path.join(dir,'live-'+provider+'.json'),JSON.stringify(result,null,2))
  console.log(provider,status,after,unchanged,run.items.filter(i=>i.status==='blocked').map(t=>t.output.slice(-260)))
  assert.deepEqual(status,['found','changed','pass'])
  assert(approved&&after===0&&unchanged&&!run.verification.blocked)
}
Promise.allSettled(ids.map(verify)).then(results=>{
 assert(ids.length)
 for(const x of results)if(x.status==='rejected'){console.error(x.reason);process.exitCode=1}
})