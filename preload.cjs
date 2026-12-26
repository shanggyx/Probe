'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('probe',{
  onConfirmClose:callback=>{ipcRenderer.on('probe:confirm-close',(_event,prompt)=>callback(prompt))},
  onUpdated:callback=>{ipcRenderer.on('probe:updated',()=>callback())},
  action:(route,data)=>ipcRenderer.invoke('probe:action',route,data)
})
