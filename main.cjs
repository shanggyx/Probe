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
if(!app.requestSingleInstanceLock())app.quit()
else{
  app.on('second-instance',()=>{
    if(win?.isMinimized())win.restore()
    win?.focus()
  })
  app.whenReady().then(()=>{
    Menu.setApplicationMenu(null)
    win=new BrowserWindow({
      width:1280,height:880,minWidth:850,minHeight:650,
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
    wc.on('will-navigate',e=>e.preventDefault())
    wc.setWindowOpenHandler(()=>({action:'deny'}))
    wc.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
    ipcMain.handle('probe:action',async(event,route,data)=>{
      if(event.sender!==wc||event.senderFrame!==wc.mainFrame||event.senderFrame.url!==pathToFileURL(entry).href)throw Error('无法识别窗口')
      try{
        if(route==='closeAnswer')return answerClose(data)
        if(stopping&&route==='start')throw Error('任务正停止，准备退出')
        if(route==='configure'){
          if(workspace.isBusy())throw Error('请等当前任务完成')
          const api=require('./api-providers.cjs')
          api.configure(data.id,data.key,data.model)
          return api.describe(data.id)
        }
        if(route==='pickSource'){
          const p=workspace.action('state').projects.find(t=>t.id===data?.project)
          if(!p?.local)throw Error('请先接入本地项目')
          const choice=await dialog.showOpenDialog(win,{defaultPath:p.folder,properties:['openFile'],title:'选择要发给模型的源码文件'})
          if(choice.canceled)return ''
          const relative=path.relative(p.folder,choice.filePaths[0])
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
        if(!['roundLimit','saveFlow','suggestFlow','cancelFlow','state','ping','discover','run','review','detail','stop','project','tag','issue','start'].includes(route))throw Error('未知操作')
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
