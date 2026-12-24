import {createServer} from 'vite'
import {_electron} from 'playwright'
import path from 'node:path'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'})
await server.listen()
const browser=await _electron.launch({executablePath:path.resolve('.cache/linux/electron'),args:['--ozone-platform=headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--user-data-dir='+path.resolve('.cache/godot-geometry-profile'),path.resolve('tests/ue-geometry-harness.cjs')],env:{...process.env,LUMA_TEST_URL:'http://127.0.0.1:'+server.httpServer.address().port},timeout:120000})
try {
 const page=await browser.firstWindow()
 await page.waitForLoadState('domcontentloaded')
 await mkdir('validation/godot-fixtures',{recursive:true})
 for(const [i,poseIndex] of [0,3].entries()){
  const {base64,...meta}=await page.evaluate(async(poseIndex)=>{
   const {createModel,POSES}=await import('/src/model.js')
   const {exportWorldGLB}=await import('/src/ue-geometry.js')
   const {validateGLB}=await import('/src/environment-format.js')
   const model=await createModel()
   model.apply({height:168,bust:88,waist:65,hips:93,pose:POSES[poseIndex].pose})
   const buffer=await exportWorldGLB([model.root])
   const meta=await validateGLB(new Blob([buffer]))
   const bytes=new Uint8Array(buffer)
   let raw=''
   for(let j=0;j<bytes.length;j+=16384)raw+=String.fromCharCode(...bytes.subarray(j,j+16384))
   return {base64:btoa(raw),meshes:meta.meshes.length,triangles:meta.meshes.reduce((n,m)=>n+m.primitives.reduce((s,p)=>s+meta.accessors[p.indices].count/3,0),0),textures:meta.textures.length}
  },poseIndex)
  assert.equal(meta.meshes,7);assert.equal(meta.triangles,115848);assert(meta.textures>=7)
  console.log('Baked model',i,meta)
  await writeFile('validation/godot-fixtures/actor'+i+'.glb',Buffer.from(base64,'base64'))
 }
} finally {await browser.close();await server.close()}
