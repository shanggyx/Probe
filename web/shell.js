'use strict'
// Draw the Windows caption below the modal top layer, including full-screen previews.
const DesktopShell=(()=>{
  const graphics={
    sidebar:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M9 4v16',
    back:'M14 6l-6 6 6 6',forward:'M10 6l6 6-6 6',
    news:'M4 13V6h5l10-4v15l-10-4H4z M9 6v7 M5 13l2 8h4l-2-8 M22 8v3',
    settings:'M10 3h4l.7 2.3 2.1 1.2 2.4-.5 2 3.5-1.7 1.8v2l1.7 1.8-2 3.4-2.4-.5-2.1 1.1L14 21h-4l-.7-1.9L7.2 18l-2.4.5-2-3.4 1.7-1.8v-2L2.8 9.5l2-3.5 2.4.5 2.1-1.2z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0'
  }
  const pages=[]
  let cursor=-1,menuIndex=-1,restore,drag
  const min=88,normal=120,max=480
  function load(key){
    try{return localStorage.getItem('shell.'+key)}catch{return null}
  }
  function remember(key,value){
    try{localStorage.setItem('shell.'+key,String(value))}catch{}
  }
  let height=Number(load('height'))||normal
  function size(value,save=true){
    height=Math.max(min,Math.min(max,Math.round(value)))
    const grip=$('resizeGrip')
    $('request').style.height=height+'px'
    grip.setAttribute('aria-valuenow',height)
    grip.setAttribute('aria-valuetext',height+' 像素')
    if(save)remember('height',height)
  }
  function bindGrip(){
    const grip=$('resizeGrip')
    grip.setAttribute('aria-valuemin',min)
    grip.setAttribute('aria-valuemax',max)
    size(height,false)
    grip.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return
      grip.setPointerCapture(e.pointerId)
      drag={id:e.pointerId,y:e.clientY,height}
    }
    // A busy compositor can coalesce the last move. Commit the release position too.
    grip.onpointermove=grip.onpointerup=e=>{
      if(drag?.id===e.pointerId)size(drag.height+e.clientY-drag.y,false)
    }
    grip.onlostpointercapture=e=>{
      if(drag?.id===e.pointerId){drag=null;remember('height',height)}
    }
    grip.ondblclick=()=>size(normal)
    grip.onkeydown=e=>{
      const n={ArrowUp:height-16,ArrowDown:height+16,Home:normal,End:max}[e.key]
      if(typeof n==='number'){e.preventDefault();size(n)}
    }
  }
  function side(open){
    document.body.classList.toggle('side-hidden',!open)
    // Keep a single live region. Its space belongs to the sidebar, or a
    // separate bottom row when collapsed, never to a floating hit target.
    const notices=$('toast').parentElement
    if(open)$('sideTools').before(notices)
    else document.querySelector('main').after(notices)
    $('toggleSide').setAttribute('aria-expanded',String(open))
    $('toggleSide').title=(open?'收起':'展开')+'侧栏 (Ctrl+B)'
    remember('sidebar',open)
  }
  function track(){
    const key=view==='report'?'run/'+current.id:view
    if(pages[cursor]!==key){
      pages.splice(++cursor,Infinity,key)
      if(pages.length>80){pages.shift();cursor--}
      document.querySelector('main').scrollTop=0
      dismissNotice()
    }
    $('prevPage').disabled=cursor<=0
    $('nextPage').disabled=cursor>=pages.length-1
  }
  async function go(delta){
    const next=cursor+delta,key=pages[next]
    if(!key)return
    const origin=cursor
    const result=key.startsWith('run/')?await api('run',{id:key.slice(4)}):null
    if(origin!==cursor||document.querySelector('dialog[open]'))return
    cursor=next
    if(result){current=result;index=0;following=true;view='report'}
    else{view=key;filter={}}
    dismissNotice()
    document.querySelector('main').scrollTop=0
    draw()
  }
  const menus=[
    ['文件',[['接入项目','add'],['项目管理','manage'],['设置','preferences','Ctrl+,']]],
    ['编辑',[['撤销','undo','Ctrl+Z'],['重做','redo','Ctrl+Y'],null,['剪切','cut','Ctrl+X'],['复制','copy','Ctrl+C'],['粘贴','paste','Ctrl+V'],['全选','selectAll','Ctrl+A']]],
    ['视图',[['切换侧栏','toggle','Ctrl+B'],null,['调试工作台','home'],['问题清单','issue'],['运行历史','history']]],
    ['帮助',[['更新日志','changelog'],['键盘快捷键','keys'],['关于 Probe','about']]]
  ]
  const triggers=()=>Array.from($('menuBar').children)
  function hideMenu(focus=true){
    if(menuIndex<0)return
    triggers()[menuIndex].setAttribute('aria-expanded','false')
    menuIndex=-1
    $('menuLayer').hidden=true
    if(focus&&restore?.isConnected)restore.focus({preventScroll:true})
  }
  function showMenu(i,last=false){
    if(menuIndex<0)restore=document.activeElement
    hideMenu(false)
    menuIndex=i
    const trigger=triggers()[i],list=$('menuItems')
    trigger.setAttribute('aria-expanded','true')
    $('menuLayer').hidden=false
    list.setAttribute('aria-label',menus[i][0])
    list.style.left=trigger.getBoundingClientRect().left+'px'
    list.innerHTML=menus[i][1].map(row=>row?
      '<button role="menuitem" data-cmd="'+row[1]+'">'+row[0]+'<small>'+(row[2]||'')+'</small></button>':'<hr>').join('')
    const rows=list.querySelectorAll('button')
    rows[last?rows.length-1:0].focus()
  }
  async function action(cmd){
    hideMenu()
    if(document.querySelector('dialog[open]'))return
    if(cmd==='back'||cmd==='forward')return go(cmd==='back'?-1:1)
    if(cmd==='toggle')return side(document.body.classList.contains('side-hidden'))
    if(cmd==='add')return addForm()
    if(Object.hasOwn(nav,cmd))return handle('nav',cmd)
    if(cmd==='preferences')return settings()
    if(cmd==='changelog')return changelog()
    if(cmd==='keys')return dialog('键盘快捷键','<div class="shortcutList">'+
      [['切换侧栏','Ctrl+B'],['打开设置','Ctrl+,'],['后退 / 前进','Alt+← / →'],['聚焦应用菜单','F10'],['调整输入高度','选中手柄后按 ↑ / ↓'],['恢复默认高度','选中手柄后按 Home'],['关闭对话框或菜单','Esc']]
        .map(([title,keys])=>'<div>'+title+'<kbd>'+keys+'</kbd></div>').join('')+'</div>')
    if(cmd==='about')return dialog('关于 Probe','<div class="about"><img src="./icon.png" alt=""><div><h3>Probe · 探针</h3><p>版本 '+esc(db.version)+' · Windows x64</p></div></div><p>项目巡检、问题跟踪与修复复测</p><div class="actions">'+btn('close','完成','','primary')+'</div>')
    return api('edit',{command:cmd})
  }
  const run=cmd=>action(cmd).catch(err=>notice(err.message))
  function bindMenu(){
    $('menuBar').innerHTML=menus.map(([title])=>'<button role="menuitem" aria-haspopup="menu" aria-expanded="false">'+title+'</button>').join('')
    triggers().forEach((el,i)=>{
      el.onmousedown=e=>e.preventDefault()
      el.onclick=()=>menuIndex===i?hideMenu():showMenu(i)
      el.onmouseenter=()=>{if(menuIndex!==-1&&menuIndex!==i)showMenu(i)}
      el.onkeydown=e=>{
        if(menuIndex>=0)return
        if(['ArrowDown','ArrowUp'].includes(e.key)){
          e.preventDefault();e.stopPropagation();showMenu(i,e.key==='ArrowUp')
        }
        if(['ArrowLeft','ArrowRight'].includes(e.key)){
          e.preventDefault();triggers()[(i+(e.key==='ArrowRight'?1:-1)+menus.length)%menus.length].focus()
        }
      }
    })
    $('menuLayer').onclick=e=>{
      const cmd=e.target.closest('[data-cmd]')?.dataset.cmd
      if(cmd)run(cmd)
      else if(e.target===$('menuLayer'))hideMenu()
    }
    window.addEventListener('blur',()=>hideMenu(false))
    window.addEventListener('resize',()=>hideMenu())
    document.addEventListener('keydown',e=>{
      if(e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return
      if(menuIndex>=0){
        const rows=[...$('menuItems').querySelectorAll('button')]
        if(e.key==='Escape'||e.key==='Tab'||e.key==='F10')hideMenu()
        else if(['ArrowLeft','ArrowRight'].includes(e.key))showMenu((menuIndex+(e.key==='ArrowRight'?1:-1)+menus.length)%menus.length)
        else if(['ArrowDown','ArrowUp'].includes(e.key))rows[(rows.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length].focus()
        else return
        e.preventDefault()
        return
      }
      if(e.shiftKey||e.metaKey||e.repeat)return
      if(e.key==='F10'){e.preventDefault();showMenu(0);return}
      const cmd=e.ctrlKey&&!e.altKey?({b:'toggle',',':'preferences'})[e.key.toLowerCase()]:
        e.altKey&&!e.ctrlKey?({ArrowLeft:'back',ArrowRight:'forward'})[e.key]:null
      if(cmd){e.preventDefault();run(cmd)}
    })
  }
  let status='尚未检查',release,working=false
  let automatic=load('autoUpdate')!=='false'
  const updatesTimer=createUpdateSchedule({
    check:checkUpdate,enabled:()=>automatic,ready:()=>!working,
    waiting:auto=>{
      status=auto?'当前离线，联网后自动检查':'当前离线，请联网后重试'
      renderStatus()
    }
  })
  function renderStatus(){
    const trigger=document.querySelector('#sideTools [data-do=changelog]')
    if(trigger){
      trigger.classList.toggle('hasUpdate',!!release)
      trigger.title=release?'发现新版 v'+release.version:'查看更新日志'
    }
    if(!$('updateStatus'))return
    $('updateStatus').textContent=status
    $('checkUpdate').disabled=working
    $('checkUpdate').textContent=working?'请稍候…':'检查更新'
    $('installOptions').hidden=!release
    if(release){
      $('installDelta').textContent=release.installed?'增量更新并重启 · '+(release.size/1048576).toFixed(1)+' MB':'便携版请使用安装版升级'
      $('installDelta').disabled=working||!release.installed
      $('installFull').disabled=working||!release.installed
    }
  }
  async function checkUpdate(manual){
    if(working)return false
    if(!manual&&!automatic)return
    working=true;status='正在检查新版本…';renderStatus()
    try{
      const r=await api('checkUpdate')
      release=r.available?r:null
      const when=new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})
      const result=release?'发现 v'+r.version:r.failed?'未发现更高版本':'已是最新版本'
      status=when+' · '+result+'（'+r.source+'）'+(r.failed?' · '+r.failed+' 清单不可用':'')
      return navigator.onLine
    }catch(e){release=null;status=e.message;return false}
    finally{working=false;renderStatus()}
  }
  async function install(full){
    if(!release||working)return
    working=true
    const before=status
    status='正在核对更新信息…';renderStatus()
    try{
      const res=await api('installUpdate',{version:release.version,full})
      status=res.cancelled?before:'正在启动安装程序…'
    }catch(e){status=e.message}
    finally{working=false;renderStatus()}
  }
  function updates(settings){
    return '<section class="updatePanel"><div class="updateHeader"><div><b>应用更新</b><small>当前版本 v'+esc(db.version)+'</small></div><button id="checkUpdate">检查更新</button></div>'+
      '<div id="updateStatus" role="status"></div><div id="installOptions" hidden><button id="installDelta" class="primary"></button><button id="installFull" class="flat">完整安装</button></div>'+
      (settings?'<label class="autoUpdates"><input type="checkbox" id="autoUpdate" '+(automatic?'checked':'')+'>自动检查更新</label><small>启动后及每 6 小时检查一次，离线时顺延至恢复联网。安装前需确认。</small>':'')+'</section>'
  }
  function bindUpdates(){
    $('checkUpdate').onclick=()=>updatesTimer.manual()
    $('installDelta').onclick=()=>install(false)
    $('installFull').onclick=()=>install(true)
    renderStatus()
  }
  function settings(){
    const choices=RunnerManager.defaults(db.defaultProvider)
    dialog('设置',
      updates(true)+'<div class="prefs"><h3>工作台</h3>'+
      '<label>默认执行器<select id="defaultRunner">'+choices+'</select></label>'+
      '<p class="muted">修改后同时用于当前工作台和下次启动，单次切换不会改写默认值。</p>'+
      '<label>本机轮数上限<input id="prefLimit" type="number" min="1" max="'+RoundLimits.maximum+'" value="'+db.maxRounds+'"></label>'+
      '<p class="muted">可设 1 至 10,000 轮，每批最多 20,000 项检查。降低上限会重置超限的临时轮数。</p>'+
      '<label>输入区高度<select id="prefHeight">'+[...new Set([min,normal,180,240,height])].sort((a,b)=>a-b).map(n=>opt(n,n+' px'+(n===normal?' · 默认':''),height)).join('')+'</select></label>'+
      '<div class="apiPrefLink"><div>执行器与接口<p>管理 CLI 客户端和 API 服务</p></div><div class="runnerLinks">'+btn('runners','执行器管理')+btn('connections','接口设置')+'</div></div>'+
      '<details id="runnerSummary">'+RunnerManager.summary()+'</details><p class="muted">更改设置不会发起模型调用。修复写入仍需单独授权。</p></div>'+
      '<div class="actions">'+btn('close','取消')+'<button class="primary" id="savePrefs">保存设置</button></div>')
    bindUpdates()
    const save=$('savePrefs')
    save.onclick=async()=>{
      if(save.disabled)return
      save.disabled=true
      const form=$('modal'),cancel=e=>e.preventDefault()
      form.addEventListener('cancel',cancel)
      const controls=[...form.querySelectorAll('input,select,button[data-do]')]
      controls.forEach(el=>el.disabled=true)
      try{
        const defaultProvider=$('defaultRunner').value
        const maxRounds=RoundLimits.limit(Number($('prefLimit').value))
        if(defaultProvider!==db.defaultProvider||maxRounds!==db.maxRounds){
          await api('preferences',{defaultProvider,maxRounds})
          if(defaultProvider!==db.defaultProvider)provider=defaultProvider
          db.defaultProvider=defaultProvider
          applyLimit(maxRounds)
        }
        if(automatic!==$('autoUpdate').checked){
          automatic=$('autoUpdate').checked
          remember('autoUpdate',automatic)
          if(!automatic&&status.includes('联网后自动检查'))status='已关闭自动检查'
          updatesTimer.start(1500)
        }
        size(Number($('prefHeight').value))
        form.close()
        if($('provider'))RunnerManager.refreshSelection()
        if(view==='home'&&project){scenario();routeHint()}
        notice('设置已保存')
      }catch(err){notice(err.message)}
      finally{
        form.removeEventListener('cancel',cancel)
        controls.forEach(el=>el.disabled=false)
        save.disabled=false
      }
    }
  }
  async function changelog(){
    dialog('更新日志',updates(false)+'<section id="releases">正在读取版本记录…</section>')
    bindUpdates()
    const root=$('releases')
    const source=await api('changelog')
    if(!root.isConnected)return
    root.innerHTML=source.replace(/\r/g,'').split(/^## v/m).slice(1).map((part,i)=>{
      const [version,...lines]=part.trim().split('\n')
      return '<details'+(i?'':' open')+'><summary>v'+esc(version)+(version===db.version?'<small>当前版本</small>':'')+'</summary>'+
        lines.filter(Boolean).map(line=>line.startsWith('### ')?'<h3>'+esc(line.slice(4))+'</h3>':
          '<p>'+esc(line.replace(/^- /,'• '))+'</p>').join('')+'</details>'
    }).join('')
  }
  function caption(){
    if(!window.probe.windows)return
    const host=document.createElement('div')
    host.id='captionButtons'
    $('titlebar').append(host)
    const draw=(el,title,d)=>{
      el.setAttribute('aria-label',title)
      el.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="'+d+'"/></svg>'
    }
    function control(command,title,d){
      const el=document.createElement('button')
      el.id='win-'+command
      draw(el,title,d)
      el.onclick=()=>{
        if(!document.querySelector('dialog[open]'))api('caption',{command}).catch(err=>notice(err.message))
      }
      host.append(el)
      return el
    }
    control('minimize','最小化','M2 8h12')
    const max=control('maximize','最大化','M2.5 2.5h11v11h-11z')
    control('close','关闭窗口','M2.5 2.5l11 11m0-11l-11 11')
    const sync=full=>draw(max,full?'向下还原':'最大化',full?'M2.5 5.5h8v8h-8z M5.5 5.5v-3h8v8h-3':'M2.5 2.5h11v11h-11z')
    window.probe.onCaption(sync)
    api('caption',{command:'state'}).then(s=>sync(s.maximized))
  }
  function init(){
    caption()
    Object.assign(paths,graphics)
    $('windowTools').innerHTML=[
      ['toggleSide','sidebar','切换侧栏','toggle'],['prevPage','back','后退','back'],['nextPage','forward','前进','forward']
    ].map(([id,key,label,cmd])=>'<button id="'+id+'" data-cmd="'+cmd+'" title="'+label+'" aria-label="'+label+'">'+icon(key)+'</button>').join('')
    $('windowTools').onclick=e=>{
      const entry=e.target.closest('[data-cmd]')
      if(entry&&!entry.disabled)run(entry.dataset.cmd)
    }
    $('sideTools').innerHTML=btn('changelog',icon('news')+'更新日志')+btn('preferences',icon('settings')+'设置<small>Ctrl+,</small>')
    side(load('sidebar')!=='false')
    bindMenu()
    bindGrip()
    updatesTimer.start(3500)
  }
  return {init,track,action}
})()
