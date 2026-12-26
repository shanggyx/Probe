'use strict'
// Files stay in this renderer. No path, bytes, or object URL enters a job,
// a model prompt, the workspace, a saved issue or an export.
;(()=>{
  const file=document.getElementById('shotFiles'),row=document.getElementById('shots')
  const pick=document.getElementById('pickShots'),box=document.getElementById('modal')
  const supported=new Set(['image/jpeg','image/webp','image/png','image/gif','image/bmp','image/avif'])
  let current='',files=[]
  const address=p=>p?JSON.stringify([p.id,p.folder,p.url]):''
  function clear(){
    if(box.classList.contains('shot-open'))box.close()
    for(const item of files)URL.revokeObjectURL(item.url)
    files=[];row.replaceChildren();row.hidden=true
  }
  function bind(p){
    const key=address(p)
    if(key!==current){clear();current=key}
  }
  function controls(){
    row.replaceChildren()
    row.hidden=!files.length
    if(!files.length)return
    const list=document.createElement('div')
    list.className='shot-list'
    for(const [i,item] of files.entries()){
      const b=document.createElement('button'),img=document.createElement('img')
      b.type='button';b.dataset.shot=i
      b.title='预览 '+item.file.name
      img.alt=item.file.name;img.src=item.url;img.draggable=false
      b.append(img);b.onclick=()=>open(i)
      list.append(b)
    }
    const label=document.createElement('span'),reset=document.createElement('button')
    label.textContent=files.length+' 张 · 仅本地预览，不发送、不保存'
    reset.type='button';reset.id='clearShots';reset.textContent='清空'
    reset.onclick=()=>{clear();pick.focus()}
    row.append(list,label,reset)
  }
  function accept(list){
    if(box.open||view!=='home'||!project)return
    bind(project)
    let bytes=files.reduce((s,x)=>s+x.file.size,0),count=0
    for(const f of list){
      if(!supported.has(f.type)||!f.size||f.size+bytes>48*1024*1024||files.length>=12)continue
      bytes+=f.size;count++
      files.push({file:f,url:URL.createObjectURL(f)})
    }
    controls()
    if(count!==list.length)notice('已跳过不支持或超限的文件。最多 12 张位图，共 48 MB。')
  }
  function open(index){
    if(!current||address(project)!==current)return
    const group=files.slice(),key=current
    dialog('查看图片','<div id="shotStage" tabindex="0"><img id="shotLarge" draggable="false"><span id="shotProblem" hidden>此图片加载失败，请检查格式。</span></div>'+
      '<div class="shot-footer"><span id="shotName"></span><button id="shotZoom">原始尺寸</button></div>')
    box.classList.add('shot-open')
    const stage=document.getElementById('shotStage'),zoom=document.getElementById('shotZoom')
    const problem=document.getElementById('shotProblem')
    let image=document.getElementById('shotLarge')
    function toggle(){
      const full=stage.classList.toggle('shot-original')
      zoom.textContent=full?'适应窗口':'原始尺寸'
      stage.scrollTo((stage.scrollWidth-stage.clientWidth)/2,(stage.scrollHeight-stage.clientHeight)/2)
    }
    zoom.onclick=toggle
    function show(n,step){
      if(key!==current||!group[n]||!box.open)return box.close()
      const entry=group[n],next=document.createElement('img')
      stage.classList.remove('shot-original')
      stage.scrollTo(0,0);problem.hidden=true;zoom.disabled=true;zoom.textContent='原始尺寸'
      document.getElementById('shotName').textContent=entry.file.name
      next.id='shotLarge';next.alt=entry.file.name;next.draggable=false
      next.ondblclick=toggle
      next.onload=()=>{if(image===next&&box.open)zoom.disabled=false}
      next.onerror=()=>{if(image===next&&box.open){problem.hidden=false;next.hidden=true}}
      image.replaceWith(next);image=next;image.src=entry.url
      PreviewArrows.show(box,box,group.length,n,show)
      if(step)PreviewArrows.focus(box,step)
    }
    show(index)
    box.addEventListener('close',()=>{
      if(box.open)return
      box.classList.remove('shot-open')
      PreviewArrows.clear(box)
      box.replaceChildren()
    },{once:true})
  }
  pick.onclick=()=>file.click()
  file.onchange=()=>{accept(Array.from(file.files));file.value=''}
  window.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault()})
  window.addEventListener('drop',e=>{
    if(!e.dataTransfer?.types.includes('Files'))return
    e.preventDefault();accept(Array.from(e.dataTransfer.files))
  })
  document.getElementById('request').addEventListener('paste',e=>{
    const images=[...e.clipboardData.files].filter(f=>supported.has(f.type))
    if(images.length){e.preventDefault();accept(images)}
  })
  window.addEventListener('pagehide',clear)
  window.ShotPreview=Object.freeze({bind})
})()
