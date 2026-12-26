'use strict'
// One local linear SVM per application. This module neither executes actions
// nor contacts providers. Scores are decision margins, not probabilities.
;(function(root){
  const m=root.RouteWeights
  const classify=raw=>{
    if(!m||typeof raw!=='string')return null
    const norm=raw.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ')
    if(!norm||norm.length>1024)return null
    const text=Array.from(norm),counts=new Map(),scores=m.b.map(()=>0)
    for(let i=0;i<text.length;i++){
      let g=''
      for(let j=i;j<Math.min(i+m.n,text.length);j++){
        g+=text[j]
        if(Object.hasOwn(m.features,g))counts.set(g,m.binary?1:(counts.get(g)||0)+1)
      }
    }
    let sum=0
    for(const [word,n] of counts){
      const w=m.features[word],amount=w[0]*n
      sum+=amount*amount
      for(let j=0;j<scores.length;j++)scores[j]+=amount*w[1+j]
    }
    if(!sum)return null
    const order=scores.map((x,i)=>[x/Math.sqrt(sum)+m.b[i],m.labels[i]]).sort((a,b)=>b[0]-a[0])
    const margin=order[0][0]-order[1][0],score=order[0][0]
    return {label:order[0][1],margin,score,runnerUp:order[1][1],usable:margin>=.14&&score>-.48}
  }
  const x=Object.freeze({classify,decide,blocksStart,blocksWrite,trained:m?.trained??0})
  if(typeof module!=='undefined')module.exports=x
  else root.LocalRouting=x

  const pause=/^(?:请|先|现在|暂时|麻烦|帮我|\s)*(?:算了|停下|停止|先等|等一下|暂缓|暂停|取消|(?:别|暂不|不必|不要|请勿|禁止|切勿)(?:再|继续)?(?:动手|运行|执行|测试|检查|开跑|启动|触发))|^(?:please\s+)?(?:cancel|stop|wait|hold off|do nothing)\b/i
  // A draft can be edited locally while "don't run" remains in force.
  // Ignore project tags when checking at the execution boundary.
  function blocksStart(value,mode='suite'){
    if(mode==='manual')return false
    const raw=String(value||'').normalize('NFKC').replace(/【[^】\n]{1,8}】|\[(?:一般|紧急|低优先|必现|偶发|待确认)\]/g,' ').trim()
    const s=raw.replace(/(?<=[识分特级个类性判鉴区辨告离])别/g,'□')
    const halt=/(?:^|[，。；,;!?\s])(?:先|请|本次|暂时|现在|立即)*(?:暂停|中止|终止|先等|等一下|停一下|别动手|取消(?:本次)?(?:任务|排查|巡检|执行|操作|运行)|不再继续)(?:[，。；,;!?\s]|$|本次|这|操作|运行|任务)|\b(?:hold off|pause|cancel|abort|stop)\s+(?:this|the current|the pending|my)\s+(?:operation|task|run|job|request)\b/i
    if(halt.test(s))return true
    const draft=/(?:只|仅)(?:需|要|做|给|提供|保留|调整|编排|生成|规划|编辑|预览|修改)*(?:草稿|预览|方案|工作流|流程|步骤|计划)|(?:暂不|先不|禁止|不准|请勿|切勿|别|不必|不用|不要|无需)(?:再|真|实际|立即|马上|直接|现在|立刻|自动|继续|去){0,3}(?:运行|开跑|执行|跑(?:测试|巡检|用例|检查|回归)?|启动(?:流水线|巡检|测试|任务|检查|回归)?|触发|开始(?:测试|巡检|检查))|\b(?:no execution|draft only|preview only|(?:don['’]t|never|do not|without|avoid|no)\s+(?:actually |automatically )?(?:run|execute|executing|running|trigger|start|launch)\b)/i
    if(mode==='audit'&&/(?:静态|只读|仅排查|只分析|inspect|audit|read.only)/i.test(s)&&!/(?:暂停|停止|取消|中止|放弃|不要排查|禁止调用|不要调用|别分析)/.test(s))return false
    return pause.test(s)||draft.test(s)
  }
  // A tracking-only sentence is never a repair instruction. A negation
  // applies to the whole request even after a project name or issue title.
  const tracking=/\b(?:log|record|report|file|register|track|add|put|note|save|flag|mark)\b[^.?!;\n]{0,86}\b(?:bug|ticket|defect|issues?|tracker|tracking (?:board|list)|issue board|backlog|incident|severity|priority|status|problem|failure|glitch)\b|(?:跟踪|追踪|登记|记录|标记|更新|调整|设置|记入|记到|记下|标为|加进|收录).{0,30}(?:单的?状态|单的?级别|故障单|跟踪表|追踪表|工单|缺陷单|问题单|问题库|问题清单|优先级|必现|偶发|紧急)/i
  const trackingOnly=/(?<!(?:不要|禁止|不想|别|请勿|不必|不用|无需|不需要|勿|不应|不该|仅)\s*)(?:只是|仅仅|只|仅|光)(?:需|要|想)?\s*(?:登记|上报|跟踪|记录|记下|标记|更新.{0,20}单)|\b(?<!\b(?:not|don['’]t|never|avoid)\s+)(?:just|only|simply)\s+(?:log|track|record|register|report|file|add|note|mark)\b|\b(?:no need to|skip|without|do not|don['’]t|no)\s+(?:actually\s+)?(?:edit|write|test|run|fix|patch|repair|change|execut)\w*/i
  const negativeEdit=/(?:暂时|暂|目前|先|此次|本轮|此时|现在)?(?:暂不|先不|不进行|不打算|没打算|不希望|无权|尚无权限|不必|无需|不用|不需要|没有必要|不要求|不想|不要|别|禁止|没有授权|未授权|不得|不准)(?!(?:仅|只|光|单单))[^,;。!?\n]{0,28}?(?:修改|修正|修复|更改|改动|重构|写入|打补丁|替换|删除|清空|更新文件|动(?:手|码|代码|文件|源码|项目|仓库))|\b(?:no (?:need|reason|permission|authorization) (?:to|for)|(?:not|never) (?:asking|requesting|authorizing)(?: you)?(?: to| for)?|must not|don't|don’t|do not|without|avoid|hold off on|skip|refrain from)\s+(?!(?:only|just|merely)\b)(?:[\w-]{1,18}\s+){0,5}(?:edit|chang|modif|touch|writ|repair|fix|patch|delet|replac|commit|updat|alter|implement|apply|applying|refactor)\w*\b/i
  function blocksWrite(value){
    const s=String(value||'').normalize('NFKC').trim().replace(/(?<=[识分特级个类性判鉴区辨告离])别/g,'□')
    if(blocksStart(s)||negativeEdit.test(s)||tracking.test(s)&&trackingOnly.test(s))return true
    // Negating "only inspect" or "keep files unchanged" does not itself forbid writes.
    const readOnlyZh=/(?<!(?:不要|别|不必|不用|无需|不需要|勿|禁止)\s*)(?:(?:保持|保留)\s*(?:[^,。;:!?\r\n]{0,20}(?:项目|工程|仓库|工作区|工作树|代码库|代码|源码|文件夹?|目录|一切)(?:的?内容)?\s*)?(?:原样|不变)|(?:仅(?:限)?|只(?:需|想)?)(?:做|要|进行|给出|提供)?(?:回归|测试|复现|复测|查看|看|检查|查|分析|排查|审查|预览|报告|找|定位|核对|解释|诊断|给建议))/
    const readOnlyEn=/\b(?<!\b(?:not|don['’]t|never|avoid)\s+)(?:(?:keep|leave)\s+(?:[\w'-]+\s+){0,5}(?:workspace|worktree|working\s+(?:tree|directory)|repo(?:sitory)?|project|checkout|code(?:base)?|sources?|files?|folders?|directory|everything)\s+(?:untouched|unchanged|unmodified|intact|as[ -]is)|(?:only |just )(?:inspect|audit|review|test|diagnose|identify|explain|analy[sz]e|report|reproduce))\b/i
    const bannedZh=/(?:禁止|切勿|严禁|不要|不用|别|不许|不准|不必|不得|不允许|不需要|无需|先不|不想|请勿|勿|暂不|不可|(?<!能)不能|不)\s*(?:(?:直接|真的?|马上|现在|立刻|帮我|擅自|自动|实际|自行|再|动手|给我|去|(?:对[^,。;:!?\r\n]{1,24}?)?(?:进行|[做作]出?)|开始|尝试|任何)\s*){0,3}(?:改|调(?:整|用)|删|移[除动]|变更|更新|修|替换|重构|写|重写|重命名|碰|动(?:手|代码|项目|文件|源码|仓库|我的|现有)|落盘|安装|提交|执行|打补丁|应用补丁|部署|覆盖)|只读|不动|修复建议|建议.{0,6}修复/
    const bannedEn=/\b(?:(?:do not|don['’]t|never|without|no|avoid|must not)\s+(?:mak(?:e|ing)\s+)?(?:(?:ever|actually|automatically|any|source|directly|file)\s+){0,2}(?:fix|edit|alter|chang|modif|patch|writ|refactor|delet|mov|deploy|commit|run|repair|touch|updat|execut|replac|implement|apply)\w*|read[ -]?only|suggest|report only)\b/i
    return readOnlyZh.test(s)||readOnlyEn.test(s)||bannedZh.test(s)||bannedEn.test(s)
  }
  function decide(text){
    const full=String(text||'').trim()
    const noWrite=blocksWrite(full)
    const raw=full.replace(/^(?:(?:请|先|帮我)\s*)*(?:(?:不要|别|不必|不用|无需|请勿|不想|不应|不该|不需要)\s*(?:仅仅|只是|只|仅|光是|光)|(?:please\s+)?(?:do not|don['’]t|never)\s+(?:only|just|simply)\s+|跳过(?:新建|登记|编排|上报|创建)|(?:skip|instead of)\s+)[^，,。;；\n]{1,64}[，,。;；\n]+\s*(?=.{4,})/iu,'')
    if(!raw)return {label:'',source:'empty'}
    const p=classify(raw)
    const decision=(label,source)=>({label,source,margin:p?Number(p.margin.toFixed(3)):null})
    const has=r=>r.test(raw)
    const track=has(tracking)&&has(/跟踪|追踪|标记|登记|(?:状态|级别|优先级).{0,10}(?:标|记|调)|单的?状态|\b(?:ticket|defect tracker|issue board|issues?|tracker|backlog|incident|tracking|priority|severity)\b|(?:^|[.!?;,。；，]\s*)(?:(?:please|only|just|can you|could you|simply)\s+)*(?:log|record|report|file|register|track|note|flag|mark)\b/i)&&!has(/(?:不要|别|不想|不必|不需要)(?:登记|记录|跟踪|建单)|\b(?:do not|don['’]t|instead of|skip)\s+(?:track|log|record|file|register)\w*\b/i)
    if(track&&(noWrite||has(trackingOnly)||!has(/(?:修复|修好|改好|解决)|\b(?:fix|repair|resolve|patch|verify|run|test|debug)\b/i)))return decision('manual','rule')
    const note=has(/追踪表|缺陷库|登记簿|工单|记一条|记一笔|问题单|故障单|异常单|缺陷单|建单|开单|登记|记下|创建问题|记录.{0,9}(?:故障|缺陷|问题)|提个单|(?:仅|只|先)(?:上报|记录)|(?:加入|添加到)问题清单|标为|标记为|\b(?:ticket|file a bug|log (?:an?|this|the) .{0,36}(?:issue|error|bug|defect)|save (?:this|the) .{0,50}(?:error|bug|defect) for later|record (?:this|the) (?:issue|bug|failure)|report a bug)\b/i)
    const flow=has(/工作流|工作流程|巡检方案|质检流程|(?:检查|测试|巡检)(?:的)?顺序|(?:顺序|步骤).{0,12}(?:调换|对调|移到|挪到)|挪到.{0,15}(?:最后|最前)|(?:遇到|碰到).{0,20}(?:停止|跳过)|编排|失败即停|遇错停止|(?:调整|设置|配置|修改|规划|生成|编辑|改下|改个|改一改|重排).{0,18}(?:步骤|顺序|轮数|流程|流水线|计划|轮次)|\b(?:workflow|reorder|test plan|stop (?:on|after) failure)\b/i)

    if(note&&!has(/不要(?:登记|记录|记)|别记|不用记录|取消登记|don['’]t (?:file|log)/i))return decision('manual','rule')
    // A proposed order or a failure policy changes a draft only. Never
    // reinterpret "do not run" as consent to audit or test a project.
    const arrange=has(/(?:编排|调换|调整|设置|提前|推后|排列|重排|放到|放在|先后|移[到至]|改[为成]|设[为成]|排排|重新排|按顺序|挪到|置于|前置|后置|优先|最后|之前|之后|第[一二三四]步|中止条件|停止条件|失败即停)|\b(?:draft|reorder|adjust|rework|rearrange|plan|set|order|sequence|place|step|prioritiz\w*|swap|first|last)\b/i)
    const steps=has(/(?:工作流|流水线|步骤|先后顺序|执行顺序|失败策略|巡检顺序|巡检方案|流程|停止条件|中止条件|检查.{0,18}(?:检查|巡检))|\b(?:workflows?|steps?|sequence|test plan|inspection plan|execution order|stop (?:if|on)|abort conditions?)\b/i)
    const editing=arrange&&steps||p?.usable&&p.label==='workflow'&&p.margin>=.55&&(arrange||steps)
    if(editing&&!has(/^(?:先别|请勿|别|不要|禁止|暂不)(?:调整|修改|编辑|重排|编排|改动)|^(?:please )?(?:do not|don['’]t|never) (?:edit|change|adjust|modify)/i)&&
      !has(/^(?:开始|直接|立即|马上)?(?:运行|执行|开跑|启动)|^(?:please )?(?:run|start|execute)\b/i))return decision('workflow',steps?'rule':'svm')
    if(pause.test(full)){
      // Draft-only workflow changes are safe suggestions. No task is started.
      const edit=/(?:调整|编排|改(?:为|成)|设置|调换|重排|移到|调到|挪到|排到|reorder|move|swap)/i
      const tail=full.split(/[,，;；。\n]+/).slice(1).join(' ')
      if(tail&&edit.test(tail)&&!pause.test(tail)&&/(?:巡检|流程|方案|工作流|轮数|场景|步骤|次序|顺序|失败|报错|workflow|steps?)/i.test(tail))return decision('workflow','guard')
      return decision('','guard')
    }
    if(!noWrite&&has(/\b(?:run|perform|execute|verify|check|test)\b.{1,90}\b(?:before|followed by|prior to|and then|after which)\b.{2,90}|(?:先跑|先检查|先测).{1,50}(?:接着|然后|再(?:跑|测|验|检查)).{1,50}/i))return decision('workflow','rule')
    if(flow&&!has(/^(?:立即|开始|执行|直接跑|运行|run |start )/i))return decision('workflow','rule')
    if(has(/^(?:算了|停止|停下|先别(?:运行|开始|执行|测试)|取消|等一下|暂停|先等|不要(?:运行|执行|测试|检查))|^(?:cancel|stop|wait|hold off)\b/i))return decision('','guard')
    if(noWrite&&has(/(?:只跑|仅跑|只运行|只执行|跑一下|执行一下).{0,20}(?:测试|回归|巡检|用例)|\brun (?:only )?.*tests\b/i))return decision('suite','guard')
    if(blocksStart(full,'audit')&&noWrite&&has(/读一下|静态|看看|定位|查查|诊断|分析|inspect|read (?:the )?code|review/i)&&!pause.test(full))return decision('audit','guard')
    if(blocksStart(full,'audit'))return decision('','guard')
    if(noWrite)return decision(p?.label==='manual'&&p.usable?'manual':'audit','guard')
    if(has(/^(?:帮我|现在|请|麻烦|先)*(?:修正|修复|修好|改好|改掉|修一下|解决|改正)(?!过|后的|的|之后的|完的)|(?:复现|定位|找到|查明|确认|模型).{0,14}(?:修好|修复|修正|修一下|改掉)|(?:搞定|修正|改好|修复|解决|消除|改掉|改(?:动)?(?:源?代码|程序|实现|逻辑)).{0,40}(?:回归|复测|再测|验证|再跑|测试|重跑)|(?:修一下|修一修|改下).{0,8}(?:问题|故障|报错|异常)/)&&!has(/之前|已经|已修|修复的|修好后的|验证(?:一下)?修复|检查(?:一下)?修复|修复过|修复之后的|修复完了|修复结果|修复方案|修复建议/))return decision('cycle','rule')
    const verification=has(/(?:修复|修好|修了|修改|改完|补丁|修正)(?:的|后|之后|完|好的|过的|完的|结果)|\b(?:after .{0,12}(?:fix|patch)|verify the (?:fix|patch))\b/i)
    if(!verification&&has(/(?:并|和|再|然后|直接|自动|给我|帮我|尝试|实际)(?:把.*)?(?:修好|修复|改掉|修改|修正|打补丁|解决)|(?:修好|修复|修正|解决|改好|改掉).{0,12}(?:复测|再测|测试|回归|验证)|\b(?:fix and|repair and|patch and|apply a fix|fix the bug|fix .+ and (?:verify|retest|run))\b/i))return decision('cycle','rule')
    if(verification&&has(/验证|复测|重跑|再跑|检查|回归|retest|rerun|verify/i)&&!has(/先修|请修|再修|帮我修/))return decision('suite','rule')
    if(has(/只告诉我|代码审查|严重程度|审阅|为什么|只做分析|根因|查找原因|检查.{0,12}源码|定位.{0,7}原因|\b(?:explain|diagnose|review|root cause|why does|inspect)\b/i))return decision('audit','rule')
    if(has(/(?:例行|常规|自动|全量)(?:自检|检查|测试|巡检|回归)|重跑用例|重跑测试/))return decision('suite','rule')
    if(p?.label==='cycle'&&(!p.usable||p.margin<.25||!has(/修|改|解决|补丁|纠正|消除|处理好|搞定|fix|repair|patch|resolve|correct|make .+ pass/i)))return decision('','unsure')
    return p?.usable?decision(p.label,'svm'):decision('','unsure')
  }
})(typeof module!=='undefined'?{RouteWeights:require('./route-weights.js')}:globalThis)
