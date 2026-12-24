'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('lumaAI',{
 complete:(config,body)=>ipcRenderer.invoke('luma-ai:complete',config,body),
 cancel:()=>ipcRenderer.invoke('luma-ai:cancel')
})

contextBridge.exposeInMainWorld('lumaNotebook',{
 onFlush:callback=>{
  ipcRenderer.removeAllListeners('luma-nb:flush')
  ipcRenderer.on('luma-nb:flush',(_e,token)=>Promise.resolve().then(callback).then(ok=>ipcRenderer.send('luma-nb:flushed',token,!!ok),()=>ipcRenderer.send('luma-nb:flushed',token,false)))
  ipcRenderer.send('luma-nb:ready')
 }
})

contextBridge.exposeInMainWorld('lumaUE',{
 status:()=>ipcRenderer.invoke('luma-ue:status'),
 render:(spec,assets)=>ipcRenderer.invoke('luma-ue:render',spec,assets),
 cancel:()=>ipcRenderer.invoke('luma-ue:cancel')
})
