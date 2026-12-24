const {app,BrowserWindow}=require('electron')
app.whenReady().then(()=>{const w=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,nodeIntegration:false}});w.loadURL(process.env.LUMA_TEST_URL)})
app.on('window-all-closed',()=>app.quit())
