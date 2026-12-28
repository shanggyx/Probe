'use strict'
// A successful exit only verifies the original check if its inputs stayed
// the same. Keep hashes in the host, outside the model's response.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto')
const digest=data=>createHash('sha256').update(data).digest('hex')
function inputFile(root,relative){
  const parts=relative.split(/[\\/]/)
  if(path.isAbsolute(relative)||parts.some(s=>!s||s==='..'||s==='.'||s.includes(':')))throw Error('invalid test path')
  let file=root
  for(const part of parts){
    file=path.join(file,part)
    if(fs.lstatSync(file).isSymbolicLink())throw Error('linked test path')
  }
  return file
}
// node --test will count an empty JS file as one passing file-level test.
// Do not treat a legitimate script with only top-level assertions as empty.
function blankEntry(root,relative){
  const file=inputFile(root,relative)
  const stat=fs.statSync(file)
  if(!stat.isFile())throw Error('not a regular file')
  if(stat.size>65536)return false
  const body=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')
  const trivia=/(?:^#![^\n]*|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[\s;]+)/y
  while(trivia.lastIndex<body.length)if(!trivia.test(body))return false
  return true
}

function emptyNodeSuite(root,log){
  const plain=log.replace(/\x1b\[[0-9;]*[A-Za-z]/g,'').replace(/\r/g,'')
  const counts=[...plain.matchAll(/^(ℹ|#) tests \d+\n\1 suites \d+\n\1 pass (\d+)\n\1 fail \d+$/gm)]
  const passed=counts.reduce((n,m)=>n+Number(m[2]),0)
  if(!passed)return false
  let empty=0,checked=0
  for(const m of plain.matchAll(/^(?:[✔✓] |ok \d+ - )(.{1,384}?\.[mc]?[jt]s)(?: \([\d.]+(?:ms|s)\))?$/gmi)){
    if(++checked>256)break
    const name=m[1].replace(/^\.[\\/]/,'')
    try{if(blankEntry(root,name)&&++empty>=passed)return true}catch{}
  }
  return false
}
function fileDigest(root,relative){
  const file=inputFile(root,relative)
  const stat=fs.statSync(file)
  if(!stat.isFile())throw Error('not a regular file')
  const hash=createHash('sha256'),fd=fs.openSync(file,'r'),buffer=Buffer.allocUnsafe(65536)
  try{
    let n
    while((n=fs.readSync(fd,buffer,0,buffer.length,null))>0)hash.update(buffer.subarray(0,n))
    const after=fs.fstatSync(fd)
    if(stat.ino!==after.ino||stat.size!==after.size||stat.mtimeMs!==after.mtimeMs)throw Error('test changed during read')
    return hash.digest('hex')
  }finally{fs.closeSync(fd)}
}
// Test dependencies only. Never import code or traverse the product module graph.
const productDir=/^(?:src|lib|app|ui|web|desktop)\//i
const testDir=/(?:^|\/)(?:tests?|__tests__|fixtures?|__fixtures__)\//i
const supportPath=/(?:^|\/)(?:__tests__|tests?|__fixtures__|fixtures?|drivers?|test-helpers|test-utils|helpers|mocks?)\/|(?:^|[\/._-])(?:drive|driver|fixture|harness|mock|test[-_]?helper|helper)s?(?:[._-]|$)/i
const script=/\.[cm]?[jt]sx?$/i
function declared(list){
  if(!Array.isArray(list)||list.length>64)throw Error('请逐行填写最多 64 个测试依据文件')
  return [...new Set(list.map(f=>{
    if(typeof f!=='string'||!f.trim()||f.length>320||/[\x00-\x1f]/.test(f))throw Error('测试依据文件路径无效')
    return f.trim().replaceAll('\\','/')
  }))].sort()
}
function localImports(text){
  // Skip comments, ordinary string literals and templates, including generated JSON samples.
  const tokens=/\/\/[^\n]*|\/\*[\s\S]*?\*\/|\b(?:require\s*\(|import\s*\(?|from\b)\s*(['"])(\.\.?\/[^'"\\\r\n]+)\1|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60/g
  return [...text.matchAll(tokens)].map(m=>m[2]).filter(Boolean)
}
function dependencies(root,entries,virtual){
  const queue=new Set(entries),extra=new Set()
  const add=f=>{
    if(queue.has(f))return
    if(extra.size>=256)throw Error('测试关联文件过多')
    extra.add(f)
    queue.add(f)
  }
  for(const file of queue){
    if(!script.test(file))continue
    const entry=entries.has(file)
    if(entry){
      const side=file+'.evidence.json'
      // Validate the entry's parent before looking beside it.
      if(!virtual)inputFile(root,file)
      if(fs.lstatSync(path.join(root,side),{throwIfNoEntry:false})){
        const full=inputFile(root,side),st=fs.statSync(full)
        if(!st.isFile()||st.size>32768)throw Error('无效的测试依据清单')
        add(side)
        declared(JSON.parse(fs.readFileSync(full,'utf8').replace(/^\uFEFF/,''))).forEach(add)
      }
    }
    let text=virtual&&entry?virtual:null
    if(text===null){
      const full=inputFile(root,file),st=fs.statSync(full)
      if(!st.isFile())throw Error('测试文件不可读')
      if(st.size>1024*1024)continue // Large bundles can supply an explicit sidecar.
      text=fs.readFileSync(full,'utf8')
    }
    const meta=text.match(/^\/\/ probe-evidence: (.+)$/m)
    if(meta)declared(JSON.parse(meta[1])).forEach(add)
    for(const spec of localImports(text)){
      const relative=path.posix.join(path.posix.dirname(file),spec)
      if(!supportPath.test(relative)||(productDir.test(relative)&&!testDir.test(relative)))continue
      if(path.posix.extname(relative)){add(relative);continue}
      // Only probe paths after validating every parent. Never resolve through node_modules.
      const choices=[relative,...['.js','.json','.cjs','.mjs','.ts'].map(s=>relative+s)]
      let resolved
      for(const name of choices){
        try{
          const st=fs.statSync(inputFile(root,name))
          if(st.isFile()){resolved=name;break}
          if(name===relative&&st.isDirectory())choices.push(relative+'/index.js',relative+'/index.json')
        }catch(e){if(e.code!=='ENOENT')throw e}
      }
      if(!resolved)throw Error('找不到测试驱动或夹具')
      add(resolved)
    }
  }
  return [...extra].sort()
}
function previewEvidence(folder,name,source){
  const root=fs.realpathSync.native(folder)
  try{
    const paths=dependencies(root,new Set([name]),source)
    return {paths,stamp:digest(JSON.stringify(paths.map(f=>[f,fileDigest(root,f)])))}
  }catch{throw Error('请核对测试依据。驱动与夹具必须是项目内可读取的普通文件，不支持链接、越界或无效的清单。')}
}
function inputs(root,items){
  const refs=new Set(),types=new Set(items.map(x=>x.kind))
  for(const c of items)if(c.kind==='node'||c.kind==='test')refs.add(c.file)
  // Suite commands have no single entry. Include their local manifests
  // and discoverable tests, without crossing into dependencies or links.
  const npm=types.has('npm'),python=types.has('python'),rust=types.has('cargo'),go=types.has('go')
  if(npm||python||rust||go){
    const dirs=['']
    for(const dir of dirs){
      for(const ent of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
        const f=path.posix.join(dir,ent.name),n=ent.name
        if(ent.isDirectory()){
          if(!n.startsWith('.')&&!/^(?:node_modules|target|dist|build|out|coverage|vendor|venv|__pycache__)$/i.test(n))dirs.push(f)
          continue
        }
        // A replaced test that becomes a link must never be read through it.
        if(npm&&(/^(?:package\.json|(?:jest|vitest|playwright|mocha)\.config\.[cm]?[jt]s)$/i.test(n)||/\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(n)||/(^|\/)(?:tests?|__tests__)\/.+\.[cm]?[jt]sx?$/i.test(f))
          ||python&&/^(?:test.*\.py|.*_test\.py|conftest\.py|pytest\.ini|pyproject\.toml|tox\.ini|setup\.cfg)$/i.test(n)
          ||go&&/(?:_test\.go|^go\.(?:mod|work))$/i.test(n)
          ||rust&&(n==='Cargo.toml'||/(^|\/)tests\/.+\.rs$/i.test(f)))refs.add(f)
      }
    }
  }
  for(const f of dependencies(root,refs))refs.add(f)
  return [...refs].sort()
}
function capture(run){
  const root=fs.realpathSync.native(run.folder),s=fs.statSync(root,{bigint:true})
  const scope=digest(JSON.stringify([root,String(s.dev),String(s.ino)]))
  const files=new Map()
  for(const f of inputs(root,run.items))files.set(f,fileDigest(root,f))
  return {scope,files,hash:digest(JSON.stringify([scope,...files]))}
}
function createEvidence(run){
  if(!['repair','cycle'].includes(run.mode))return
  let base
  function stop(where,paths=[]){
    const message=(paths.length?'回归依据已变更，需核对 '+paths.slice(0,3).join('、')+'。':'无法核对原测试文件或项目目录。')+
      '已停止自动复测。请查看差异，确认测试仍验证原问题后再手动运行。已有修改会保留。'
    run.verification={count:base?.files.size||0,baseline:base?.hash,where,changed:paths.length,blocked:true,message}
    throw Error(message)
  }
  try{base=capture(run)}catch{return stop('排查前')}
  run.verification={count:base.files.size,baseline:base.hash,blocked:false}
  return where=>{
    if(run.verification.blocked)throw Error(run.verification.message)
    let now
    try{now=capture(run)}catch{return stop(where)}
    if(now.scope!==base.scope)return stop(where)
    if(now.hash!==base.hash){
      const paths=[...new Set([...base.files.keys(),...now.files.keys()])].filter(f=>base.files.get(f)!==now.files.get(f))
      return stop(where,paths)
    }
    run.verification.where=where
  }
}
// Bind an issue to its original test inputs across runs. Compare content, not
// the modification time or the source being repaired. Repeated rounds share
// a single capture for each entry point at each boundary.
function trackChecks(run){
  const groups=new Map()
  for(const item of run.items){
    if(!['test','node','npm','python','cargo','go'].includes(item.kind))continue
    const key=JSON.stringify([item.kind,item.file])
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(item)
  }
  const fingerprint=group=>{
    try{return capture({folder:run.folder,items:[group[0]]}).hash}catch{return null}
  }
  const hashes=new Map([...groups].map(([k,g])=>[k,fingerprint(g)]))
  for(const [k,g] of groups)if(!hashes.get(k))for(const item of g){
    item.proof=null
    item.evidenceError='无法核对测试入口、驱动、夹具或依据清单，请检查路径和文件后复测。'
  }
  return ()=>{
    for(const [k,g] of groups){
      const stamp=hashes.get(k)
      if(stamp&&stamp===fingerprint(g)){
        for(const item of g)item.proof=stamp
      }else for(const item of g)if(['pass','fail'].includes(item.status)){
        item.proof=null
        item.evidenceError='原测试、驱动或夹具在运行中变化或无法读取，请核对后复测。'
        item.output+='\n'+item.evidenceError
        if(item.status==='pass')item.status='blocked'
      }
    }
  }
}
module.exports={declared,previewEvidence,createEvidence,trackChecks,blankEntry,emptyNodeSuite}
