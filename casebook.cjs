'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')

const groups=[
  [/分页|第\s*[一二三四五六七八九十百千零两\d]+\s*页|上[一]?页|下一?页|翻页|页码|偏移|\b(?:pages?|offsets?|limits?)\b/i,'分页','准备两页半有序记录，分别访问首页、第二页和尾页。','首条从索引 0 开始，各页拼接与原序列一致。','空集合、刚好满页、请求尾页的下一页','切回首页再调整每页条数，核对总数和首条。'],
  [/提醒|定时|闹钟|时区|时间|日历|日期|日报|\b(?:remind(?:ers?)?|clocks?|dates?)\b/i,'日期与提醒','设定一个临近的时间，在到期前后各检查一次。','按选定的本地日期计算，只在到期后触发一次。','跨日、闰日、无效日期和休眠后唤醒','确认后重启，检查下一次时间，取消后再过触发点。'],
  [/连点|双击|(?:按|敲|点)(?:了)?(?:两|二|2|多)次(?:回车|确认|提交|发送|保存|enter)|重复|发送|提交|保存|下单|取消|并发|\b(?:submit(?:s|ted|ting)?|double)\b/i,'重复操作','记录初始数量，连续点击两次，再按一次回车。','同一笔操作最多成功一次，界面计数与持久化状态一致。','按下时取消、慢响应、超时后重试','刷新并再次核对数量，用新内容发起独立操作。'],
  [/卡顿|卡住|很卡|延迟|输入|打字|输入法|光标|\b(?:typing|lag(?:s|ged|ging)?)\b/i,'输入响应','在新会话和长会话里用相同速度输入一段中英文。','逐字可见，顺序和光标位置正确，记录输入到下一帧的耗时。','中文组词、粘贴长文、后台任务正在输出','切换后回来，核对草稿与选区，撤销刚才的编辑。'],
  [/弹窗|(?:右上角|左上角|关闭)(?:的)?(?:叉|×|✕|x)|点(?:了)?没反应|关闭|点不|遮挡|鼠标|焦点|\b(?:hover(?:s|ed|ing)?|dialogs?)\b/i,'窗口交互','打开对话框，移动指针到主按钮、边缘和关闭按钮。','按钮可见，光标没有消失，点击只作用于当前对话框。','缩小窗口、增加内容、切换缩放比例','按 Esc 退出，检查焦点回到原控件且背景没有被误触。'],
  [/切换|项目|上下文|草稿|会话|缓存|\b(?:contexts?|cach(?:e[sd]?|ing))\b/i,'上下文隔离','在两个项目写入不同的标记，交替打开，再返回第一个。','内容、附件和缓存只属于各自项目。','同名项目、空会话、加载中切换','重新打开，确认没有串用标记，旧请求没有覆盖新数据。'],
  [/文件|导入|合并|查找|搜索|拖拽|路径|\b(?:files?|folders?|search(?:es|ed|ing)?)\b/i,'文件处理','用副本准备两个近似文件名，执行一次操作并核对结果。','只命中选择的对象，未选文件内容和数量不变。','空文件、中文和空格、只读目录、同名文件','中途取消，再次打开并核对原件和临时文件。'],
  [/路由|模型|接口|离线|联网|断网|掉线|重连|网络|更新|下载|\b(?:apis?|networks?|updat(?:e[rsd]?|ing))\b/i,'连接与恢复','分别记录服务可用、网络断开、恢复后的结果和耗时。','显示实际使用的服务和状态，离线不误报成功。','超时、无权限、响应格式错误、取消重试','恢复连接后重新检查，确认没有重复操作或落地半成品。']
]
const general=[null,'基本行为','在隔离环境记录初始状态，按描述执行一次，记录实际结果。','结果符合预期，未涉及的数据保持原样。','空值、单项、最大允许值和非法输入','中断后重新打开，再次执行并与首次结果对比。']
function reproduction(text,typing,oracle){
  // Keep conditions and negative observations in order. A return to the same
  // input method is a new step, not a duplicate. Never infer a root cause.
  const sequence=text.split(/(?:[，,；;。！!？?\n]+\s*|\s*(?:→|->)\s*)/u)
    .map(s=>s.trim()).filter(Boolean)
  const ordered=sequence.length>1&&sequence.length<=16?sequence.join(' → '):text
  const devices=text.match(/主键盘|小数字键盘|数字小键盘|小键盘|数字键盘|副键盘|软键盘|外接键盘|虚拟键盘|屏幕键盘|触摸键盘|numpad|keypad/gi)||[]
  const switching=typing&&devices.length<=16&&new Set(devices).size>1
  const action=switching?'依次用'+devices.join(' → ')+'各输入一个可区分的字符，切换前后记录焦点、选区和实际文本。':
    typing?'记录首次输入、后续输入和提交时的文本、焦点与选区。':'逐步记录操作前后的界面状态、实际结果和首次偏差。'
  const expected=switching?'首次使用'+devices[0]+'就能输入，无需先切换设备。每次按键只插入一个对应字符，切换后焦点仍在目标输入框，顺序不变。':oracle
  return {steps:'按原反馈核对现场与顺序「'+ordered+'」。'+action,expected}
}
function design(request,expectation=''){
  const text=String(request||'').trim(),goal=String(expectation||'').trim()
  if(!text||text.length>3000||goal.length>600)throw Error('请填写问题描述（最多 3000 字），预期结果可选（最多 600 字）')
  const typing=/键盘|输入法|组词|选词|打字|光标|numpad|keypad|\btyping\b/i.test(text)
  const [,topic,example,oracle,bounds,recover]=typing?groups.find(g=>g[1]==='输入响应'):groups.find(([pattern])=>pattern.test(text))||general
  const input=topic==='输入响应'
  const original=reproduction(text,input,oracle)
  const expected=goal||original.expected
  const other=input?'在同一界面分别测试直接输入、点击控件预填后输入、输入中重绘，以及输入法组词后选词。':example+'逐个测试以下情形并记录输入与结果。'+bounds+'。'
  const retry=input?'在相同页面切走再返回，重新按原顺序输入，并对照重绘前后的位置。':recover
  const cases=[
    {name:'复现',origin:'原始反馈',steps:original.steps,expect:expected},
    {name:'边界',origin:'衍生场景',steps:other,expect:input?'首键不丢失，预填文字保留，选词只提交一次，不触发发送。':'合法输入符合预期，无效输入有明确反馈且不残留更改。'},
    {name:'恢复',origin:'衍生场景',steps:retry,expect:'状态可恢复，原有数据完整，没有重复执行。'}
  ]
  const review='未复现原现象时，请标记未复现并人工核对原设备和操作条件。衍生测试通过不能替代原场景验收。'
  const brief=[text,...cases.map((c,i)=>c.origin+' · '+c.name+' · '+
    (i===0&&text.length+c.steps.length>4700?'按上述原始反馈逐步核对并记录首次偏差。':c.steps)+'\n预期结果　'+c.expect),review].join('\n\n')
  return {topic,cases,brief,review}
}
const digest=v=>createHash('sha256').update(v).digest('hex')
function target(folder,file) {
  const parts=file.split('/')
  if(!/\.[cm]?js$/i.test(file)||file.length>240||parts.some(part=>!/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(part)||
     /[ .]$/.test(part)||/^(?:con|nul|prn|aux|com\d|lpt\d)(?:\.|$)|^node_modules$/i.test(part))||
     /\.(?:test|spec)\.[cm]?js$/i.test(file))throw Error('请填写项目内的相对路径，例如 src/total.cjs')
  let full=fs.realpathSync.native(folder)
  if(full!==path.resolve(folder)||full===path.parse(full).root)throw Error('请使用本机项目的实际目录')
  for(const part of parts){
    full=path.join(full,part)
    const st=fs.lstatSync(full,{throwIfNoEntry:false})
    if(!st||st.isSymbolicLink()||fs.realpathSync.native(full)!==full)throw Error('请使用项目中的实际文件，核对路径与大小写')
  }
  const st=fs.statSync(full)
  if(!st.isFile()||st.nlink!==1||st.size>1024*1024)throw Error('请选择不超过 1 MiB 的常规源码文件')
  return digest(fs.readFileSync(full))
}
function preview(p,data,clean){
  if(!p.local||!p.folder)throw Error('需要可访问的本地项目')
  const file=String(data.file||'').trim().replaceAll('\\','/'),name=String(data.name||'').trim()
  const version=target(p.folder,file)
  if(name&&(!/^[A-Za-z_$][\w$]{0,77}$/.test(name)||['__proto__','prototype','constructor'].includes(name)))
    throw Error('请填写一个导出的函数名，默认导出请留空')
  const raw=String(data.examples||'').trim()
  if(!raw||Buffer.byteLength(raw)>16384)throw Error('请填写非空的 JSON 样例，最多 16 KiB')
  let rows
  try{rows=JSON.parse(raw)}catch{throw Error('样例不是有效的 JSON')}
  if(!Array.isArray(rows)||!rows.length||rows.length>24||rows.some(v=>!v||!Array.isArray(v.args)||v.args.length>16||!Object.hasOwn(v,'expected')||Object.keys(v).length!==2))
    throw Error('请提供 1 到 24 条样例，每条包含参数数组 args（最多 16 项）和预期值 expected')
  let json
  try{json=JSON.stringify(rows,(_k,v)=>{
    if(typeof v==='number'&&(!Number.isFinite(v)||Number.isInteger(v)&&!Number.isSafeInteger(v)))throw Error()
    return v
  })}catch{throw Error('嵌套过深或数字超出范围，请简化样例')}
  if(clean(json)!==json||clean(file)!==file||clean(name)!==name)throw Error('样例可能包含敏感信息，请改用虚构数据')
  const evidence=require('./test-evidence.cjs')
  const files=evidence.declared(data.evidenceFiles??[])
  if(clean(JSON.stringify(files))!==JSON.stringify(files))throw Error('请检查测试依据路径')
  // Only JSON string literals are interpolated. Example values are data, never JS expressions.
  const source=[
    "'use strict'",
    ...(files.length?['// probe-evidence: '+JSON.stringify(files)]:[]),
    "const {test}=require('node:test')",
    "const assert=require('node:assert/strict')",
    "const samples=JSON.parse("+JSON.stringify(json)+")",
    "const key="+JSON.stringify(name||'default'),
    "samples.forEach(({args,expected},i)=>test('Probe · 样例 '+(i+1),async()=>{",
    "  const mod=await import("+JSON.stringify('./'+file)+")",
    "  const fn=Object.hasOwn(mod,key)?mod[key]:mod.default!=null&&Object.hasOwn(mod.default,key)?mod.default[key]:undefined",
    "  assert.equal(typeof fn,'function','请核对模块路径和导出的函数名')",
    "  assert.deepStrictEqual(await fn(...args),expected)",
    "}))",""
  ].join('\n')
  const filename='probe-'+digest(source).slice(0,16)+'.test.cjs'
  const deps=evidence.previewEvidence(p.folder,filename,source)
  const hash=digest(JSON.stringify([p.id,p.folder,p.url,source,version,deps.stamp]))
  if(fs.existsSync(path.join(p.folder,filename)))throw Error('相同样例已存在，不会覆盖。请在巡检场景中选择 '+filename)
  if(p.cases.filter(c=>c.kind==='test'&&/^probe-[a-f0-9]{16}\.test\.cjs$/.test(c.file)).length>=32)throw Error('项目已有 32 组生成用例，请先整理')
  return {filename,hash,source,count:rows.length,evidenceFiles:deps.paths}
}
function add(p,data,clean){
  const v=preview(p,data,clean)
  if(!data.hash||data.hash!==v.hash||data.confirm!==p.id)throw Error('项目、源码或样例发生变化，请重新预览并确认')
  fs.writeFileSync(path.join(p.folder,v.filename),v.source,{encoding:'utf8',flag:'wx'})
  return {key:'test:'+v.filename,filename:v.filename,count:v.count}
}
module.exports={design,preview,add}