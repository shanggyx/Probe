'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {plan,clip,clean}=require('../engine.cjs')
const fs=require('node:fs'),path=require('node:path')
const p={id:'p',local:true,cases:[{key:'day-search',kind:'probe'}]}
test('巡检支持 50 轮，复测准确重放最后一个输入，修复仍仅一轮',()=>{
  const data={keys:['day-search'],rounds:50,vary:true}
  const r=plan(p,data)
  assert.equal(r.items.length,50)
  assert.equal(r.items[49].variant,50)
  assert.equal(plan(p,{keys:data.keys,variant:50}).items[0].variant,50)
  assert.equal(plan(p,{...data,rounds:64}).items.at(-1).variant,64)
  assert.equal(plan(p,{...data,rounds:256}).items.at(-1).variant,256)
  assert.equal(plan(p,{keys:data.keys,variant:256}).items[0].variant,256)
  assert.throws(()=>plan(p,{...data,rounds:257}))
  assert.throws(()=>plan(p,{...data,mode:'cycle',request:'修复',confirm:'p'}))
})
test('工单和提示中的截断不产生孤立的代理项，Google 两种密钥格式均须遮盖',()=>{
  const item=clip('x'.repeat(39)+'🙂'+'y'.repeat(90),80)
  assert(item.length<=80&&item.isWellFormed())
  for(const prefix of ['AQ.','AIza','sk-']){
    const sample=prefix+'a'.repeat(39)
    assert(!clean('测试文本 '+sample+' 末尾').includes(sample))
  }
})
test('窗口使用的品牌图与打包时的图标输入一致，界面不再单独去色',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
  assert.match(read('web/index.html'),/class="brand"><img src="\.\/icon\.png"/)
  assert.doesNotMatch(read('web/style.css'),/\.brand img\{[^}]*grayscale/)
  assert.match(read('main.cjs'),/setAppDetails\(/)
  assert.match(read('build.cjs'),/web\/icon\.png/)
  assert.match(read('installer.iss'),/AppUserModelID: "io\.github\.shanggyx\.Probe"/)
})
