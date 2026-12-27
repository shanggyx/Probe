'use strict'
// No task is started. Provider readiness is a capability assumption, not billing or authentication.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
const [sample,folder,base=path.resolve(__dirname,'..')]=process.argv.slice(2)
const use=f=>require(path.join(path.resolve(base),f))
const router=use('web/route-engine.js'),routing=use('web/runner-routing.js')
const ids=use('providers.cjs').ids
const all=ids.map(id=>({id,ready:true}))
const exam=JSON.parse(fs.readFileSync(sample,'utf8').replace(/^\uFEFF/,'')).filter(t=>t.app==='probe')
assert.equal(exam.length,140)
const files=[]
for(const ext of ['js','ts','py','json','go','rs','cpp','html','css','java']){
  for(const [key,request] of [
    ['audit','请查找单文件 app.EXT 的错误原因'],['audit','只读审查这份文件 list.EXT 里滚动卡顿的原因'],
    ['audit','Review the single file api.EXT for stale cache behavior.'],['audit','单文件 root.EXT 为什么重复提交？'],
    ['cycle','修复单文件 model.EXT 中保存失败的问题并回归'],['cycle','请修好这个文件 queue.EXT 的重复回调问题'],
    ['cycle','Fix the single file log.EXT and rerun tests'],['cycle','修复单文件 render.EXT 的窗口裁切']
  ])files.push({key,text:request.replace('EXT',ext)})
}
const sets={exam,files}
const reference={}
for(const [group,list] of Object.entries(sets)){
  reference[group]=list.map(t=>{
    const got=router.decide(t.text)
    if(t.full)assert.equal(got.label,t.full.actual)
    const hint=routing.select(got.label,t.text,all)
    return {intent:got,label:t.key,kind:hint.kind,runner:hint.runner?.id||''}
  })
}
const counts=list=>list.reduce((a,v)=>(a[v]=(a[v]||0)+1,a),{})
const result={package:use('package.json').version,sha:crypto.createHash('sha256').update(fs.readFileSync(sample)).digest('hex'),
  trained:router.trained,ids,source:{},conditions:[],checks:0,explicit:0}
for(const [group,items] of Object.entries(reference))result.source[group]={size:items.length,correct:items.filter(t=>t.intent.label===t.label).length,kinds:counts(items.map(t=>t.kind)),base:counts(items.map(t=>t.runner||'local/unsure'))}
for(let mask=0;mask<1<<ids.length;mask++){
  const removed=ids.filter((_,i)=>mask&(1<<i))
  const pool=all.filter(p=>!removed.includes(p.id))
  const condition={removed}
  for(const [group,list] of Object.entries(sets)){
    const metrics={correct:0,changed:0,lost:0,unchanged:0,drift:0,choices:{}}
    for(const [index,t] of list.entries()){
      const before=reference[group][index],intent=router.decide(t.text)
      if(intent.label===t.key)metrics.correct++
      if(intent.label!==before.intent.label)metrics.drift++
      assert.deepEqual(intent,before.intent)
      const next=routing.select(intent.label,t.text,pool)
      const id=next.runner?.id||''
      assert(!removed.includes(id))
      if(next.kind==='file')assert.notEqual(id,'codex')
      if(next.kind==='project')assert.equal(id,['codex','cursor','agy','gemini'].find(x=>pool.some(p=>p.id===x))||'')
      if(next.kind==='local')assert(!id)
      if(before.runner===id)metrics.unchanged++
      else if(!id)metrics.lost++
      else metrics.changed++
      const key=(before.runner||'-')+' → '+(id||'-')
      metrics.choices[key]=(metrics.choices[key]||0)+1
      result.checks++
    }
    condition[group]=metrics
  }
  for(const [i,name] of ['Codex','Cursor','Gemini CLI','Antigravity','GPT API','Gemini API','DeepSeek API'].entries()){
    for(const label of ['audit','cycle','workflow']){
      const hint=routing.select(label,'请用 '+name+' 检查问题',pool)
      assert.equal(hint.wanted,ids[i])
      assert.equal(hint.runner?.id,removed.includes(ids[i])?undefined:ids[i])
      result.explicit++
    }
  }
  result.conditions.push(condition)
}
fs.mkdirSync(folder,{recursive:true})
fs.writeFileSync(path.join(folder,'impact.json'),JSON.stringify(result,null,2))
console.log(result.source,result.checks,result.explicit)
for(const c of result.conditions.filter(c=>c.removed.length===1||c.removed.length===7))console.log(c.removed,c.exam.changed,c.exam.lost,c.files.changed,c.files.lost)
