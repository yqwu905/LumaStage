import assert from 'node:assert/strict'
import path from 'node:path'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {FileRenderBridge} from '../electron/ue-bridge.cjs'
import {initial} from '../src/state.js'
import {ueRenderSpec} from '../src/ue-spec.js'
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
// Node's Blob is native; GLTFExporter requires this browser-style adapter.
globalThis.FileReader=class {
 readAsArrayBuffer(blob){blob.arrayBuffer().then(b=>{this.result=b;this.onloadend?.()})}
}
const fixture=new T.Scene()
const sphere=new T.Mesh(new T.SphereGeometry(.29,48,32),new T.MeshStandardMaterial({color:0xdfab92,roughness:.6}))
sphere.position.set(0,1.3,0); sphere.name='CAST_RECV_testSphere';fixture.add(sphere)
const avatar=process.env.GODOT_ACTOR==='1'?await readFile('validation/godot-fixtures/actor0.glb'):Buffer.from(await new GLTFExporter().parseAsync(fixture,{binary:true}))
const posed=process.env.GODOT_ACTOR==='1'?await readFile('validation/godot-fixtures/actor1.glb'):avatar
const environment=await readFile('public/examples/WindowStudio.glb')
const s=initial();s.cam.p=[0,1.32,2.18];s.cam.t=[0,1.3,0];s.cam.mm=50;s.room.ambient=.12
s.lights=s.lights.slice(0,1);s.lights[0].power=145;s.lights[0].p=[-.8,1.9,1.5]
const exe=path.resolve(process.env.GODOT_EXE)
const project=path.resolve('../Godot')
const bridge=new FileRenderBridge({executable:exe,args:['--path',project],runtime:'godot',timeout:120000})
const output=path.resolve(process.env.GODOT_OUTPUT||'validation/godot');await mkdir(output,{recursive:true})
try{
 const mode=process.env.GODOT_MODE||'compatibility'
 const tests=[['base',()=>{}],['off',x=>x.lights[0].on=false],['warm',x=>x.lights[0].temp=2900],['focal',x=>x.cam.mm=75]]
 if(process.env.GODOT_ACTOR==='1')tests.push(['pose',()=>{}])
 if(mode==='forward')tests.push(['softbox',x=>{x.lights[0].w=20;x.lights[0].h=20}])
 for (const [label,fn] of tests) {
  const st=structuredClone(s);fn(st)
  const spec=ueRenderSpec(st,{mode,longEdge:320,samples:4})
  const result=await bridge.render(spec,{avatar:label==='pose'?posed:avatar,environment})
  assert.equal(result.receipt.runtime,'godot')
  assert.equal(result.receipt.mode,mode)
  await writeFile(path.join(output,label+'.png'),result.bytes)
  console.log(label,JSON.stringify(result.receipt),result.bytes.byteLength)
 }
 await assert.rejects(()=>bridge.render(ueRenderSpec(s,{mode:'path'}),{avatar,environment}),/模式无效/)
}finally{await bridge.close()}
