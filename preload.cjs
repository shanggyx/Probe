'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('probe',{
  action:(route,data)=>ipcRenderer.invoke('probe:action',route,data)
})
