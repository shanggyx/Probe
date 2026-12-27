'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('probe',{
  windows:process.platform==='win32',
  onCaption:callback=>ipcRenderer.on('probe:caption',(_event,maximized)=>callback(maximized)),
  onConfirmClose:callback=>{ipcRenderer.on('probe:confirm-close',(_event,prompt)=>callback(prompt))},
  onUpdated:callback=>{ipcRenderer.on('probe:updated',()=>callback())},
  action:(route,data)=>ipcRenderer.invoke('probe:action',route,data)
})
