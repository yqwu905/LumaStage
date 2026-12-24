import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
// Bake the current animated evaluator, not an A-pose or a simplified proxy.
// Preserve original UVs, vertex colors, material textures and accurate skin geometry.
export function bakeWorldMesh(mesh){
 const g=mesh.geometry.clone(),p=g.getAttribute('position'),normal=g.getAttribute('normal')
 if(mesh.isSkinnedMesh||mesh.morphTargetInfluences?.some(x=>x!==0)){
  const v=new T.Vector3(),n=new T.Vector3(),origin=new T.Vector3()
  for(let i=0;i<p.count;i++){
   mesh.getVertexPosition(i,v);p.setXYZ(i,v.x,v.y,v.z)
   if(mesh.isSkinnedMesh&&normal){
    n.fromBufferAttribute(mesh.geometry.getAttribute('normal'),i)
    origin.set(0,0,0);mesh.applyBoneTransform(i,origin)
    mesh.applyBoneTransform(i,n).sub(origin).normalize()
    normal.setXYZ(i,n.x,n.y,n.z)
   }
  }
  g.deleteAttribute('skinIndex');g.deleteAttribute('skinWeight');g.morphAttributes={}
  if(g.getAttribute('tangent'))g.deleteAttribute('tangent')
 }
 g.applyMatrix4(mesh.matrixWorld)
 // Inverting a transform flips face winding. The GLTF exporter has no parent
 // transform left after baking, so explicitly restore triangle orientations.
 if(mesh.matrixWorld.determinant()<0){
  if(g.index){const a=g.index.array;for(let i=0;i<a.length;i+=3)[a[i+1],a[i+2]]=[a[i+2],a[i+1]]}
  else for(const attr of Object.values(g.attributes)){const a=attr.array,k=attr.itemSize;for(let i=0;i<attr.count;i+=3)for(let j=0;j<k;j++)[a[(i+1)*k+j],a[(i+2)*k+j]]=[a[(i+2)*k+j],a[(i+1)*k+j]]}
 }
 const m=new T.Mesh(g,mesh.material)
 m.name=(mesh.castShadow?'CAST_':'NOCAST_')+(mesh.receiveShadow?'RECV_':'NORECV_')+(mesh.name||'mesh')
 return m
}
export async function exportWorldGLB(roots){
 const out=new T.Scene()
 for(const root of roots.filter(Boolean)){
  root.updateWorldMatrix(true,true)
  // Parent visibility is controlled by the caller; descendants keep visibility.
  const visit=(o,isRoot=false)=>{
   if(!isRoot&&!o.visible)return
   if(o.isMesh){if(!o.geometry?.getAttribute('position'))throw Error('没有顶点的模型');out.add(bakeWorldMesh(o))}
   for(const c of o.children)visit(c)
  }
  visit(root,true)
 }
 try{
  if(!out.children.length)throw Error('没有可导出的网格')
  return await new GLTFExporter().parseAsync(out,{binary:true,onlyVisible:true,maxTextureSize:4096})
 }finally{for(const o of out.children)o.geometry.dispose()}
}
