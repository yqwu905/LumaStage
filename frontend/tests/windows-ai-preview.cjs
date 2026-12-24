'use strict'
const {_electron:electron}=require('playwright')
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const dest=path.resolve(process.env.LUMA_TEST_DEST||'.cache/first-preview')
fs.mkdirSync(dest,{recursive:true})
let received=0
const server=http.createServer(async(req,res)=>{
 try{
  assert.equal(req.url,'/v1/chat/completions')
  let b='';for await(const c of req)b+=c
  const body=JSON.parse(b),imgs=body.messages.flatMap(m=>Array.isArray(m.content)?m.content.filter(c=>c.type==='image_url').map(c=>c.image_url.url):[])
  assert(imgs.length===1)
  const jpg=Buffer.from(imgs[0].split(',')[1],'base64')
  fs.writeFileSync(path.join(dest,'first-preview.jpg'),jpg)
  received++;console.log('Mock API received actual JPEG bytes:',jpg.length)
  // A fully blank 341x512 frame in the reproduced failure compressed to 1.8 KB.
  assert(jpg.length>5000,'initial preview appears blank')
  res.setHeader('Content-Type','application/json')
  res.end(JSON.stringify({choices:[{message:{role:'assistant',content:'本机首帧测试完成'},finish_reason:'stop'}]}))
 }catch(e){console.error(e);res.statusCode=500;res.end(JSON.stringify({error:{message:e.message}}))}
})
async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const app=await electron.launch({executablePath:path.resolve('.cache/linux/electron'),args:['--ozone-platform=headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage',process.env.LUMA_APP_PATH||'.'],timeout:180000})
 try{
  const p=await app.firstWindow({timeout:180000});p.setDefaultTimeout(300000)
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1010,668))
  const errors=[];p.on('pageerror',e=>errors.push(e.message))
  await p.locator('#loading').waitFor({state:'hidden'})
  await p.waitForFunction(()=>!document.querySelector('[data-act=ai]').disabled)
  assert.equal(await p.locator('[data-act=undo]').getAttribute('title'),'撤销  Ctrl+Z')
  if(process.env.LUMA_TEST_WARM){await p.locator('[data-act="preset:5"]').click();console.log('Changed to window-light preset before AI preview')}
  await p.evaluate(base=>{
   document.querySelector('[data-act=ai]').click()
   const set=(id,v)=>document.getElementById(id).value=v
   set('aiPrompt','检查初始预览');set('aiModel','local-vision-test');set('aiBase',base);set('aiKey','local-test-only')
   document.querySelector('#aiRun').click()
  },'http://127.0.0.1:'+server.address().port+'/v1')
  await p.waitForFunction(()=>!document.querySelector('#aiRun').disabled,{},{timeout:360000})
  assert.equal(received,1)
  assert.match(await p.locator('#aiStatus').innerText(),/模型结束/)
  assert.deepEqual(errors,[])
  console.log('PASS first preview + real IPC + mock response',await p.locator('#aiOutcome').innerText())
  fs.writeFileSync(path.join(dest,'summary.json'),JSON.stringify({pass:true,received,errors,platform:process.platform,electron:await app.evaluate(()=>process.versions.electron)},null,2))
 }finally{await app.close();server.closeAllConnections();server.close()}
}
run().catch(e=>{console.error(e);server.closeAllConnections();server.close();process.exitCode=1})
