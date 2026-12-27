'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os')
const {compare,create,parseManifest}=require('../updater.cjs')
const {privateKey,publicKey:key}=crypto.generateKeyPairSync('ec',{namedCurve:'P-256'})
const bytes=Buffer.from('stand-in data for validation only')
const meta={size:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')}
function manifest(version){
  const payload=Buffer.from(JSON.stringify({product:'Probe',version,packages:{Update:meta,Setup:meta}}))
  const signature=crypto.sign('sha256',payload,{key:privateKey,dsaEncoding:'ieee-p1363'})
  return Buffer.from(JSON.stringify({payload:payload.toString('base64'),signature:signature.toString('base64')}))
}
function setup(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'probe-feed-'))
  t.after(()=>fs.rmSync(folder,{force:true,recursive:true}))
  const cache=path.join(folder,'cache'),fullDir=path.join(folder,'full')
  fs.writeFileSync(path.join(folder,'probe-update.json'),manifest('0.6.10'))
  return {folder,cache,fullDir,key,current:'0.6.9',online:false}
}
test('数字版本顺序、清单签名及无效版本',()=>{
  assert(compare('0.6.10','0.6.9')>0)
  assert.throws(()=>compare('0.6.3/../../x','0.6.2'))
  const info=JSON.parse(manifest('0.6.6'))
  info.payload=JSON.parse(manifest('0.6.7')).payload
  assert.throws(()=>parseManifest(JSON.stringify(info),key),/签名/)
  assert.throws(()=>parseManifest(manifest('0/1.2.3'),key))
})
test('篡改拒装，更新包校验通过后才落盘，完整包单独存放',async t=>{
  const options=setup(t),service=create(options)
  const next=await service.check()
  assert(next.available)
  const file=path.join(options.folder,'Probe-Update-0.6.10-x64.exe')
  fs.writeFileSync(file,Buffer.alloc(bytes.length))
  await assert.rejects(service.prepare(next.version),/校验/)
  assert(!fs.existsSync(options.cache))
  fs.writeFileSync(file,bytes)
  fs.writeFileSync(file.replace('Probe-Update','Probe-Setup'),bytes)
  assert.equal(path.dirname(await service.prepare(next.version)),options.cache)
  assert.equal(path.dirname(await service.prepare(next.version,true)),options.fullDir)
  await assert.rejects(service.prepare('0.6.11'),/变化/)
})
test('单次合并网络请求，优先选择有效的更高版本，不降级',async t=>{
  let n=0
  const opts=setup(t),service=create({...opts,online:true,download:async()=>{n++;return manifest('1.0.0')}})
  const [r]=await Promise.all([service.check(),service.check()])
  assert.equal(n,1);assert.equal(r.version,'1.0.0');assert.equal(r.source,'GitHub')
  const stale=create({...opts,current:'1.0.1'})
  assert.equal((await stale.check()).available,false)
  await assert.rejects(stale.prepare('0.6.10'))
})
test('联网失败明确标记来源，无有效清单不能误报最新',async t=>{
  const opts=setup(t)
  const api=create({...opts,online:true,download:async()=>{throw Error('offline')}})
  assert.equal((await api.check()).failed,'GitHub')
  fs.writeFileSync(path.join(opts.folder,'probe-update.json'),'{}')
  await assert.rejects(api.check(),/清单/)
  await assert.rejects(api.prepare('0.6.10'))
})