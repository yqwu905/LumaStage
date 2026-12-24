// CPU verification of the bundled skeleton, shape controls, skinning, and floor
// placement. Network and image decoding are stubbed here. Browser tests handle
// the real texture and WebGL path.
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createModel,DEFAULT_BODY,JOINTS,POSES} from '../src/model.js'
globalThis.document={baseURI:new URL('../public/',import.meta.url).href}
globalThis.fetch=async file=>new Response(await readFile(new URL(file)))
T.TextureLoader.prototype.loadAsync=async()=>new T.Texture()
const m=await createModel()
assert.deepEqual(JOINTS.map(x=>x.id).sort(),Object.keys(m.bones).sort())
assert.equal(JOINTS.length,51)
const v=new T.Vector3()
function bounds(){
  const box=new T.Box3()
  for(const mesh of m.meshes){
    for(let i=0;i<mesh.geometry.attributes.position.count;i++) {
      mesh.getVertexPosition(i,v)
      box.expandByPoint(v.applyMatrix4(mesh.matrixWorld))
    }
  }
  for (const n of [...box.min,...box.max])assert(Number.isFinite(n))
  return box
}
for(const mesh of m.meshes) {
  assert.equal(mesh.isSkinnedMesh,true)
  const {skinIndex,skinWeight}=mesh.geometry.attributes
  for (let i=0;i<skinIndex.array.length;i+=4) {
    const w=skinWeight.array.subarray(i,i+4)
    assert(Math.abs(w[0]+w[1]+w[2]+w[3]-1)<1e-5)
    assert(skinIndex.array[i]<JOINTS.length)
  }
}
for(const {pose,id} of POSES){
  m.apply({pose})
  const box=bounds()
  console.log(id,'min Y',box.min.y.toFixed(6),'max Y',box.max.y.toFixed(3))
  assert(Math.abs(box.min.y)<1e-5)
}
const fingers = JOINTS.filter(j=>/(Index|Middle|Ring|Pinky|Thumb)[123]$/.test(j.id))
assert.equal(fingers.length,30)
const actorSkin=m.meshes.find(o=>o.name==='skin')
const {skinIndex,skinWeight}=actorSkin.geometry.attributes
for (const {id} of fingers) {
  const index=m.skeleton.bones.indexOf(m.bones[id])
  const influence=skinIndex.array.findIndex((bone,i)=>bone===index && skinWeight.array[i]>.35)
  assert(influence>=0,'missing skin weights for '+id)
}
const indexTip=()=>m.bones.leftIndex3.getWorldPosition(v).clone()
const baseTip=indexTip()
m.apply({pose:{leftIndex1:[0,0,-45]}})
assert(indexTip().distanceTo(baseTip)>.01)
m.root.rotation.y=.6
m.root.position.set(.5,.7,-.2)
m.apply({height:182,pose:POSES[4].pose})
assert(Math.abs(bounds().min.y-.7)<1e-5)
const suit=m.meshes.find(x=>x.name==='suit').geometry.attributes.position.array
const skin=m.meshes.find(x=>x.name==='skin').geometry.attributes.position.array
for(const [key,y] of [['bust',1.225],['waist',1.075],['hips',.825]]){
  const arr=key==='waist'?skin:suit
  const extent=()=>{
    let x=0
    for(let i=0;i<arr.length;i+=3)
      if(Math.abs(arr[i+1]-y)<.04 && Math.abs(arr[i])<.2)x=Math.max(x,arr[i+2])
    return x
  }
  m.apply(DEFAULT_BODY)
  const ref=extent()
  m.apply({...DEFAULT_BODY,[key]:DEFAULT_BODY[key]+8})
  assert(extent()>ref+.002,key)
}
console.log('avatar ok')

