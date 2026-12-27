'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const fsp=fs.promises
const repo='https://github.com/shanggyx/Probe/releases/'
const valid=v=>typeof v==='string'&&/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v)
function compare(a,b){
  if(!valid(a)||!valid(b))throw Error('无效的版本号')
  const x=a.split('.'),y=b.split('.')
  return x[0]-y[0]||x[1]-y[1]||x[2]-y[2]
}
function parseManifest(bytes,key){
  if(bytes.length>16384)throw Error('清单过大')
  const envelope=JSON.parse(bytes),body=Buffer.from(envelope.payload,'base64')
  if(!crypto.verify('sha256',body,{key,dsaEncoding:'ieee-p1363'},Buffer.from(envelope.signature,'base64')))throw Error('更新签名无效')
  const {product,version,packages}=JSON.parse(body)
  if(product!=='Probe'||!valid(version))throw Error('清单版本无效')
  for(const name of ['Update','Setup']){
    const item=packages?.[name]
    if(!Number.isSafeInteger(item?.size)||item.size<=0||item.size>(name==='Update'?64:512)*1024**2||!/^[0-9a-f]{64}$/.test(item.sha256))throw Error('更新包信息无效')
  }
  return {version,packages}
}
async function remote(url,max){
  const response=await fetch(url,{signal:AbortSignal.timeout(max<=16384?10000:120000),credentials:'omit'})
  if(!response.ok||!response.url.startsWith('https://'))throw Error('无法获取在线更新')
  const chunks=[]
  let size=0
  for await(const chunk of response.body){
    if((size+=chunk.length)>max)throw Error('下载超出声明大小')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
function create({current,folder,cache,fullDir,key,online=true,download=remote}){
  let pending,latest
  async function local(file,max){
    const name=path.join(folder,file)
    const stat=await fsp.lstat(name)
    if(!stat.isFile()||stat.size>max)throw Error('本机更新文件无效')
    return fsp.readFile(name)
  }
  async function check(){
    const file='probe-update.json'
    const read=async source=>{
      const bytes=source==='本机'?await local(file,16384):await download(repo+'latest/download/'+file,16384)
      return {...parseManifest(bytes,key),source}
    }
    const sources=[...(folder?['本机']:[]),...(online?['GitHub']:[])]
    const responses=await Promise.allSettled(sources.map(read))
    const validFeeds=responses.filter(r=>r.status==='fulfilled').map(r=>r.value)
    const failures=sources.filter((s,i)=>responses[i].status==='rejected')
    validFeeds.sort((a,b)=>compare(b.version,a.version))
    const best=validFeeds[0]
    latest=undefined
    if(!best)throw Error('未获取到有效更新清单，请检查网络或本机发布目录后重试。')
    const available=compare(best.version,current)>0
    if(available)latest=best
    return {available,version:best.version,source:best.source,failed:failures.join('、'),size:best.packages.Update.size,fullSize:best.packages.Setup.size}
  }
  async function prepare(version,full=false){
    const info=latest
    if(!info||info.version!==version||compare(version,current)<=0)throw Error('更新信息已变化，请重新检查')
    const type=full?'Setup':'Update',spec=info.packages[type],name='Probe-'+type+'-'+version+'-x64.exe'
    const bytes=info.source==='本机'?await local(name,spec.size):await download(repo+'download/v'+version+'/'+name,spec.size)
    const verify=data=>data.length===spec.size&&crypto.createHash('sha256').update(data).digest('hex')===spec.sha256
    if(!verify(bytes))throw Error('更新包校验失败，已取消安装')
    const root=full?fullDir:cache
    await fsp.mkdir(root,{recursive:true})
    if((await fsp.lstat(root)).isSymbolicLink())throw Error('更新目录无效')
    const dest=path.join(root,name),tmp=dest+'.'+crypto.randomUUID()+'.tmp'
    try{
      await fsp.writeFile(tmp,bytes,{flag:'wx'})
      if(!verify(await fsp.readFile(tmp)))throw Error('写入后的更新包校验失败')
      await fsp.rename(tmp,dest)
    }finally{await fsp.unlink(tmp).catch(()=>{})}
    return dest
  }
  return {check(){return pending??=check().finally(()=>{pending=null})},prepare}
}
module.exports={create,compare,parseManifest}
