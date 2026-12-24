'use strict'
const {app, BrowserWindow, Menu, protocol, session, ipcMain, dialog} = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const {complete}=require('./ai-api.cjs')
const {FileRenderBridge}=require('./ue-bridge.cjs')
const ue=new FileRenderBridge({executable:process.env.LUMASTAGE_UE_EXE||path.join(process.resourcesPath,'UEBackend','LumaStageUE.exe'),args:process.env.LUMASTAGE_UE_OFFSCREEN==='1'?['-RenderOffscreen']:[]})

const requests=new Map(),readyNotebook=new Set(),closeRequests=new Map()
let closeSequence=0
const trusted=e=>e.senderFrame?.url==='lumastage://studio/index.html'&&e.senderFrame===e.sender.mainFrame
ipcMain.handle('luma-ai:complete',async(e,config,body)=>{
 if(!trusted(e))throw Error('拒绝非工作台请求')
 const id=e.sender.id;if(requests.has(id))throw Error('已有 AI 请求运行中')
 const controller=new AbortController();requests.set(id,controller)
 const cancel=()=>controller.abort();e.sender.once('destroyed',cancel)
 try{return await complete(config,body,controller.signal)}finally{requests.delete(id);if(!e.sender.isDestroyed())e.sender.removeListener('destroyed',cancel)}
})
ipcMain.handle('luma-ue:status',e=>{if(!trusted(e))throw Error('拒绝非工作台请求');return ue.status()})
ipcMain.handle('luma-ue:render',(e,spec,assets)=>{if(!trusted(e))throw Error('拒绝非工作台请求');return ue.render(spec,assets)})
ipcMain.handle('luma-ue:cancel',e=>{if(trusted(e))return ue.cancel()})
app.on('before-quit',()=>{ue.close().catch(()=>{})})
ipcMain.handle('luma-ai:cancel',e=>{if(trusted(e))requests.get(e.sender.id)?.abort()})
ipcMain.on('luma-nb:ready',e=>{if(trusted(e))readyNotebook.add(e.sender.id)})
ipcMain.on('luma-nb:flushed',(e,token,ok)=>{
 if(!trusted(e))return
 const pending=closeRequests.get(e.sender.id)
 if(pending?.token===token)pending.finish(ok===true)
})
app.setName('LumaStage UE5')
if(!process.argv.some(a=>a.startsWith('--user-data-dir=')))app.setPath('userData',path.join(app.getPath('appData'),'LumaStage-UE5'))
if(process.platform==='win32')app.setAppUserModelId('studio.lumastage.ue5')
protocol.registerSchemesAsPrivileged([{scheme:'lumastage',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}])
const mime={
 '.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript',
 '.css':'text/css','.json':'application/json','.wasm':'application/wasm','.webp':'image/webp',
 '.svg':'image/svg+xml','.png':'image/png','.txt':'text/plain; charset=utf-8'
}
const csp="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' blob: data:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
function openStage(){
 const w=new BrowserWindow({
  width:1512,height:952,minWidth:1010,minHeight:668,backgroundColor:'#17191d',
  title:'LumaStage UE5',show:false,autoHideMenuBar:true,
  ...(process.platform==='win32'?{icon:path.join(__dirname,'AppIcon.ico')}:{}),
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false}
 })
 const wc=w.webContents.id
 let confirmedClose=false
 w.on('close',e=>{
  if(confirmedClose||!readyNotebook.has(wc))return
  e.preventDefault()
  if(closeRequests.has(wc))return
  const token=++closeSequence
  const finish=async ok=>{
   const pending=closeRequests.get(wc);if(!pending||pending.token!==token)return
   clearTimeout(pending.timer);closeRequests.delete(wc)
   if(w.isDestroyed())return
   if(!ok){
    const choice=await dialog.showMessageBox(w,{type:'warning',title:'Notebook 尚未确认保存',message:'最后一次保存尚未完成。建议返回项目，确认状态为已保存后再关闭。',buttons:['继续编辑','仍然关闭'],defaultId:0,cancelId:0})
    if(choice.response!==1)return
   }
   confirmedClose=true;w.close()
  }
  closeRequests.set(wc,{token,finish,timer:setTimeout(()=>finish(false),20000)})
  w.webContents.send('luma-nb:flush',token)
 })
 w.on('closed',()=>{readyNotebook.delete(wc);const p=closeRequests.get(wc);if(p){clearTimeout(p.timer);closeRequests.delete(wc)}})
 w.webContents.on('will-navigate',e=>e.preventDefault())
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 w.once('ready-to-show',()=>w.show())
 w.loadURL('lumastage://studio/index.html')
}
app.whenReady().then(()=>{
 const root=path.resolve(app.getAppPath(),'dist')
 protocol.handle('lumastage',async req=>{
  try{
   const url=new URL(req.url)
   const filename=path.resolve(root,'.'+decodeURIComponent(url.pathname))
   if(url.hostname!=='studio'||req.method!=='GET'||!filename.startsWith(root+path.sep))return new Response('拒绝访问',{status:403})
   const body=await fs.readFile(filename)
   return new Response(body,{headers:{'Content-Type':mime[path.extname(filename)]||'application/octet-stream','Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}})
  }catch{return new Response('本地资源不存在',{status:404})}
 })
 const sess=session.defaultSession
 sess.setPermissionRequestHandler((_contents,_permission,cb)=>cb(false))
 sess.setPermissionCheckHandler(()=>false)
 sess.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_details,cb)=>cb({cancel:true}))
 sess.on('will-download',(event,item)=>{
  if(!item.getURL().startsWith('blob:lumastage://studio/')||!/[.](png|jpe?g|webp|json|lumanb)$/i.test(item.getFilename())){event.preventDefault();return}
  item.setSaveDialogOptions({title:'保存到本机',defaultPath:path.join(app.getPath('downloads'),path.basename(item.getFilename()))})
 })
 const menus=[
  ...(process.platform==='darwin'?[{label:app.name,submenu:[{role:'about'},{type:'separator'},{role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]}]:[]),
  {label:'编辑',submenu:[{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
  {label:'视图',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
  {label:'窗口',submenu:[{role:'minimize'},{role:'close'}]}
 ]
 Menu.setApplicationMenu(Menu.buildFromTemplate(menus))
 openStage()
 app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)openStage()})
})
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})

