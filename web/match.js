'use strict'
function locate(text,rows){
  const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s_.\-\\/]+/g,'')
  const input=norm(text)
  if(!input)return []
  const hits=[]
  for(const row of rows){
    const words=[row.name,...(row.keywords||row.aliases||[]),row.folder?.split(/[\\/]/).pop()].filter(Boolean)
    for(const word of words){
      const value=norm(word)
      if(value.length<2||!input.includes(value))continue
      if(/^[a-z]{2,4}$/.test(value)&&!new RegExp('(^|[^a-z0-9])'+value+'([^a-z0-9]|$)','i').test(text))continue
      hits.push({row,value})
    }
  }
  return [...new Set(hits.filter(h=>!hits.some(g=>g.value!==h.value&&g.value.includes(h.value))).map(h=>h.row))]
}
if(typeof module!=='undefined')module.exports=locate
