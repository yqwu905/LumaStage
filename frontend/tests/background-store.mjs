import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openNotebook,unpackNotebook,packNotebook} from '../src/notebook-store.js'
import {validateGLB,makeEnvironment,GLB_MIME} from '../src/environment-format.js'
import {readSceneImports} from '../src/scene-import.js'
import {initial,parseState} from '../src/state.js'
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})
const name='background-test-'+crypto.randomUUID(),old=indexedDB.open(name,1)
old.onupgradeneeded=()=>{old.result.createObjectStore('projects',{keyPath:'id'});for(const n of ['scenes','images'])old.result.createObjectStore(n,{keyPath:'id'}).createIndex('project','projectId')}
const db1=await req(old),tx=db1.transaction(['projects','scenes'],'readwrite'),pid=crypto.randomUUID(),sid=crypto.randomUUID()
const legacy=initial();delete legacy.environment
tx.objectStore('projects').add({id:pid,name:'旧版项目',notes:'',createdAt:0,updatedAt:0,nextOrder:1})
tx.objectStore('scenes').add({id:sid,projectId:pid,type:'scene',order:0,state:legacy,notes:'',createdAt:0,updatedAt:0})
await new Promise((res,rej)=>{tx.oncomplete=res;tx.onabort=rej});db1.close()
let db=await openNotebook(name)
assert.equal((await db.getProject(pid)).scenes.length,1)
assert.equal(parseState(JSON.stringify((await db.getScene(sid)).state)).environment,null)
const raw=await readFile('public/examples/WindowStudio.glb'),blob=new Blob([raw],{type:GLB_MIME}),meta=await validateGLB(blob)
assert(meta.images[0].bufferView>=0);assert(meta.nodes.length>50)
await assert.rejects(()=>validateGLB(blob.slice(0,80)))
const external=structuredClone(meta);external.images[0].uri='https://example.com/texture.png'
const j=Buffer.from(JSON.stringify(external));const pad=Buffer.concat([j,Buffer.alloc((-j.length)&3,32)]);const h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(20+pad.length,8);h.writeUInt32LE(pad.length,12);h.writeUInt32LE(0x4e4f534a,16)
await assert.rejects(()=>validateGLB(new Blob([h,pad])),/外部/)
const a=await db.addAsset(pid,'窗光.glb',blob)
const s=initial();s.environment=makeEnvironment(a);s.environment.p=[.25,0,-.5];s.environment.scale=.9;s.environment.yaw=13
await db.updateScene(sid,s)
const dup=await db.duplicateScene(sid)
assert.equal((await db.listAssets(pid)).length,1)
const copyState=structuredClone(dup.state);copyState.environment.p[0]=2;await db.updateScene(dup.id,copyState);assert.equal((await db.getScene(sid)).state.environment.p[0],.25)
const photo=await db.addImage(pid,new Blob(['fake png'],{type:'image/png'}),{name:'取景',snapshot:s,sceneId:sid,kind:'render'})
const p2=await db.createProject('目的')
await assert.rejects(()=>db.createScene(p2.id,'跨项目失败',s),/缺少背景/)
const archive=await db.exportProject(pid),unpacked=await unpackNotebook(archive)
assert.equal(unpacked.assets.length,1);assert.deepEqual(Buffer.from(await unpacked.assets[0].blob.arrayBuffer()),raw)
const restored=await db.importProject(archive),rest=await db.getProject(restored.id)
const remapped=rest.scenes[0].state.environment.assetId;assert.notEqual(a.id,remapped);assert(rest.scenes.every(x=>x.state.environment.assetId===remapped));assert.equal(rest.images[0].snapshot.environment.assetId,remapped)
assert.deepEqual(Buffer.from(await (await db.getAsset(restored.id,remapped)).blob.arrayBuffer()),raw)
const single=await db.exportScene(sid),entries=(await readSceneImports([new File([single],'单场景.lumanb')])).entries
const [imp]=await db.importScenes(p2.id,entries);assert.equal((await db.listAssets(p2.id)).length,1);assert.notEqual(imp.state.environment.assetId,a.id);assert.equal(imp.state.environment.yaw,13)
await assert.rejects(()=>db.importProject(archive.slice(0,archive.size-1)))
db.close();db=await openNotebook(name);assert.equal((await db.getScene(sid)).state.environment.scale,.9);await db.deleteProject(pid);await assert.rejects(()=>db.getAsset(pid,a.id));assert.equal((await db.getProject(p2.id)).scenes.length,1);db.close()
console.log(JSON.stringify({pass:true,migrationV1:true,embeddedPNG:true,externalURIRejected:true,badGLBRejected:true,assetBytes:true,independentTransforms:true,projectIsolation:true,backupRemapsAssetsAndSnapshots:true,selectedSceneImport:true,restart:true,cascade:true}))
