'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {describe,createDescribeCache}=require('../catalog.cjs')

test('快速增删和重命名后，缓存用例与实际文件一致',t=>{
  const p=fixture(t),cached=createDescribeCache()
  for(const dir of ['test','tests'])fs.mkdirSync(path.join(p.folder,dir))
  const keys=()=>cached(p).cases.map(c=>c.key)
  assert.deepEqual(keys(),['check'])
  for(let i=0;i<48;i++){
    const dir=['','test/','tests/'][i%3],name=dir+'sample-'+i+'.test.cjs'
    const file=path.join(p.folder,name)
    fs.writeFileSync(file,'',{flag:'wx'})
    assert.deepEqual(keys(),['test:'+name,'check'])
    if(i%2){
      fs.renameSync(file,file+'.tmp')
      assert.deepEqual(keys(),['check'])
      fs.unlinkSync(file+'.tmp')
    }else fs.unlinkSync(file)
    assert.deepEqual(keys(),['check'])
  }
})

function fixture(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'probe-cache-'))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  return {name:'项目甲',folder,aliases:[]}
}

test('map 复用各项目的描述，原地编辑项目名和别名立即生效',t=>{
  const p=fixture(t),cloud={name:'云端',folder:'',url:'https://example.org/',aliases:[]}
  const projects=[p,cloud],cached=createDescribeCache()
  const first=projects.map(cached)
  assert.deepEqual(first,projects.map(describe))
  projects.map(cached).forEach((item,i)=>assert.equal(item,first[i]))
  p.name='项目乙'
  assert.deepEqual(cached(p),describe(p))
  p.aliases.push('新别名')
  assert.deepEqual(cached(p),describe(p))
  assert.equal(cached(cloud),first[1])
})

test('根目录和已有的 test、tests 中增删测试文件立即生效',t=>{
  const p=fixture(t),cached=createDescribeCache()
  for(const dir of ['test','tests'])fs.mkdirSync(path.join(p.folder,dir))
  const keys=()=>cached(p).cases.map(c=>c.key)
  assert.deepEqual(keys(),['check'])
  for(const file of ['a.test.cjs','test/b.spec.js','tests/c.test.mjs']){
    const target=path.join(p.folder,file)
    fs.writeFileSync(target,'')
    assert.deepEqual(keys(),['test:'+file,'check'])
    fs.unlinkSync(target)
    assert.deepEqual(keys(),['check'])
  }
})

test('等长改写 package.json 和 README 后刷新描述，直接调用始终读取当前内容',t=>{
  const p=fixture(t),cached=createDescribeCache()
  const pkg=path.join(p.folder,'package.json'),readme=path.join(p.folder,'README.md')
  fs.writeFileSync(pkg,'{"version":"1.0.0"}')
  fs.writeFileSync(readme,'# Old')
  assert.equal(cached(p).version,'1.0.0')
  fs.writeFileSync(pkg,'{"version":"2.0.0"}')
  assert.equal(describe(p).version,'2.0.0')
  assert.equal(cached(p).version,'2.0.0')
  fs.writeFileSync(readme,'# New')
  assert.ok(cached(p).keywords.includes('New'))
  assert.deepEqual(cached(p),describe(p))
})

test('已有子目录中增删适配器标记文件会切换用例',t=>{
  const p=fixture(t),cached=createDescribeCache()
  const desktop=path.join(p.folder,'desktop'),folders=path.join(desktop,'folders.js')
  fs.mkdirSync(desktop)
  fs.writeFileSync(path.join(desktop,'turns.js'),'')
  assert.equal(cached(p).cases[0].key,'check')
  fs.writeFileSync(folders,'')
  assert.equal(cached(p).cases[0].key,'sg-input')
  fs.unlinkSync(folders)
  assert.equal(cached(p).cases[0].key,'check')
})
