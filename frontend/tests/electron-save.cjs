// Headless desktop protocol smoke test. Set the download path before the app
// configures its native dialog; no dialog exists in an Ozone headless session.
const {_electron: electron}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
async function test(){
 const dst=path.resolve('.cache/electron-smoke-scene.json')
 fs.rmSync(dst,{force:true})
 const app=await electron.launch({executablePath:path.resolve(process.env.ELECTRON||'.cache/linux/electron'),args:['--ozone-platform=headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','.'],timeout:100000})
 try {
  const page=await app.firstWindow({timeout:120000})
  page.setDefaultTimeout(180000)
  await page.locator('#loading').waitFor({state:'hidden'})
  const origin=await page.evaluate(()=>location.origin)
  console.log('origin',origin)
  await app.evaluate(({session,BrowserWindow},dst)=>{
   BrowserWindow.getAllWindows()[0].setSize(1010,668)
   globalThis.downloadEvidence={}
   session.defaultSession.prependListener('will-download',(_,item)=>{
    globalThis.downloadEvidence.url=item.getURL()
    globalThis.downloadEvidence.name=item.getFilename()
    item.setSavePath(dst)
    item.once('done',(_e,state)=>{globalThis.downloadEvidence.state=state})
   })
  },dst)
  await page.locator('[data-act=save]').click({timeout:180000})
  for(let i=0;i<80 && !fs.existsSync(dst);i++)await new Promise(r=>setTimeout(r,500))
  console.log('evidence',await app.evaluate(()=>globalThis.downloadEvidence))
  assert.equal(JSON.parse(fs.readFileSync(dst,'utf8')).format,1)
  console.log('PASS desktop save path')
 }finally{await app.close()}
}
test().catch(err=>{console.error(err);process.exit(1)})
