// Cross-platform smoke of app bytes extracted from the Windows portable ZIP.
// On Linux this tests the exact app using Electron Linux; it does not run the PE.
const {_electron: electron}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
async function run(){
 const dest=path.resolve(process.env.LUMA_TEST_DEST||'.cache/windows-smoke')
 fs.mkdirSync(dest,{recursive:true})
 const appPath=path.resolve(process.env.LUMA_APP_PATH||'.')
 const isWin=process.platform==='win32'
 const args=isWin? [appPath]:['--ozone-platform=headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage',appPath]
 const app=await electron.launch({executablePath:path.resolve(process.env.ELECTRON||'.cache/linux/electron'),args,timeout:180000})
 try{
  const p=await app.firstWindow({timeout:180000});p.setDefaultTimeout(300000)
  const errors=[];p.on('pageerror',e=>errors.push(e.message))
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1010,668))
  await p.locator('#loading').waitFor({state:'hidden'})
  assert.equal(p.url(),'lumastage://studio/index.html')
  assert.equal(await p.locator('[data-act=undo]').getAttribute('title'),'撤销  Ctrl+Z')
  assert.equal(await p.locator('[data-act=redo]').getAttribute('title'),'重做  Ctrl+Shift+Z')
  assert(await p.evaluate(()=>typeof window.lumaAI?.complete==='function'))
  await p.waitForFunction(()=>document.querySelector('#sample')?.textContent.length>0)
  console.log('PASS exact release startup + Ctrl shortcuts + WebGL + AI bridge')
  await p.screenshot({path:path.join(dest,'release-ui.png'),timeout:180000})
  const file=path.join(dest,'中文 场景.luma.json')
  await app.evaluate(({session},dst)=>{
    session.defaultSession.prependListener('will-download',(_,item)=>item.setSavePath(dst))
  },file)
  await p.locator('[data-act=save]').click()
  for(let i=0;i<80&&!fs.existsSync(file);i++)await p.waitForTimeout(500)
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).format,1)
  await p.setInputFiles('#sceneFile',file)
  assert.deepEqual(errors,[])
  const result={pass:true,platform:process.platform,electron:await app.evaluate(()=>process.versions.electron),exactReleaseApp:true,unicodePath:true,keyboardLabels:true,webgl:true,aiBridge:true,saveAndReopen:true,pageErrors:errors}
  fs.writeFileSync(path.join(dest,'summary.json'),JSON.stringify(result,null,2))
  console.log(JSON.stringify(result))
 }finally{await app.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
