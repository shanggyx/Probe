'use strict'
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {spawnSync}=require('node:child_process')
const [key,seed]=process.argv.slice(2)
const n=Number(seed)-1, pick=a=>a[n%a.length], load=f=>require(path.resolve(f))
async function browserProbe(){
  const b=await require('playwright-core').chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
  try {
    const width=pick([375,1280,320,768,412,360,1440,390,820,1024])
    const page=await b.newPage({viewport:{width,height:800}})
    page.setDefaultTimeout(6500)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const act=a=>page.locator('[data-act="'+a+'"]:visible').first().click()
    console.log('视口宽度',width,'px')
    await page.goto(pathToFileURL(path.resolve('index.html')).href)
    if(key==='page'){
      await page.waitForTimeout(600)
      assert(await page.locator('body').evaluate(e=>!!(e.innerText.trim()||e.querySelector('canvas,svg,img,video'))),'页面内容为空，可能需要开发服务器')
    }else{
      await page.evaluate('Saves.ready')
      if(key==='toy-save'){
        const hero=pick(['cat','ember','sage','maodie'])
        await page.evaluate(h=>{hero=h;route=[0,1];refreshPlan()},hero)
        await act('start')
        const before=await page.evaluate('question.id')
        assert(before!=null)
        console.log('角色',hero,'题目',before,'→ 刷新 → 继续')
        await page.reload()
        await page.evaluate('Saves.ready')
        await act('resume')
        assert.equal(await page.evaluate('question.id'),before)
      }else{
        await page.evaluate('route=[1];refreshPlan()')
        await act('start')
        const expected=await page.evaluate(k=>{
          timer.end=0;tick()
          const seq=pattern.slice(0,k)
          seq.forEach(v=>recall(v))
          return seq
        },1+n%3)
        console.log('输入',expected,'→ 首页 → 继续')
        await page.locator('button.home-link:visible').last().click()
        await act('resume')
        assert.deepEqual(await page.evaluate('typed.slice()'),expected)
      }
    }
    assert.deepEqual(errors,[])
  }finally{await b.close()}
}
async function probe(){
  if(key==='sg-input'){
    const {localIntent,inspectionIntent}=load('desktop/folders.js')
    const file=pick(['logo.png','test.pdf','note.txt','image.jpg','report.docx'])
    const drive=pick(['E','F','D','C'])
    const q='不要打开 '+drive+' 盘的 '+file
    console.log(q)
    assert(!localIntent(q)?.open,'否定句被解析为打开')
    const h=[{kind:'user',turn:'fixture',text:'打开 '+file},{kind:'folder',turn:'fixture',file:true}]
    const follow='那 '+drive+' 盘呢'
    const result=inspectionIntent(follow,h)
    console.log(follow,result)
    assert.equal(result?.query,file)
    assert(!result.open)
  }else if(key==='sg-long'){
    const {contextPlan}=load('desktop/turns.js')
    const budget=pick([4096,12288,24576])
    const journal=Array.from({length:80+n},(_,i)=>({user:'第 '+i+' 轮',assistant:'回答'.repeat(300)+'END'+i}))
    const row={projectKey:'a',journal}
    const plan=contextPlan(row,'a','继续',{budget})
    console.log(journal.length,'轮，预算',budget,'已用',plan.used,'已压缩',plan.compressed)
    assert(plan.used<=budget&&plan.compressed>0)
    assert(plan.messages.at(-1).assistant.endsWith('END'+(journal.length-1)))
    assert.equal(contextPlan(row,'b').messages.length,0)
  }else if(key==='day-input'){
    const {simpleIntent}=load('ui/intent.js')
    const app=pick(['记事本','计算器','Chrome','Edge','微信','VS Code'])
    for(const text of ['不要打开'+app,'取消启动'+app,'打开'+app+'然后删除文件']){
      const action=simpleIntent(text)
      console.log(text,action)
      assert(!action||action.kind==='clarify','意外的直接执行计划 '+JSON.stringify(action))
    }
    assert(simpleIntent('打开'+app))
  }else if(key==='day-search'){
    const {Store}=load('lib/core.cjs'),s=new Store(':memory:')
    const q=pick(['开组','项记','学报','周计','研录'])
    try{
      const rows=[q,q[0]+'发 AI '+q[1],'其他'].map((title,i)=>({title,key:i,ts:i+1}))
      for(let i=0;i<2+n;i++)s.put('git','Git',rows)
      const lookup=exact=>s.query({all:true,q,exact}).total
      console.log('重复导入',2+n,'次，搜索',q,'模糊',lookup(false),'精确',lookup(true))
      assert.equal(lookup(false),2);assert.equal(lookup(true),1)
    }finally{s.db.close()}
  }else if(key==='check'){
    const files=fs.readdirSync('.',{withFileTypes:true}).filter(e=>e.isFile()).map(e=>e.name)
    assert(files.length,'项目根目录没有文件')
    console.log('根目录文件数',files.length)
    if(files.includes('package.json')){
      const pkg=JSON.parse(fs.readFileSync('package.json','utf8').replace(/^\uFEFF/,''))
      console.log('package.json 解析成功',pkg.name||'')
    }
    const scripts=files.filter(f=>/\.[cm]?js$/.test(f)).slice(0,40)
    for(const f of scripts){
      const r=spawnSync(process.execPath,['--check',path.resolve(f)],{encoding:'utf8',windowsHide:true,timeout:5000})
      assert.equal(r.status,0,r.stderr||f)
    }
    console.log('已检查根目录 JS 文件',scripts.length,'个。未验证应用业务行为。')
    if(!scripts.length&&!files.includes('package.json')){console.log('没有适用的配置或 JS 入口，请使用项目测试或 Codex 排查。');process.exitCode=2}
  }else await browserProbe()
}
probe().catch(e=>{console.error(e);process.exitCode=1})
