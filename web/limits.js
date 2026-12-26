'use strict'
// Shared between the workflow editor, planner and persisted workspace.
;((root)=>{
  const normal=256,maximum=10000,items=20000
  function limit(value=normal){
    if(!Number.isSafeInteger(value)||value<1||value>maximum)throw Error('轮数上限须为 1 至 '+maximum+' 的整数')
    return value
  }
  function batch(rounds,cap=normal,count=1){
    limit(cap)
    if(!Number.isSafeInteger(rounds)||rounds<1||rounds>cap)throw Error('本次可执行 1 至 '+cap+' 轮，可在「轮数设置」中调整上限')
    if(!Number.isSafeInteger(count)||count<0)throw Error('工具数量必须为非负整数')
    if(count*rounds>items)throw Error('本批超过 '+items+' 项检查，请拆分场景或轮次')
    return rounds
  }
  const config=Object.freeze({normal,maximum,items,limit,batch})
  if(typeof module!=='undefined')module.exports=config
  else root.RoundLimits=config
})(globalThis)
