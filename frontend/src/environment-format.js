// Self-contained glTF 2.0 binary model validation. All asset bytes stay local.
export const GLB_MIME='model/gltf-binary'
export const MAX_ENV_BYTES=256*1024*1024
export async function validateGLB(blob){
 if(!(blob instanceof Blob)||blob.size<20||blob.size>MAX_ENV_BYTES)throw Error('GLB 文件无效或超过 256 MB')
 const view=new DataView(await blob.slice(0,20).arrayBuffer())
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==blob.size||view.getUint32(16,true)!==0x4e4f534a)throw Error('仅支持完整 GLB / glTF 2.0 二进制模型')
 const len=view.getUint32(12,true)
 if(!len||len%4||20+len>blob.size||len>32*1024*1024)throw Error('GLB JSON 块无效')
 let json
 try{json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await blob.slice(20,20+len).arrayBuffer()))}catch{throw Error('GLB 元数据损坏')}
 if(json?.asset?.version!=='2.0'||!Array.isArray(json.meshes)||!json.meshes.length||!Array.isArray(json.scenes)||!json.scenes.length)throw Error('GLB 必须包含可用的 glTF 2.0 三维网格')
 for(const a of [...(json.buffers||[]),...(json.images||[])])if(a.uri!=null&&(typeof a.uri!=='string'||!/^data:/i.test(a.uri)))throw Error('请导出嵌入所有贴图和缓冲区的 GLB，不能包含外部文件或网络链接')
 const unsupported=(json.extensionsRequired||[]).filter(x=>['KHR_draco_mesh_compression','KHR_texture_basisu','EXT_meshopt_compression'].includes(x))
 if(unsupported.length)throw Error('当前不支持压缩网格 / KTX2 贴图，请关闭压缩后重新导出 GLB：'+unsupported.join(', '))
 return json
}
export function makeEnvironment(asset){
 return {id:'environment',name:String(asset.name||'背景模型').slice(0,54),assetId:asset.id,p:[0,0,0],yaw:0,pitch:0,roll:0,scale:1,visible:true,inWorld:true,keepStudio:false,castShadow:true,receiveShadow:true}
}
