'use strict'
function locate(text,rows){
  const normalize=s=>s.normalize('NFKC').toLowerCase()
  const raw=normalize(text),offsets=[]
  const input=raw.replace(/[\s_.\-\\/]+|[^\s_.\-\\/]/g,(token,i)=>{
    if(/^[\s_.\-\\/]/.test(token))return ''
    offsets.push(i)
    return token
  })
  if(!input)return []
  const hits=[]
  for(const row of rows){
    const words=[row.name,...(row.keywords||row.aliases||[]),row.folder?.split(/[\\/]/).pop()].filter(Boolean)
    for(const word of new Set(words)){
      const value=normalize(word).replace(/[\s_.\-\\/]+/g,'')
      if(value.length<2)continue
      for(let start=input.indexOf(value);start>=0;start=input.indexOf(value,start+1)){
        const end=start+value.length
        if(/^[a-z0-9]/.test(value)&&/[a-z0-9]/.test(raw.charAt(offsets[start]-1)))continue
        if(/[a-z0-9]$/.test(value)&&/[a-z0-9]/.test(raw.charAt(offsets[end-1]+1)))continue
        hits.push({row,start,end})
      }
    }
  }
  // Remove nested matches only at the same occurrence. “Probe 和 Probe Pro” means both.
  hits.sort((a,b)=>a.start-b.start||b.end-a.end)
  const found=new Set()
  let far=-1,left=-1
  for(const h of hits){
    if(h.end<far||h.end===far&&h.start!==left)continue
    far=h.end;left=h.start
    found.add(h.row)
  }
  return [...found]
}
if(typeof module!=='undefined')module.exports=locate
