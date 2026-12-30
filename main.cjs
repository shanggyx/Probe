'use strict'
const {app,BrowserWindow,ipcMain,dialog,Menu,clipboard}=require('electron')
const path=require('node:path')
const fs=require('node:fs')
const {pathToFileURL}=require('node:url')
app.setName('Probe')
const exeDir=path.dirname(process.execPath)
const installed=app.isPackaged&&fs.existsSync(path.join(exeDir,'Probe.install.ini'))
const appId='io.github.shanggyx.Probe'+(!app.isPackaged?'.dev':installed?'':'.portable')
const ico=path.join(exeDir,'Probe.ico')
const windowIcon=process.platform==='win32'&&app.isPackaged&&fs.existsSync(ico)?ico:path.join(__dirname,'web','icon.png')
if(process.platform==='win32')app.setAppUserModelId(appId)
const entry=path.join(__dirname,'web','index.html')
let win
// Keep Electron logs, dumps and child process scratch space with the profile.
function prepareStorage(){
  try{
    const user=require('./user-paths.cjs').profile('Probe',app.getPath('userData'),'workspace.json')
    app.setPath('userData',user)
    app.setPath('sessionData',user)
    fs.mkdirSync(user,{recursive:true})
    const base=fs.realpathSync.native(user)
    const paths={temp:'Temp',crashDumps:'Crashpad',logs:'Logs'}
    for(const [key,name] of Object.entries(paths)){
      const folder=path.join(base,name)
      fs.mkdirSync(folder,{recursive:true})
      if(fs.lstatSync(folder).isSymbolicLink())throw Error('unexpected link')
      if(key==='logs')app.setAppLogsPath(folder)
      else app.setPath(key,folder)
    }
    process.env.TEMP=process.env.TMP=path.join(base,'Temp')
    return true
  }catch{
    dialog.showErrorBox('Probe 无法打开数据目录','请确认原数据磁盘已连接，且当前用户有读写权限。未切换到其他工作区。')
    return false
  }
}
if(!prepareStorage()||!app.requestSingleInstanceLock())app.quit()
else{
  app.on('second-instance',()=>{
    if(win?.isMinimized())win.restore()
    win?.focus()
  })
  app.whenReady().then(()=>{
    Menu.setApplicationMenu(null)
    win=new BrowserWindow({
      width:1280,height:880,minWidth:850,minHeight:650,
      ...(process.platform==='win32'?{frame:false}:{}),
      backgroundColor:'#ffffff',show:false,icon:windowIcon,
      webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,webviewTag:false}
    })
    if(process.platform==='win32'){
      // The taskbar groups by identity and can use the relaunch icon instead of WM_SETICON.
      if(app.isPackaged)win.setAppDetails({
        appId,appIconPath:fs.existsSync(ico)?ico:process.execPath,appIconIndex:0,
        relaunchCommand:'"'+process.execPath+'"',relaunchDisplayName:'Probe'
      })
      win.setIcon(windowIcon)
    }
    const wc=win.webContents
    function captionState(){
      if(!wc.isDestroyed())wc.send('probe:caption',win.isMaximized())
    }
    win.on('maximize',captionState)
    win.on('unmaximize',captionState)
    const connections=require('./api-providers.cjs')
    connections.init(app.getPath('userData'),require('electron').safeStorage)
    let testing
    wc.on('did-start-loading',()=>testing?.abort())
    wc.on('destroyed',()=>testing?.abort())
    let pendingExit=null,stopping=false,fallback=false
    const workspace=require('./workspace.cjs').createApp(undefined,id=>{
      if(id||wc.isDestroyed())return
      const prompt=pendingExit
      pendingExit=null
      if(stopping){setImmediate(()=>{if(!win.isDestroyed())win.close()});return}
      if(!wc.isLoadingMainFrame()&&!wc.isCrashed()){
        if(prompt)wc.send('probe:confirm-close',{ticket:prompt.ticket,done:true})
        wc.send('probe:updated')
      }
    })
    const profile=fs.realpathSync.native(app.getPath('userData'))
    const cache=path.join(process.env.LOCALAPPDATA||profile,'Probe','Updates')
    const folder=process.env.PROBE_UPDATE_DIR||(path.basename(profile)==='Profile'?path.join(path.dirname(profile),'Builds'):undefined)
    const updates=require('./updater.cjs').create({
      current:app.getVersion(),folder,cache,fullDir:path.join(profile,'Temp','Installers'),
      key:fs.readFileSync(path.join(__dirname,'publisher.pem')),
      online:process.env.PROBE_LOCAL_UPDATES_ONLY!=='1'
    })
    let installing=false
    async function installUpdate(data){
      if(!installed)throw Error('请先安装 Probe 桌面版')
      const busy=()=>workspace.connectionBusy()||testing||pendingExit||stopping
      if(installing||busy())throw Error('请先等待任务或连接测试结束')
      installing=true
      try{
        const selected=await updates.check()
        if(!selected.available||selected.version!==data?.version)throw Error('版本信息已变化，请重新检查')
        const full=data.full===true
        if(busy())throw Error('任务仍在运行')
        const {response}=await dialog.showMessageBox(win,{type:'question',buttons:['取消','安装并重启'],defaultId:0,cancelId:0,
          message:'安装 Probe v'+selected.version+'？',
          detail:(full?'完整安装包':'增量更新包')+' · '+((full?selected.fullSize:selected.size)/1048576).toFixed(1)+' MB\n请先保存未提交的输入。校验完成后 Probe 将退出并重新启动，保留工作区和个人配置。'})
        if(response!==1)return {cancelled:true}
        const file=await updates.prepare(selected.version,full)
        if(busy()||win.isDestroyed())throw Error('任务状态变化，请稍后重试')
        const proc=require('node:child_process').spawn(file,['/SILENT','/SP-','/NORESTART','/NOCLOSEAPPLICATIONS','/PROBERESTART=1','/DIR='+exeDir],{detached:true,stdio:'ignore',windowsHide:true})
        await new Promise((resolve,reject)=>{proc.once('error',reject);proc.once('spawn',resolve)})
        proc.unref()
        stopping=true
        setImmediate(()=>app.quit())
        return {started:true}
      }finally{installing=false}
    }
    wc.on('will-navigate',e=>e.preventDefault())
    wc.setWindowOpenHandler(()=>({action:'deny'}))
    wc.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
    ipcMain.handle('probe:action',async(event,route,data)=>{
      if(event.sender!==wc||event.senderFrame!==wc.mainFrame||event.senderFrame.url!==pathToFileURL(entry).href)throw Error('无法识别窗口')
      try{
        if(route==='checkUpdate'){
          if(!require('electron').net.isOnline())throw Error('当前离线，请联网后重试')
          return {...await updates.check(),installed}
        }
        if(route==='installUpdate')return await installUpdate(data)
        if(installing&&['caseAdd','start','suggestFlow','testConnection'].includes(route))throw Error('正在准备更新，请稍后重试')
        if(route==='caption'&&process.platform==='win32'){
          if(data?.command==='minimize')win.minimize()
          else if(data?.command==='maximize')win.isMaximized()?win.unmaximize():win.maximize()
          else if(data?.command==='close'){setImmediate(()=>{if(!win.isDestroyed())win.close()});return {}}
          else if(data?.command!=='state')throw Error('未知窗口操作')
          return {maximized:win.isMaximized()}
        }
        if(route==='runnerPath'){
          if(testing)throw Error('请先结束连接测试')
          return workspace.action(route,data)
        }
        if(route==='pickRunner'){
          workspace.requireRunner(data?.id)
          const extensions=data.id==='codex'?['exe']:['exe','js','cjs','mjs']
          const choice=await dialog.showOpenDialog(win,{properties:['openFile'],title:'选择可信的 CLI 客户端',filters:[{name:'客户端入口',extensions}]})
          return choice.canceled?'':choice.filePaths[0]
        }
        if(route==='changelog')return fs.readFileSync(path.join(__dirname,'CHANGELOG.md'),'utf8')
        if(route==='edit'){
          if(!['undo','redo','copy','cut','paste','selectAll'].includes(data?.command))throw Error('无效编辑命令')
          wc[data.command]()
          return {}
        }
        if(route==='closeAnswer')return answerClose(data)
        if(stopping&&['start','caseAdd'].includes(route))throw Error('任务正停止，准备退出')
        if(route==='cancelConnection'){testing?.abort();return {}}
        if(route==='apiSettings')return workspace.action('state').providers.filter(p=>connections.ids.includes(p.id)).map(p=>connections.describe(p.id,false))
        if(route==='runnerPolicy'){
          if(testing)throw Error('请先结束连接测试')
          const result=workspace.action(route,data)
          if(result.status==='removed'&&connections.ids.includes(result.id)){
            try{connections.save({id:result.id,reset:true})}
            catch{return {...result,warning:'已阻止调用，但未能清除本机接口配置。请检查目录权限，重新接入后再移除。'}}
          }
          return result
        }
        if(route==='rescanRunners')return {...workspace.action(route),version:app.getVersion()}
        if(['configure','saveConnection','testConnection'].includes(route)){
          workspace.requireRunner(data?.id)
          if(workspace.connectionBusy()||testing)throw Error('请等当前任务、提案或连接测试完成')
          if(route==='testConnection'){
            testing=new AbortController()
            try{return await connections.testConnection(data,testing.signal)}finally{testing=null}
          }
          if(route==='saveConnection')return connections.save(data)
          connections.configure(data.id,data.key,data.model)
          return connections.describe(data.id)
        }
        if(route==='pickSource'){
          const p=workspace.action('state').projects.find(t=>t.id===data?.project)
          if(!p?.local)throw Error('请先接入本地项目')
          const choice=await dialog.showOpenDialog(win,{defaultPath:p.folder,properties:['openFile'],title:'选择要发给模型的源码文件'})
          if(choice.canceled)return ''
          const relative=path.relative(p.folder,choice.filePaths[0])
          if(data.multi){
            const file=relative.split(path.sep).join('/')
            require('./project-scope.cjs').read(p.folder,[file])
            return file
          }
          require('./providers.cjs').snapshot(p.folder,relative)
          return relative
        }
        if(route==='browse'||route==='scanRoot'){
          const choice=await dialog.showOpenDialog(win,{properties:['openDirectory'],title:route==='browse'?'选择项目目录':'选择需要扫描的父目录'})
          if(choice.canceled)return ''
          if(route==='scanRoot')workspace.action('root',{folder:choice.filePaths[0]})
          return choice.filePaths[0]
        }
        if(route==='copy'){clipboard.writeText(String(data.text));return {}}
        if(!['casePlan','casePreview','caseAdd','projectPreview','preferences','roundLimit','saveFlow','suggestFlow','cancelFlow','state','ping','discover','run','review','detail','stop','project','tag','issue','start'].includes(route))throw Error('未知操作')
        const result=await workspace.action(route,data)
        if(route==='state')result.version=app.getVersion()
        return result
      }catch(e){return {error:e.message}}
    })
    win.once('ready-to-show',()=>win.show())
    app.once('before-quit',()=>workspace.action('cancelFlow'))
    // Closing must not block the save callback of the task we are asking about.
    function answerClose(data){
      if(!pendingExit||data?.ticket!==pendingExit.ticket||pendingExit.id!==workspace.action('ping').id)
        throw Error('退出请求已失效，任务状态已更新')
      if(!['continue','stop'].includes(data.choice))throw Error('请选择是否停止当前任务')
      pendingExit=null
      if(data.choice==='stop'){
        stopping=true
        workspace.stop()
      }
      return {}
    }
    function renderClose(){
      if(!pendingExit||wc.isDestroyed()||wc.isLoadingMainFrame())return
      wc.send('probe:confirm-close',pendingExit)
    }
    let unresponsive=false
    win.on('unresponsive',()=>{unresponsive=true})
    win.on('responsive',()=>{unresponsive=false})
    wc.on('did-finish-load',renderClose)
    win.on('close',event=>{
      if(!workspace.isBusy())return
      event.preventDefault()
      if(stopping)return
      pendingExit??={id:workspace.action('ping').id,ticket:require('node:crypto').randomUUID()}
      if(wc.isCrashed()||unresponsive){
        if(fallback)return
        const {ticket}=pendingExit
        fallback=true
        dialog.showMessageBox(win,{type:'question',message:'停止当前任务并退出 Probe？',buttons:['继续运行','停止并退出'],defaultId:0,cancelId:0})
          .then(({response})=>{
            if(pendingExit?.ticket!==ticket)return
            answerClose({ticket,choice:response===1?'stop':'continue'})
            if(!wc.isDestroyed()&&!wc.isCrashed())wc.send('probe:confirm-close',{ticket,done:true})
          }).catch(()=>{}).finally(()=>{fallback=false})
      }else renderClose()
    })
    return win.loadFile(entry)
  }).catch(e=>{dialog.showErrorBox('Probe 启动失败',e.message);app.quit()})
  app.on('window-all-closed',()=>app.quit())
}
