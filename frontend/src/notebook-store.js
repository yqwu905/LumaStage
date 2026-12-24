// Local, versioned Notebook database. Scene state and original image blobs
// are separate records, so saving a light parameter never rewrites an image.
import {initial,parseState} from './state.js'
import {validateGLB,GLB_MIME,MAX_ENV_BYTES} from './environment-format.js'
export const DB_NAME='lumastage-notebook-v1'
const id=()=>crypto.randomUUID()
const now=()=>Date.now()
const clean=(v,max=120)=>String(v??'').trim().slice(0,max)
const note=v=>clean(v,20000)
const stateValue=v=>parseState(JSON.stringify(v))
const allowed=new Set(['image/png','image/jpeg','image/webp'])
const imageType=b=>allowed.has(b?.type)&&b.size>0
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})
const completion=t=>new Promise((res,rej)=>{t.oncomplete=res;t.onabort=()=>rej(t.error||Error('数据库操作已取消'));t.onerror=()=>{}})
const sorted=a=>a.sort((x,y)=>x.order-y.order||x.id.localeCompare(y.id))
const typeStore=x=>x.type==='scene'?'scenes':'images'
const projName=v=>clean(v)||'未命名项目'
const sceneName=v=>clean(v,54)||'新场景'
function requireProject(p){if(!p)throw Error('项目不存在');return p}
function requireItem(p){if(!p)throw Error('条目不存在');return p}
export async function openNotebook(name=DB_NAME){
 const r=indexedDB.open(name,2)
 r.onupgradeneeded=()=>{
  const d=r.result
  if(!d.objectStoreNames.contains('projects'))d.createObjectStore('projects',{keyPath:'id'})
  for(const n of ['scenes','images','assets'])if(!d.objectStoreNames.contains(n))d.createObjectStore(n,{keyPath:'id'}).createIndex('project','projectId')
 }
 const db=await req(r)
 db.onversionchange=()=>db.close()
 async function transaction(stores,mode,fn){
  const t=db.transaction(stores,mode)
  const done=completion(t);done.catch(()=>{})
  const a=Object.fromEntries(stores.map(x=>[x,t.objectStore(x)]))
  try{const v=await fn(a);await done;return v}
  catch(e){try{t.abort()}catch{}await done.catch(()=>{});throw e}
 }
 const read=(stores,fn)=>transaction(stores,'readonly',fn)
 const write=(stores,fn)=>transaction(stores,'readwrite',fn)
 const all=async(s,p)=>req(s.index('project').getAll(p))
 const touch=async(s,p)=>{p.updatedAt=now();await req(s.put(p))}
 const reserve=async(s,p)=>{const n=p.nextOrder++;await touch(s,p);return n}
 const requireAsset=async(store,pid,state)=>{
  if(state?.environment){const a=await req(store.get(state.environment.assetId));if(a?.projectId!==pid)throw Error('缺少背景模型，请使用带模型的 .lumanb 场景包导入')}
 }
 const assetRecord=(pid,name,blob,assetId=id())=>({id:assetId,projectId:pid,name:clean(name)||'背景.glb',blob:blob.slice(0,blob.size,GLB_MIME),createdAt:now()})
 const service={
  async addAsset(pid,name,blob){
   await validateGLB(blob)
   const a=assetRecord(pid,name,blob)
   return write(['projects','assets'],async({projects,assets})=>{const p=requireProject(await req(projects.get(pid)));await req(assets.add(a));await touch(projects,p);return a})
  },
  async getAsset(pid,assetId){
   return read(['assets'],async({assets})=>{const a=await req(assets.get(assetId));if(a?.projectId!==pid)throw Error('未找到此项目的背景模型');return a})
  },
  async listAssets(pid){
   return read(['assets'],async({assets})=>(await all(assets,pid)).map(({blob,...a})=>({...a,size:blob.size})))
  },
  close:()=>db.close(),
  async listProjects(){
   return read(['projects','scenes','images'],async({projects,scenes,images})=>{
    const ps=await req(projects.getAll())
    return Promise.all(ps.sort((a,b)=>b.updatedAt-a.updatedAt||a.id.localeCompare(b.id)).map(async p=>({...p,sceneCount:await req(scenes.index('project').count(p.id)),imageCount:await req(images.index('project').count(p.id))})))
   })
  },
  async createProject(name,notes=''){
   const t=now(),p={id:id(),name:projName(name),notes:note(notes),nextOrder:0,createdAt:t,updatedAt:t}
   await write(['projects'],async({projects})=>req(projects.add(p)));return p
  },
  async updateProject(pid,patch){
   return write(['projects'],async({projects})=>{const p=requireProject(await req(projects.get(pid)));if(Object.hasOwn(patch,'name'))p.name=projName(patch.name);if(Object.hasOwn(patch,'notes'))p.notes=note(patch.notes);await touch(projects,p);return p})
  },
  async getProject(pid){
   return read(['projects','scenes','images'],async({projects,scenes,images})=>({project:requireProject(await req(projects.get(pid))),scenes:sorted(await all(scenes,pid)),images:sorted(await all(images,pid))}))
  },
  async deleteProject(pid){
   return write(['projects','scenes','images','assets'],async({projects,scenes,images,assets})=>{
    for(const s of [scenes,images,assets])for(const key of await req(s.index('project').getAllKeys(pid)))await req(s.delete(key))
    await req(projects.delete(pid))
   })
  },
  async createScene(pid,name='新场景',input=initial(),notes=''){
   const v=stateValue(input);v.title=sceneName(name||v.title)
   return write(['projects','scenes','assets'],async({projects,scenes,assets})=>{
    const p=requireProject(await req(projects.get(pid))),t=now()
    await requireAsset(assets,pid,v)
    const s={id:id(),type:'scene',projectId:pid,state:v,notes:note(notes),order:await reserve(projects,p),createdAt:t,updatedAt:t}
    await req(scenes.add(s));return s
   })
  },
  async importScenes(pid,entries){
   const inputs=entries.map(e=>({state:stateValue(e.state),notes:note(e.notes),asset:e.asset||null}))
   if(!inputs.length)return []
   const decoded=new Map()
   for(const v of inputs)if(v.asset){
    if(!v.state.environment||v.asset.id!==v.state.environment.assetId)throw Error('背景模型引用不匹配')
    if(!decoded.has(v.asset)){await validateGLB(v.asset.blob);decoded.set(v.asset,id())}
   }
   return write(['projects','scenes','assets'],async({projects,scenes,assets})=>{
    const p=requireProject(await req(projects.get(pid))),t=now(),created=[]
    for(const [a,aid] of decoded)await req(assets.add(assetRecord(pid,a.name,a.blob,aid)))
    for(const v of inputs){
     if(v.asset)v.state.environment.assetId=decoded.get(v.asset)
     await requireAsset(assets,pid,v.state)
     const s={id:id(),type:'scene',projectId:pid,state:v.state,notes:v.notes,order:p.nextOrder++,createdAt:t,updatedAt:t}
     await req(scenes.add(s));created.push(s)
    }
    await touch(projects,p);return created
   })
  },
  async getScene(sid){return read(['scenes'],async({scenes})=>requireItem(await req(scenes.get(sid))))},
  async updateScene(sid,input){
   const v=stateValue(input)
   return write(['projects','scenes','assets'],async({projects,scenes,assets})=>{
    const s=requireItem(await req(scenes.get(sid))),p=requireProject(await req(projects.get(s.projectId)))
    await requireAsset(assets,s.projectId,v)
    s.state=v;s.updatedAt=now();await req(scenes.put(s));await touch(projects,p);return s
   })
  },
  async editScene(sid,{name,notes}){
   return write(['projects','scenes'],async({projects,scenes})=>{
    const s=requireItem(await req(scenes.get(sid))),p=requireProject(await req(projects.get(s.projectId)))
    if(name!==undefined)s.state.title=sceneName(name)
    if(notes!==undefined)s.notes=note(notes)
    s.updatedAt=now();await req(scenes.put(s));await touch(projects,p);return s
   })
  },
  async duplicateScene(sid){const s=await service.getScene(sid);return service.createScene(s.projectId,sceneName(s.state.title.slice(0,48)+' 副本'),s.state,s.notes)},
  async deleteScene(sid){
   return write(['projects','scenes','images'],async({projects,scenes,images})=>{
    const s=requireItem(await req(scenes.get(sid))),p=requireProject(await req(projects.get(s.projectId)))
    // Keep the photographs: only remove the association with the deleted scene.
    for(const i of await all(images,s.projectId))if(i.sceneId===sid){i.sceneId=null;await req(images.put(i))}
    await req(scenes.delete(sid));await touch(projects,p)
   })
  },
  async addImage(pid,blob,{name='图片',notes='',sceneId=null,kind='reference',thumb=null,width=null,height=null,snapshot=null}={}){
   if(!imageType(blob))throw Error('仅支持有效 PNG、JPEG、WebP 图片')
   if(thumb&&!imageType(thumb))throw Error('缩略图格式无效')
   const sceneState=snapshot?stateValue(snapshot):null
   return write(['projects','scenes','images','assets'],async({projects,scenes,images,assets})=>{
    const p=requireProject(await req(projects.get(pid)))
    await requireAsset(assets,pid,sceneState)
    if(sceneId&&(await req(scenes.get(sceneId)))?.projectId!==pid)throw Error('图片不能关联其他项目的场景')
    const t=now(),i={id:id(),type:'image',projectId:pid,sceneId,kind:kind==='render'?'render':'reference',name:clean(name)||'图片',notes:note(notes),blob,thumb,width,height,snapshot:sceneState,order:await reserve(projects,p),createdAt:t,updatedAt:t}
    await req(images.add(i));return i
   })
  },
  async getImage(iid){return read(['images'],async({images})=>requireItem(await req(images.get(iid))))},
  async editImage(iid,patch){
   return write(['projects','scenes','images'],async({projects,scenes,images})=>{
    const i=requireItem(await req(images.get(iid))),p=requireProject(await req(projects.get(i.projectId)))
    if(Object.hasOwn(patch,'name'))i.name=clean(patch.name)||'图片'
    if(Object.hasOwn(patch,'notes'))i.notes=note(patch.notes)
    if(Object.hasOwn(patch,'sceneId')){
     if(patch.sceneId&&(await req(scenes.get(patch.sceneId)))?.projectId!==i.projectId)throw Error('图片不能关联其他项目的场景')
     i.sceneId=patch.sceneId||null
    }
    i.updatedAt=now();await req(images.put(i));await touch(projects,p);return i
   })
  },
  async deleteImage(iid){
   return write(['projects','images'],async({projects,images})=>{
    const i=requireItem(await req(images.get(iid))),p=requireProject(await req(projects.get(i.projectId)));await req(images.delete(iid));await touch(projects,p)
   })
  },
  async move(pid,itemId,type,direction){
   return write(['projects','scenes','images'],async({projects,scenes,images})=>{
    const p=requireProject(await req(projects.get(pid))),items=sorted([...(await all(scenes,pid)),...(await all(images,pid))])
    const at=items.findIndex(i=>i.id===itemId&&i.type===type),to=at+(direction<0?-1:1)
    if(at<0||to<0||to>=items.length)return false
    const a=items[at],b=items[to];[a.order,b.order]=[b.order,a.order]
    const stores={scenes,images};await req(stores[typeStore(a)].put(a));await req(stores[typeStore(b)].put(b));await touch(projects,p);return true
   })
  },
  async exportProject(pid){
   const data=await read(['projects','scenes','images','assets'],async({projects,scenes,images,assets})=>({project:requireProject(await req(projects.get(pid))),scenes:sorted(await all(scenes,pid)),images:sorted(await all(images,pid)),assets:await all(assets,pid)}))
   return packNotebook(data)
  },
  async exportScene(sid){
   const s=await service.getScene(sid),assets=s.state.environment?[await service.getAsset(s.projectId,s.state.environment.assetId)]:[]
   return packNotebook({project:{name:s.state.title,notes:s.notes},scenes:[{...s,order:0}],images:[],assets})
  },
  async importProject(file){
   const data=await unpackNotebook(file);const t=now(),pid=id(),mapping=new Map(),amap=new Map()
   for(const a of data.assets)amap.set(a.id,id())
   for(const s of data.scenes)mapping.set(s.id,id())
   const remap=s=>{if(s?.environment)s.environment.assetId=amap.get(s.environment.assetId);return s}
   const rows=sorted([...data.scenes,...data.images])
   const p={id:pid,name:projName(data.project.name),notes:note(data.project.notes),createdAt:t,updatedAt:t,nextOrder:rows.length}
   const records=rows.map((row,order)=>row.type==='scene'?{...row,state:remap(row.state),id:mapping.get(row.id),projectId:pid,order,createdAt:t,updatedAt:t}:{...row,snapshot:remap(row.snapshot),id:id(),projectId:pid,sceneId:mapping.get(row.sceneId)||null,order,createdAt:t,updatedAt:t})
   await write(['projects','scenes','images','assets'],async stores=>{
    await req(stores.projects.add(p))
    for(const a of data.assets)await req(stores.assets.add(assetRecord(pid,a.name,a.blob,amap.get(a.id))))
    for(const row of records)await req(stores[typeStore(row)].add(row))
   })
   return p
  }
 }
 return service
}
// Portable binary format: 8-byte magic + uint32 little-endian manifest length +
// UTF-8 manifest + original binary images and thumbnails. Blob slices do not
// base64-encode large photos; IDs are remapped and all scene states validated.
const MAGIC='LUMANB01',encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true})
export function packNotebook({project,scenes,images,assets=[]}){
 const binary=[]
 const meta=images.map(({blob,thumb,...i})=>{
  const b={size:blob.size,mime:blob.type};binary.push(blob)
  const t=thumb?{size:thumb.size,mime:thumb.type}:null;if(thumb)binary.push(thumb)
  return {...i,blob:b,thumb:t}
 })
 const assetMeta=assets.map(({blob,...a})=>{binary.push(blob);return {id:a.id,name:a.name,blob:{size:blob.size,mime:GLB_MIME}}})
 const manifest=encoder.encode(JSON.stringify({version:assets.length?2:1,project,scenes,images:meta,...(assets.length?{assets:assetMeta}:{})}))
 if(manifest.length>0xffffffff)throw Error('Notebook 元数据超出格式限制')
 const header=new Uint8Array(12);header.set(encoder.encode(MAGIC));new DataView(header.buffer).setUint32(8,manifest.length,true)
 return new Blob([header,manifest,...binary],{type:'application/octet-stream'})
}
export async function unpackNotebook(file){
 const invalid=()=>{throw Error('Notebook 文件损坏或格式不兼容')}
 if(!(file instanceof Blob)||file.size<12)invalid()
 const head=new Uint8Array(await file.slice(0,12).arrayBuffer());if(decoder.decode(head.subarray(0,8))!==MAGIC)invalid()
 const len=new DataView(head.buffer).getUint32(8,true)
 if(!len||12+len>file.size||len>64*1024*1024)invalid()
 let d
 try{d=JSON.parse(decoder.decode(await file.slice(12,12+len).arrayBuffer()))}catch{invalid()}
 if(![1,2].includes(d?.version)||!d.project||typeof d.project.name!=='string'||!Array.isArray(d.scenes)||!Array.isArray(d.images))invalid()
 let offset=12+len;const ids=new Set(),orders=new Set(),validId=x=>typeof x==='string'&&x.length>0&&x.length<=128
 const base=(x,type)=>{
  if(!x||x.type!==type||!validId(x.id)||ids.has(x.id)||!Number.isSafeInteger(x.order)||x.order<0||orders.has(x.order))invalid()
  ids.add(x.id);orders.add(x.order)
  return {id:x.id,type,order:x.order,notes:note(x.notes)}
 }
 const scenes=d.scenes.map(x=>({...base(x,'scene'),state:stateValue(x.state)}))
 const sids=new Set(scenes.map(s=>s.id))
 const readBlob=(x,types=allowed)=>{
  if(!x||!types.has(x.mime)||!Number.isSafeInteger(x.size)||x.size<=0||x.size>file.size-offset)invalid()
  const b=file.slice(offset,offset+x.size,x.mime);offset+=x.size;return b
 }
 const dim=x=>Number.isSafeInteger(x)&&x>0?x:null
 const images=d.images.map(x=>({...base(x,'image'),name:clean(x.name)||'图片',kind:x.kind==='render'?'render':'reference',sceneId:sids.has(x.sceneId)?x.sceneId:null,blob:readBlob(x.blob),thumb:x.thumb?readBlob(x.thumb):null,width:dim(x.width),height:dim(x.height),snapshot:x.snapshot?stateValue(x.snapshot):null}))
 const assets=[],assetIds=new Set()
 if(d.version===2){
  if(!Array.isArray(d.assets))invalid()
  for(const a of d.assets){
   if(!a||!validId(a.id)||assetIds.has(a.id)||typeof a.name!=='string'||a.blob?.size>MAX_ENV_BYTES)invalid()
   const blob=readBlob(a.blob,new Set([GLB_MIME]));await validateGLB(blob)
   assetIds.add(a.id);assets.push({id:a.id,name:clean(a.name),blob})
  }
 }
 for(const s of [...scenes.map(x=>x.state),...images.map(x=>x.snapshot)])if(s?.environment&&!assetIds.has(s.environment.assetId))invalid()
 if(offset!==file.size)invalid()
 return {project:{name:projName(d.project.name),notes:note(d.project.notes)},scenes,images,assets}
}
