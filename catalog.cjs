'use strict'
const fs = require('node:fs')
const path = require('node:path')
const {randomUUID} = require('node:crypto')

const exists = fs.existsSync
const dir = p => { try { return fs.statSync(p).isDirectory() } catch { return false } }
function read(file) {
  try { if(fs.statSync(file).size < 512000) return fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'') } catch {}
  return ''
}
function entries(folder) {
  try { return fs.readdirSync(folder,{withFileTypes:true}) } catch { return [] }
}
function inspect(folder) {
  const base=path.basename(folder)
  let pkg={}
  try {pkg=JSON.parse(read(path.join(folder,'package.json')))||{}} catch {}
  const title = read(path.join(folder,'README.md')).match(/^#\s+(.{1,60})$/m)?.[1]?.trim()
  const files = new Set(entries(folder).map(e=>e.name))
  const type = [
    ['Node.js',['package.json','server.mjs','server.js']],['Python',['pyproject.toml','requirements.txt','setup.py','main.py']],
    ['Rust',['Cargo.toml']],['Go',['go.mod']],['Java',['pom.xml','build.gradle','build.gradle.kts']],
    ['HarmonyOS',['oh-package.json5']],['Web',['index.html']],['Git',['.git']]
  ].find(([,names])=>names.some(n=>files.has(n)))?.[0] || ([...files].some(n=>/\.(csproj|sln)$/.test(n))?'.NET':'其他')
  const names=[pkg.productName,title,pkg.name,base,title?.split(/[ ·—]/)[0]].filter(s=>typeof s==='string'&&s.trim()).map(s=>s.slice(0,60))
  return {name:names[0]||folder,aliases:[...new Set(names)],folder,type,version:typeof pkg.version==='string'?pkg.version:''}
}
function discover(dirs=[]) {
  const found=[]
  const visited=new Set()
  let count=0
  function walk(root,depth) {
    for(const e of entries(root)) {
      if(count>=240)return
      if(!e.isDirectory()||e.name.startsWith('.')||/^(tmp|node_modules|dist|build|target|vendor|__pycache__|venv|out|coverage|public|assets|tests?|docs|_site|runtime|toolchain|preview|backup)$/i.test(e.name))continue
      const folder=path.join(root,e.name)
      if(visited.has(folder))continue
      visited.add(folder)
      count++
      const data=inspect(folder)
      if(data.type!=='其他')found.push(data)
      else if(depth<2)walk(folder,depth+1)
    }
  }
  for(const root of dirs){count=0;walk(root,0)}
  return found
}
function project(input) {
  const folder=String(input.folder||'').trim().replace(/^"(.*)"$/,'$1')
  let url=String(input.url||'').trim()
  if(url){
    let u
    try{u=new URL(url)}catch{throw Error('网址格式有误')}
    if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('请填写不含登录信息、查询参数或片段的 HTTP(S) 地址')
    url=u.href
  }
  if(folder&&(!path.isAbsolute(folder)||!dir(folder)))throw Error('请填写本机可访问的项目绝对路径')
  if(!folder&&!url)throw Error('请填写项目目录或云端网址')
  const meta=folder?inspect(folder):{name:new URL(url).hostname}
  const name=String(input.name||'').trim().slice(0,60)||meta.name
  const aliases=String(input.aliases||'').split(/[,，、\n]/).map(s=>s.trim()).filter(Boolean)
  return {id:randomUUID(),name,folder:folder?path.resolve(folder):'',url,aliases:[...new Set(aliases)]}
}
// Only these adapters know about specific repositories. All others use file-based capabilities.
const adapters=[
  ['desktop/turns.js','desktop/folders.js',[
    ['sg-input','否定或追问会误触发打开文件吗？','probe','intent'],
    ['sg-long','长对话压缩后，最近一轮和项目边界还在吗？','probe','context'],
    ['sg-history','切换项目、插入消息后，上下文是否正确？','node','tests/continuity.cjs'],
    ['sg-folder','查找文件、追问位置时能区分查看和修改吗？','node','tests/folders.cjs']
  ]],
  ['ui/intent.js','lib/core.cjs',[
    ['day-input','取消打开或合并指令会误启动应用吗？','probe','intent'],
    ['day-search','重复导入后，中文模糊搜索和精确匹配会混淆吗？','probe','search'],
    ['day-intent','取消、重复提交或超时后，会多执行一次吗？','test','tests/intent.test.cjs'],
    ['day-chat','重启并修改会话后，草稿和附件还在吗？','test','tests/chat-revisions.test.cjs']
  ]],
  ['game/checkpoint.js','home-test.cjs',[
    ['toy-save','答题中刷新并继续，题目会变吗？','probe','reload'],
    ['toy-memory','记忆关输入一半后返回，已有答案会丢吗？','probe','memory'],
    ['toy-home','窄屏切换关卡、返回首页会丢进度吗？','node','home-test.cjs'],
    ['toy-book','错题本筛选、折叠和移动端显示正常吗？','node','wrong-book-test.cjs']
  ]]
]
function describe(p){
  const ok=p.folder&&dir(p.folder),meta=ok?inspect(p.folder):{}
  const has=f=>ok&&exists(path.join(p.folder,f))
  const cases=[]
  if(p.url)cases.push(['http','访问服务时，响应是否成功且未超时？','http','GET'])
  if(ok){
    const generated=/^probe-[a-f0-9]{16}\.test\.cjs$/
    const added=entries(p.folder).filter(e=>e.isFile()&&generated.test(e.name)).map(e=>e.name).sort()
    for(const file of added.slice(0,32))cases.push(['test:'+file,'样例回归 · '+file,'test',file])
    const adapter=adapters.find(([a,b])=>has(a)&&has(b))
    if(adapter)cases.push(...adapter[2])
    else{
      const files=['test','tests','.'].flatMap(d=>entries(path.join(p.folder,d)).filter(e=>e.isFile()&&/\.(test|spec)\.[cm]?js$/i.test(e.name)).map(e=>path.posix.join(d,e.name)))
      for(const f of files.filter(file=>!generated.test(file)).sort().slice(0,32))cases.push(['test:'+f,'运行 '+f,'test',f])
      if(has('package.json')){
        let pkg
        try{pkg=JSON.parse(read(path.join(p.folder,'package.json')))}catch{}
        if(pkg?.scripts?.test&&!/no test specified/i.test(pkg.scripts.test))cases.push(['npm','运行 package.json 的完整 test 脚本','npm','test'])
      }
      if(meta.name==='Probe'&&has('workspace.cjs')&&has('main.cjs')){
        for(const [file,title] of [['ui','桌面登记、巡检与复测能完整走通吗？'],['desktop-regression','切换项目、重放输入和历史交接是否正确？']]){
          const script='tests/'+file+'.cjs'
          if(has(script))cases.push(['self:'+file,title,'node',script])
        }
      }
      if(has('index.html'))cases.push(['page','首页在不同屏宽下能正常加载吗？','probe','page'])
      if(['tests','test','.'].some(d=>entries(path.join(p.folder,d)).some(e=>e.isFile()&&/^(test_.*|.*_test)\.py$/.test(e.name))))cases.push(['python','运行 Python 测试套件','python','pytest'])
      if(has('Cargo.toml'))cases.push(['rust','运行 Rust 测试套件','cargo','test'])
      if(has('go.mod'))cases.push(['go','运行 Go 测试套件','go','test'])
      cases.push(['check','检查项目入口、配置解析和 JS 语法','probe','check'])
    }
  }
  return {...p,type:meta.type||(p.folder?'目录离线':'云端'),version:meta.version,local:!!ok,
    keywords:[...new Set([p.name,...p.aliases,...(meta.aliases||[]),p.folder,p.url,p.url&&new URL(p.url).hostname].filter(Boolean))],
    cases:cases.map(([key,title,kind,file])=>({key,title,kind,file}))}
}
// Directory timestamps are not a reliable stand-in for file listings; include shallow names.
const describeInputs=['.','test','tests','package.json','README.md',...adapters.flatMap(([a,b])=>[a,b])]
const describeListings=new Set(['.','test','tests'])
function createDescribeCache(){
  const cache=new Map()
  return function cachedDescribe(p){
    const key=p.id||p.folder||p.url
    let signature=JSON.stringify(p)
    try{
      if(p.folder)for(const file of describeInputs){
        const full=path.join(p.folder,file)
        const s=fs.statSync(full,{bigint:true,throwIfNoEntry:false})
        signature+='|'+(s?[s.ino,s.size,s.mtimeNs,s.ctimeNs].join(','):'')
        if(describeListings.has(file))signature+='|'+JSON.stringify(entries(full).map(e=>[e.name,!!e.isFile(),!!e.isDirectory()]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0))
      }
    }catch{
      cache.delete(key)
      return describe(p)
    }
    const hit=cache.get(key)
    if(hit?.signature===signature)return hit.value
    const value=describe(p)
    cache.set(key,{signature,value})
    return value
  }
}
module.exports={discover,describe,createDescribeCache,project,inspect}
