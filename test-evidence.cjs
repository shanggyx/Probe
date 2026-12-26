'use strict'
// A successful exit only verifies the original check if its inputs stayed
// the same. Keep hashes in the host, outside the model's response.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto')
const digest=data=>createHash('sha256').update(data).digest('hex')
function fileDigest(root,relative){
  const parts=relative.split(/[\\/]/)
  if(path.isAbsolute(relative)||parts.some(s=>!s||s==='..'||s==='.'||s.includes(':')))throw Error('invalid test path')
  let file=root
  for(const part of parts){
    file=path.join(file,part)
    if(fs.lstatSync(file).isSymbolicLink())throw Error('linked test path')
  }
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
module.exports={createEvidence}
