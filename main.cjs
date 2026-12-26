'use strict'
const {app,BrowserWindow,ipcMain,dialog,Menu,clipboard}=require('electron')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
app.setName('Probe')
app.setAppUserModelId('io.github.shanggyx.Probe')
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
      backgroundColor:'#f7f8fc',show:false,icon:path.join(__dirname,'web','icon.png'),
      webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,webviewTag:false}
    })
    const wc=win.webContents
    const workspace=require('./workspace.cjs').createApp(undefined,id=>{
      if(!id&&!wc.isDestroyed()&&!wc.isLoadingMainFrame())wc.send('probe:updated')
    })
    wc.on('will-navigate',e=>e.preventDefault())
    wc.setWindowOpenHandler(()=>({action:'deny'}))
    wc.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
    ipcMain.handle('probe:action',async(event,route,data)=>{
      if(event.sender!==wc||event.senderFrame!==wc.mainFrame||event.senderFrame.url!==pathToFileURL(entry).href)throw Error('无法识别窗口')
      try{
        if(route==='browse'||route==='scanRoot'){
          const choice=await dialog.showOpenDialog(win,{properties:['openDirectory'],title:route==='browse'?'选择项目目录':'选择需要扫描的父目录'})
          if(choice.canceled)return ''
          if(route==='scanRoot')workspace.action('root',{folder:choice.filePaths[0]})
          return choice.filePaths[0]
        }
        if(route==='copy'){clipboard.writeText(String(data.text));return {}}
        if(!['state','ping','discover','run','detail','stop','project','tag','issue','start'].includes(route))throw Error('未知操作')
        const result=workspace.action(route,data)
        if(route==='state')result.version=app.getVersion()
        return result
      }catch(e){return {error:e.message}}
    })
    win.once('ready-to-show',()=>win.show())
    let stopping=false
    win.on('close',event=>{
      if(!workspace.isBusy())return
      event.preventDefault()
      if(stopping)return
      if(dialog.showMessageBoxSync(win,{type:'question',message:'停止当前任务并退出 Probe？',buttons:['继续运行','停止并退出'],defaultId:0,cancelId:0})!==1)return
      stopping=true
      workspace.stop()
      const timer=setInterval(()=>{if(!workspace.isBusy()){clearInterval(timer);win.close()}},150)
    })
    return win.loadFile(entry)
  }).catch(e=>{dialog.showErrorBox('Probe 启动失败',e.message);app.quit()})
  app.on('window-all-closed',()=>app.quit())
}
