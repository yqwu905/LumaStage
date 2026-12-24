// Scene imports never execute file contents and never update an existing record.
import {parseState} from './state.js'
import {unpackNotebook} from './notebook-store.js'
export async function readSceneFile(file){
 if(!/\.json$/i.test(file.name))throw Error('仅支持 LumaStage 场景 JSON')
 if(file.size>1048576)throw Error('场景 JSON 超过 1 MB')
 try{return parseState((await file.text()).replace(/^\uFEFF/,''))}
 catch{throw Error('不是有效的 LumaStage 场景 JSON，或场景参数不兼容')}
}
export async function readSceneImports(files){
 const entries=[],errors=[]
 for(const file of files){
  try{
   if(/\.lumanb$/i.test(file.name)){
    const data=await unpackNotebook(file)
    if(!data.scenes.length)throw Error('该备份没有场景')
    for(const item of data.scenes.sort((a,b)=>a.order-b.order))
      entries.push({state:item.state,notes:item.notes,source:file.name,asset:data.assets.find(a=>a.id===item.state.environment?.assetId)||null})
   }else entries.push({state:await readSceneFile(file),notes:'',source:file.name})
  }catch(err){errors.push({name:file.name,message:err.message})}
 }
 return {entries,errors}
}
