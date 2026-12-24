import {createServer} from 'vite'
import {_electron} from 'playwright'
import path from 'node:path'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const dest='validation/ue5'
await fs.mkdir(dest,{recursive:true})
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'})
await server.listen();const port=server.httpServer.address().port
const browser=await _electron.launch({executablePath:path.resolve('.cache/linux/electron'),args:['--ozone-platform=headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--user-data-dir='+path.resolve('.cache/ue-geometry-profile'),path.resolve('tests/ue-geometry-harness.cjs')],env:{...process.env,LUMA_TEST_URL:'http://127.0.0.1:'+port},timeout:120000})
try{
 const page=await browser.firstWindow();await page.waitForLoadState('domcontentloaded')
 const result=await page.evaluate(async()=>{
  const {createModel,POSES}=await import('/src/model.js')
  const {exportWorldGLB}=await import('/src/ue-geometry.js')
  const {decodeEnvironment}=await import('/src/environment-model.js')
  const {validateGLB}=await import('/src/environment-format.js')
  const m=await createModel();m.apply({height:168,bust:88,waist:65,hips:93,pose:POSES[0].pose})
  const a=await exportWorldGLB([m.root]),aMeta=await validateGLB(new Blob([a]))
  m.apply({height:179,bust:90,waist:66,hips:95,pose:POSES[3].pose})
  const b=await exportWorldGLB([m.root]),bMeta=await validateGLB(new Blob([b]))
  const env=await decodeEnvironment(await (await fetch('/examples/WindowStudio.glb')).blob())
  env.root.position.set(.65,0,-.3);env.root.rotation.y=.25;env.root.scale.setScalar(1.2)
  const e=await exportWorldGLB([env.root]),eMeta=await validateGLB(new Blob([e]))
  const digest=async d=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',d))).map(x=>x.toString(16).padStart(2,'0')).join('')
  const v=(json)=>json.meshes.reduce((n,m)=>n+m.primitives.reduce((s,p)=>s+(json.accessors[p.indices]?.count??0)/3,0),0)
  return {a:{size:a.byteLength,meshes:aMeta.meshes.length,triangles:v(aMeta),textures:aMeta.textures?.length??0,skins:aMeta.skins?.length??0,sha:await digest(a)},b:{size:b.byteLength,meshes:bMeta.meshes.length,triangles:v(bMeta),sha:await digest(b)},env:{size:e.byteLength,meshes:eMeta.meshes.length,textures:eMeta.textures?.length??0,triangles:v(eMeta)},fixture: Array.from(new Uint8Array(e))}
 })
 assert.equal(result.a.meshes,7);assert.equal(result.a.triangles,115848);assert.equal(result.a.skins,0)
 assert(result.a.textures>0);assert.notEqual(result.a.sha,result.b.sha);assert.equal(result.b.triangles,result.a.triangles)
 assert.equal(result.env.triangles,888);assert(result.env.textures>0)
 await fs.writeFile(dest+'/transformed-environment.glb',Buffer.from(result.fixture));delete result.fixture
 await fs.writeFile(dest+'/geometry.json',JSON.stringify({pass:true,...result},null,2));console.log(JSON.stringify({pass:true,...result}))
}finally{await browser.close();await server.close()}
