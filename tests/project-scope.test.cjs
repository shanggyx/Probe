'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {plan,execute,executable}=require('../engine.cjs')
const {createApp}=require('../workspace.cjs')
const scope=require('../project-scope.cjs')
const {project,describe}=require('../catalog.cjs')
const routing=require('../web/runner-routing.js')
const providers=require('../providers.cjs')
function sample(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'probe-project-'))
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}))
  const folder=path.join(root,'test app')
  fs.mkdirSync(path.join(folder,'src'),{recursive:true})
  const write=(f,s)=>fs.writeFileSync(path.join(folder,f),s)
  const read=f=>fs.readFileSync(path.join(folder,f),'utf8')
  write('src/a.js','exports.a=2\r\n')
  write('src/b.js','exports.b=3\n')
  write('logic.test.cjs',"require('node:test')('both',()=>require('node:assert/strict').equal(require('./src/a').a+require('./src/b').b,7))")
  write('credentials.js','module.exports=0')
  write('private.js','module.exports=0')
  write('config.js','const password="sensitive-local-only"')
  write('.env','test only')
  const p=describe(project({folder}))
  const files=scope.preview(folder,'跨文件修复').files
  const data={mode:'cycle',request:'修复项目逻辑',provider:'cursor',scope:'project',files,keys:['test:logic.test.cjs'],confirm:p.id}
  return {root,p,read,write,data}
}
const edits=[{file:'src/a.js',before:'a=2',after:'a=3'},{file:'src/b.js',before:'b=3',after:'b=4'}]
test('项目清单过滤凭据、隐藏项和链接，直连 API 不能升级到项目范围',t=>{
  const {p,data}=sample(t)
  assert.deepEqual(data.files.sort(),['logic.test.cjs','src/a.js','src/b.js'])
  for(const f of ['../a.js','src/../../a.js','private.js','config.js'])assert.throws(()=>scope.read(p.folder,[f]))
  for(const id of ['cursor','agy','gemini'])assert.equal(plan(p,{...data,provider:id}).scope,'project')
  assert.throws(()=>plan(p,{...data,provider:'gemini-api'}))
  fs.linkSync(path.join(p.folder,'src/a.js'),path.join(p.folder,'link.js'))
  assert(!scope.preview(p.folder,'').files.includes('link.js'))
})
test('多文件精确替换先校验整批并保护原测试，失败不留下半次写入',t=>{
  const {p,data,read}=sample(t),files=scope.read(p.folder,data.files)
  for(const e of [{...edits[1],file:'../x.js'},{...edits[1],before:'wrong'},{file:'logic.test.cjs',before:'7',after:'5'}]){
    assert.throws(()=>scope.apply(files,[edits[0],e],new AbortController().signal))
    assert.equal(read('src/a.js'),'exports.a=2\r\n')
  }
  let n=0
  assert.throws(()=>scope.apply(files,edits,{throwIfAborted(){if(++n===2)throw Error('cancel')}}),/cancel/)
  assert.equal(read('src/a.js'),'exports.a=2\r\n')
  scope.apply(files,edits,new AbortController().signal)
  assert.equal(read('src/a.js'),'exports.a=3\r\n')
  assert.equal(read('src/b.js'),'exports.b=4\n')
})
test('项目启动后其他源码变更，阻断过期请求',async t=>{
  const {p,data,write}=sample(t)
  const run=plan(p,data,undefined,process.execPath)
  write('src/b.js','exports.b=9')
  await execute(run,new AbortController().signal,()=>{})
  assert.equal(run.items[0].status,'blocked')
  assert.match(run.items[0].output,/变更/)
})
test('项目推荐按可用 CLI 切换，保留点名和单文件范围',()=>{
  const pool=providers.ids.map(id=>({id,ready:true}))
  for(const id of ['codex','cursor','agy','gemini']){
    assert.equal(routing.select('cycle','跨文件修复 app.js',pool).runner.id,id)
    pool.find(p=>p.id===id).ready=false
  }
  assert.equal(routing.select('audit','项目检查',pool).runner.id,'deepseek-api')
  assert.equal(routing.select('audit','用 Codex 检查',pool).runner,undefined)
  assert.equal(routing.select('cycle','修复单文件',pool).runner.id,'deepseek-api')
})
test('大致描述可以定位中英文相关源码，限制条数、总量、写入目标及快照范围',async t=>{
  const {p,data,write}=sample(t)
  write('src/desktop.js','function splitNames(names){return names.split(" and ")} // 打开多个文件')
  write('src/parser.js','function parseFiles(input){return input.split(" and ")}')
  const picked=await scope.related(p.folder,'英文双文件请求被合成一个文件名，打开 A.pdf and B.pdf 识别失败')
  assert(picked.files.includes('src/desktop.js')&&picked.files.includes('src/parser.js'))
  assert(!picked.files.includes('config.js')&&!picked.files.includes('credentials.js'))
  assert(picked.files.length<=4&&picked.bytes<=65536)
  const one=await scope.related(p.folder,'指定 parser.js',true)
  assert.deepEqual(one.files,['src/parser.js'])
  for(const id of ['deepseek-api','gpt-api','gemini-api','cursor']){
    const job={...data,provider:id,scope:'related',files:picked.files}
    assert.equal(plan(p,job).scope,'related')
    assert.throws(()=>plan(p,{...job,files:['src/a.js','src/b.js','src/parser.js','src/desktop.js','logic.test.cjs']}),/最多 4/)
    assert.throws(()=>plan(p,{...job,files:['config.js']}))
  }
  write('src/large.js','x'.repeat(65536))
  assert.throws(()=>plan(p,{...data,provider:'deepseek-api',scope:'related',files:['src/a.js','src/large.js']}),/64 KiB/)
})
test('CLI 手输路径持久化、暂停保留、丢失不回退、移除清除，拒绝参数和目录',t=>{
  const {root}=sample(t),{action}=createApp(root)
  const id='cursor',file=path.join(root,'本机 CLI.cjs')
  fs.writeFileSync(file,"throw Error('must never run on save')",{mode:0o755})
  const save=(value,cli=id)=>action('runnerPath',{id:cli,path:value})
  for(const bad of [root,'relative.js',file+' --arg',file+'.notfound'])assert.throws(()=>save(bad))
  assert.throws(()=>save(file,'gpt-api'))
  assert.equal(save('"'+file+'"').custom,file)
  const get=()=>createApp(root).action('state').runners.find(p=>p.id===id)
  assert.equal(get().location,file)
  assert.deepEqual(providers.resolveCLI(id,executable,file),[executable('node'),file])
  action('runnerPolicy',{id,from:'enabled',to:'paused'})
  assert.throws(()=>save(''))
  action('runnerPolicy',{id,from:'paused',to:'enabled'})
  assert.equal(get().custom,file)
  fs.unlinkSync(file)
  assert.equal(get().ready,false)
  action('runnerPolicy',{id,from:'enabled',to:'removed'})
  action('runnerPolicy',{id,from:'removed',to:'enabled'})
  assert.equal(get().custom,'')
})