'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('probe',{
  onUpdated:callback=>{ipcRenderer.on('probe:updated',()=>callback())},
  action:(route,data)=>ipcRenderer.invoke('probe:action',route,data)
})
