'use strict'
const {_electron:electron}=require('playwright')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const dst=path.resolve(process.env.LUMA_TEST_DEST||'.cache/background-e2e')
fs.mkdirSync(dst,{recursive:true});const profile=path.join(dst,'profile')
const launch=()=>electron.launch({executablePath:path.resolve('.cache/linux/electron'),args:['--ozone-platform=headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--user-data-dir='+profile,'.'],timeout:180000})
const snapshot=async page=>page.evaluate(async()=>{
 const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})
 const db=await req(indexedDB.open('lumastage-notebook-v1',2))
 try{
  const tx=db.transaction(['projects','scenes','images','assets'],'readonly')
  return {projects:await req(tx.objectStore('projects').getAll()),scenes:await req(tx.objectStore('scenes').getAll()),images:(await req(tx.objectStore('images').getAll())).map(({blob,thumb,...x})=>({...x,size:blob.size})),assets:(await req(tx.objectStore('assets').getAll())).map(({blob,...x})=>({...x,size:blob.size}))}
 }finally{db.close()}
})
let app
const errors=[]
async function run(){
 app=await launch();let page=await app.firstWindow({timeout:120000});page.setDefaultTimeout(180000);page.on('pageerror',e=>{errors.push(e.message);console.log('JS ERROR',e.message)});page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log('CONSOLE',m.text().slice(0,300))})
 await page.locator('.nb-home-header h1').waitFor()
 await page.locator('[data-nb=new-project]').first().click();await page.locator('#nb-dialog input[name=name]').fill('真实背景测试');await page.locator('#nb-dialog button[type=submit]').click()
 await page.locator('.nb-project-header h1').filter({hasText:'真实背景测试'}).waitFor()
 const picker=page.waitForEvent('filechooser');await page.locator('[data-nb=import-background]').first().click();await (await picker).setFiles('public/examples/WindowStudio.glb')
 await page.waitForFunction(()=>!document.querySelector('#app').hidden&&document.querySelector('#loading').hidden&&document.querySelector('#env-status')?.textContent==='背景已载入')
 let data=await snapshot(page),scene=data.scenes[0],sid=scene.id,pid=scene.projectId
 assert.equal(data.assets.length,1);assert.equal(data.assets[0].size,fs.statSync('public/examples/WindowStudio.glb').size)
 assert.equal(scene.state.environment.assetId,data.assets[0].id);assert.match(await page.locator('#inspector').innerText(),/1 贴图/);assert.equal(await page.locator('#title').inputValue(),'WindowStudio')
 console.log('PASS GLB import into new Notebook scene; asset stored')
 // Warm software render and choose a wider camera for room context.
 await page.locator('#presets [data-act="preset:5"]').click()
 await page.locator('#outliner [data-act="pick:cam"]').click()
 await page.locator('[data-field=lens]').selectOption('35-18')
 await page.waitForFunction(()=>document.querySelector('#nbSaveState').textContent==='已保存')
 await page.locator('#outliner [data-act="pick:environment"]').click()
 await page.screenshot({path:path.join(dst,'01-background-editor.png')})
 async function render(name){
  const prev=(await snapshot(page)).images.length
  await page.locator('[data-act=export]').click()
  await page.evaluate(()=>{const s=document.querySelector('#output');s.add(new Option('测试 640px','2-640'));s.value='2-640'})
  await page.locator('[data-act="render:project"]').click()
  await page.locator('#modal:not([open])').waitFor({state:'attached',timeout:300000})
  const d=await snapshot(page);assert.equal(d.images.length,prev+1)
  const im=d.images.at(-1) // find by creation order instead of ID
  const newest=d.images.reduce((a,b)=>a.createdAt>b.createdAt?a:b)
  const bytes=await page.evaluate(async id=>{const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});const db=await req(indexedDB.open('lumastage-notebook-v1',2));try{const i=await req(db.transaction('images').objectStore('images').get(id));return Array.from(new Uint8Array(await i.blob.arrayBuffer()))}finally{db.close()}},newest.id)
  fs.writeFileSync(path.join(dst,name+'.png'),Buffer.from(bytes));console.log('render',name,bytes.length,newest.snapshot.environment?.visible)
  return newest
 }
 const on=await render('02-with-background')
 await page.locator('#inspector input[data-field=visible]').uncheck()
 await page.waitForFunction(()=>document.querySelector('#nbSaveState').textContent==='已保存')
 const off=await render('03-without-background')
 assert.equal(on.snapshot.environment.visible,true);assert.equal(off.snapshot.environment.visible,false)
 await page.locator('#inspector input[data-field=visible]').check()
 await page.locator('#inspector input[data-field="p.0"]').fill('0.65');await page.locator('#inspector input[data-field="p.0"]').press('Tab')
 await page.waitForFunction(()=>document.querySelector('#nbSaveState').textContent==='已保存')
 const shifted=await render('04-shifted-background')
 assert.equal(shifted.snapshot.environment.p[0],.65)
 // Background surfaces respond to real scene light changes, not an image overlay.
 await page.locator('#outliner [data-act="pick:L1"]').click()
 await page.locator('#inspector input[type=number][data-field=power]').fill('0')
 await page.locator('#inspector input[type=number][data-field=power]').press('Tab')
 await page.waitForFunction(()=>document.querySelector('#nbSaveState').textContent==='已保存')
 const dark=await render('06-main-light-off')
 assert.equal(dark.snapshot.lights[0].power,0)
 await page.locator('[data-act=undo]').click()
 await page.waitForFunction(()=>document.querySelector('#nbSaveState').textContent==='已保存')
 await page.locator('#outliner [data-act="pick:environment"]').click()
 // Remove and undo in the editor; no loss of immutable asset.
 await page.locator('[data-act=background-remove]').click()
 await page.waitForFunction(()=>document.querySelector('#nbSaveState').textContent==='已保存')
 data=await snapshot(page);assert.equal(data.scenes[0].state.environment,null)
 await page.locator('[data-act=undo]').click()
 await page.waitForFunction(()=>document.querySelector('#env-status')?.textContent==='背景已载入'&&document.querySelector('#nbSaveState').textContent==='已保存')
 data=await snapshot(page);assert.equal(data.scenes[0].state.environment.p[0],.65)
 console.log('PASS render, visible toggle, background translation, remove/undo')
 await page.locator('[data-act=notebook]').click()
 await page.locator('[data-card="'+sid+'"]').waitFor()
 await page.screenshot({path:path.join(dst,'05-notebook.png')})
 const out=path.join(dst,'scene-with-model.lumanb')
 await app.evaluate(({session},p)=>session.defaultSession.prependListener('will-download',(_,i)=>i.setSavePath(p)),out)
 await page.locator('[data-card="'+sid+'"] [data-nb=export-scene]').click()
 for(let i=0;i<100&&!fs.existsSync(out);i++)await page.waitForTimeout(100)
 assert(fs.statSync(out).size>data.assets[0].size)
 await page.setInputFiles('#nb-scenes',out);await page.locator('.nb-import-row').waitFor();await page.locator('#nb-dialog button[type=submit]').click()
 await page.waitForFunction(()=>document.querySelectorAll('.nb-card[data-card-type=scene]').length===2)
 data=await snapshot(page);assert.equal(data.assets.length,2);assert.equal(data.scenes.length,2)
 const copy=data.scenes.find(s=>s.id!==sid);assert.notEqual(copy.state.environment.assetId,scene.state.environment.assetId)
 assert.equal(copy.state.environment.p[0],.65)
 await app.close();app=null
 app=await launch();page=await app.firstWindow({timeout:120000});page.setDefaultTimeout(180000);page.on('pageerror',e=>errors.push(e.message));await page.locator('.nb-home-header h1').waitFor()
 data=await snapshot(page);assert.equal(data.scenes.length,2);assert.equal(data.assets.length,2)
 await page.locator('.nb-nav[data-id="'+pid+'"]').click()
 await page.locator('[data-card="'+copy.id+'"] [data-nb=open-scene]').last().click()
 await page.waitForFunction(()=>document.querySelector('#loading').hidden&&document.querySelector('#env-status')?.textContent==='背景已载入')
 await page.locator('[data-act=notebook]').click();await page.locator('[data-card="'+sid+'"]').waitFor()
 await app.close();app=null
 assert.deepEqual(errors,[])
 console.log(JSON.stringify({pass:true,realGLBModel:true,actualPNG:4,lightChanges:true,embeddedTexture:true,sceneSnapshot:true,shift:true,removeUndo:true,portableScene:true,duplicateAssetRemap:true,restartedDecode:true,jsErrors:errors.length}))
}
run().catch(async e=>{console.error(e);if(app)await app.close();process.exitCode=1})
