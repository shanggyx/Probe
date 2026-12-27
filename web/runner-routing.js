'use strict'
// Keep the SVM's intent independent of installed clients. Recommendations
// are previews, never permission to run a different tool or broaden scope.
;((root)=>{
  const order={
    project:['codex','cursor','agy','gemini','deepseek-api','gpt-api','gemini-api'],
    file:['cursor','gemini','deepseek-api','gpt-api','gemini-api','agy'],
    workflow:['gemini','deepseek-api','gpt-api','gemini-api','cursor','agy','codex']
  }
  const names={codex:'codex',cursor:'cursor',antigravity:'agy',agy:'agy',gemini:'gemini-api','gemini cli':'gemini','gemini api':'gemini-api',gpt:'gpt-api',deepseek:'deepseek-api'}
  // A prohibition is an exclusion, not permission to pick the same default.
  // Scan every directive so “不要使用 Codex，改用 Cursor” retains both clauses.
  function constraints(value){
    const text=String(value||'').normalize('NFKC')
    const excluded=new Set()
    let wanted='',last=0,negative=false
    const namesPattern=/\b(?:gemini[ \t_-]*(?:cli|api)|codex|cursor|antigravity|agy|gemini|gpt|deepseek)(?![a-z0-9_])/ig
    for(const match of text.matchAll(namesPattern)){
      const prefix=text.slice(last,match.index).trimEnd()
      const skip=/(?:不再|不要|禁止|请勿|不许|不用再|不允许|别|避免|不|勿|无需)(?:再|继续|直接)?\s*(?:使用|选用|采用|调用|用|走|交给|指定|通过|切换到|让)$|(?:排除|禁用|停用|跳过|避开)$|\b(?:(?:do\s+not|don['’]t|never|avoid|without)\s+(?:use|using|via)|avoid|except|without|exclude|no)$/i.test(prefix)
      const choose=/(?:请用|使用|改用|只用|选用|交给|指定|通过|切换到|^用|[，,。；;：:\s]用|\b(?:use|via|using))$/i.test(prefix)
      if(!skip&&!choose&&!(negative&&/^\s*(?:(?:cli|api)\s*)?(?:、|,|和|与|以及|或|and|or)$/i.test(prefix)))continue
      const id=names[match[0].toLowerCase().replace(/^gemini[ \t_-]*(api|cli)$/,'gemini $1')]
      last=match.index+match[0].length
      negative=skip||!choose
      if(negative)excluded.add(id)
      else if(!wanted)wanted=id
    }
    return {wanted,excluded:[...excluded]}
  }
  function checkChoice(text,id){
    const {wanted,excluded}=constraints(text)
    if(excluded.includes(id))throw Error('要求中已排除此执行器，请重新选择，或修改要求。')
    if(wanted&&wanted!==id)throw Error('要求中指定的执行器和当前选择不同，请修改要求或重新选择执行器。')
  }
  function scope(label,text){
    if(label==='workflow')return 'workflow'
    if(!['audit','cycle','repair'].includes(label))return 'local'
    if(/整个项目|项目级|跨文件|全项目|多文件|whole project|cross.file/i.test(text))return 'project'
    return /单文件|这[个份]文件|\.(?:[cm]?[jt]sx?|py|go|rs|java|css|html|cpp|cs|rb|php)\b|single.file/i.test(text)?'file':'project'
  }
  function select(label,text,providers,previousScope){
    const kind=previousScope==='file'?'file':['project','workspace'].includes(previousScope)?'project':scope(label,text)
    if(kind==='local')return {kind}
    const {wanted,excluded}=constraints(text)
    const available=id=>!excluded.includes(id)?providers.find(p=>p.id===id&&p.ready&&(!p.status||p.status==='enabled')):undefined
    const runner=wanted?available(wanted):order[kind].map(available).find(Boolean)
    let reason=''
    if(wanted&&excluded.includes(wanted))reason='执行器的指定和排除要求冲突，请修改要求。'
    else if(!runner)reason=wanted?'指定执行器不可用，请先接入或修改要求。':
      kind==='project'?'请先接入可用的客户端或 API。':
      kind==='workflow'?'暂无可用执行器，仍可手动编排工作流。':'没有可用的单文件执行器，请检查执行器设置。'
    else if(kind==='project'&&runner.id.endsWith('-api'))reason='按描述在本机定位，确认后只发送勾选的源码。'
    else if(kind==='file'&&runner.id==='codex')reason='Codex 使用项目范围，请核对权限。'
    return {kind,wanted,excluded,runner,reason}
  }
  const api=Object.freeze({scope,select,checkChoice})
  if(typeof module!=='undefined')module.exports=api
  else root.RunnerRouting=api
})(globalThis)
