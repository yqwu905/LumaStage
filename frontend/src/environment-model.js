import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {validateGLB} from './environment-format.js'
export function disposeEnvironment(root){
 if(!root)return
 const gs=new Set(),ms=new Set(),ts=new Set(),sources=new Set()
 root.traverse(o=>{
  if(o.geometry)gs.add(o.geometry)
  for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){
   ms.add(m);for(const v of Object.values(m))if(v?.isTexture){ts.add(v);if(v.source?.data?.close)sources.add(v.source.data)}
  }
 })
 root.removeFromParent();for(const g of gs)g.dispose();for(const m of ms)m.dispose();for(const t of ts)t.dispose();for(const s of sources)s.close()
}
export async function decodeEnvironment(blob){
 const json=await validateGLB(blob)
 const manager=new T.LoadingManager()
 manager.setURLModifier(url=>{if(!/^(blob:|data:)/i.test(url))throw Error('背景模型不允许访问外部资源');return url})
 const loader=new GLTFLoader(manager)
 let loaded
 try{loaded=await loader.parseAsync(await blob.arrayBuffer(),'')}
 catch(e){throw Error('无法解析 GLB：'+(e?.message||'不兼容的模型'))}
 const root=new T.Group();root.name='Imported Environment';root.add(loaded.scene)
 try{
  // GLTFLoader may resolve a failed image load as null. Reject instead of
  // silently rendering a textureless background.
  for(let i=0;i<(json.textures||[]).length;i++){
   const tex=await loaded.parser.getDependency('texture',i)
   if(!tex?.image)throw Error('第 '+(i+1)+' 张贴图无法读取，请检查嵌入纹理格式')
  }
  let meshes=0,triangles=0
  root.traverse(o=>{
   // Imported cameras and lights must not alter the user's camera/light rig.
   if(o.isCamera||o.isLight)o.visible=false
   if(o.isMesh){meshes++;const g=o.geometry;triangles+=(g?.index?.count??g?.attributes?.position?.count??0)/3;o.castShadow=true;o.receiveShadow=true}
  })
  const box=new T.Box3().setFromObject(root,true),size=box.getSize(new T.Vector3())
  if(!meshes||box.isEmpty()||![...box.min.toArray(),...box.max.toArray()].every(Number.isFinite)||size.length()<1e-9)throw Error('背景没有有效的可见网格')
  if(triangles>5000000)throw Error('模型超过 500 万三角面，请简化模型后导入')
  return {root,bounds:{min:box.min.toArray(),max:box.max.toArray()},meshes,triangles:Math.round(triangles),textures:(json.textures||[]).length}
 }catch(e){disposeEnvironment(root);throw e}
}
