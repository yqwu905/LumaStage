import {initial,presets} from './state.js'
import {openNotebook} from './notebook-store.js'
import {readSceneImports} from './scene-import.js'
import {makeEnvironment} from './environment-format.js'
import {decodeEnvironment,disposeEnvironment} from './environment-model.js'
import './notebook.css'
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const date=v=>new Date(v).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
const sz=v=>v>1048576?(v/1048576).toFixed(1)+' MB':Math.ceil(v/1024)+' KB'
const btn=(a,t,cls='',iid='',type='')=>`<button data-nb="${a}" ${iid?'data-id="'+esc(iid)+'"':''} ${type?'data-type="'+type+'"':''} class="${cls}">${t}</button>`
const mimeExt={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}
function filename(i){const ext=mimeExt[i.blob.type];return new RegExp('[.]'+ext+'$','i').test(i.name)||i.blob.type==='image/jpeg'&&/[.]jpeg$/i.test(i.name)?i.name:i.name+'.'+ext}
export async function photoThumbnail(blob){
 const bitmap=await createImageBitmap(blob)
 try{
  const {width,height}=bitmap
  const scale=Math.min(1,420/Math.max(width,height)),c=document.createElement('canvas')
  c.width=Math.max(1,Math.round(width*scale));c.height=Math.max(1,Math.round(height*scale))
  const ctx=c.getContext('2d');ctx.fillStyle='#222327';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height)
  const thumb=await new Promise(r=>c.toBlob(r,'image/jpeg',.84))
  return {thumb,width,height}
 }finally{bitmap.close()}
}
function diagram(s){
 const a=s.state.actor.p,c=s.state.cam.p,points=[a,c,...s.state.lights.map(l=>l.p)]
 const scale=100/Math.max(2.4,...points.flatMap(p=>[Math.abs(p[0]-a[0]),Math.abs(p[2]-a[2])]))
 const p=x=>[160+(x[0]-a[0])*scale,84+(x[2]-a[2])*scale]
 const [cx,cy]=p(c)
 return `<svg class="nb-map" viewBox="0 0 320 168" aria-label="场景俯视示意"><defs><pattern id="g-${s.id}" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#353a3a" stroke-width=".6"/></pattern></defs><rect width="320" height="168" rx="6" fill="#202422"/><rect width="320" height="168" rx="6" fill="url(#g-${s.id})"/><circle cx="160" cy="84" r="20" fill="#292f28" stroke="#465545" stroke-dasharray="3 4"/>${s.state.lights.map((l,i)=>{const [x,y]=p(l.p);return `<path d="M${x} ${y}L160 84" stroke="${l.on?'#71895b':'#505452'}" stroke-dasharray="4 4"/><rect x="${x-12}" y="${y-6}" width="24" height="12" rx="3" fill="${l.on?['#d5fa83','#a1bdd4','#efba8d'][i%3]:'#454945'}"/>`}).join('')}<path d="M${cx} ${cy}L160 84" stroke="#b6bfc7" stroke-dasharray="3 3"/><rect x="${cx-10}" y="${cy-6}" width="20" height="12" rx="3" fill="#b6bfc7"/><circle cx="160" cy="84" r="9" fill="#e3e5df"/><path d="M151 98L160 94L169 98" stroke="#e3e5df" fill="none"/></svg>`
}
export async function createNotebook({root,openScene,saveFile}){
 const db=await openNotebook()
 const ui={db,projectId:null,filter:'all',query:'',data:null,projects:[],urls:[],rev:0,busy:false}
 root.innerHTML='<div class="nb-shell"></div><dialog class="nb-dialog" id="nb-dialog"></dialog><input type="file" id="nb-images" accept="image/jpeg,image/png,image/webp" multiple hidden><input type="file" id="nb-scenes" accept=".json,.lumanb,application/json" multiple hidden><input type="file" id="nb-background" accept=".glb,model/gltf-binary" hidden><input type="file" id="nb-backup" accept=".lumanb" hidden><div class="nb-toast" hidden></div>'
 const shell=root.querySelector('.nb-shell'),d=root.querySelector('dialog');document.body.append(d)
 const toast=(t,ms=5000)=>{const el=root.querySelector('.nb-toast');el.textContent=t;el.hidden=false;clearTimeout(ui.timer);ui.timer=setTimeout(()=>el.hidden=true,ms)}
 const objectURL=b=>{const url=URL.createObjectURL(b);ui.urls.push(url);return url}
 const clearUrls=()=>{for(const u of ui.urls)URL.revokeObjectURL(u);ui.urls.length=0}
 async function form(title,fields,submit='保存',body=''){
  d.innerHTML=`<div class="nb-modal-head"><h2>${esc(title)}</h2><button type="button" data-nb-close>×</button></div><form class="nb-form">${body}${fields.map(f=>`<label>${esc(f.label)}${f.options?`<select name="${esc(f.key)}">${f.options.map(([k,v])=>`<option value="${esc(k)}" ${String(k)===String(f.value)?'selected':''}>${esc(v)}</option>`).join('')}</select>`:f.multi?`<textarea name="${esc(f.key)}" rows="4" maxlength="20000">${esc(f.value)}</textarea>`:`<input name="${esc(f.key)}" maxlength="${f.max||120}" value="${esc(f.value)}" ${f.required?'required':''}>`}</label>`).join('')}<div class="nb-modal-actions"><button type="button" data-nb-close>取消</button><button class="nb-primary" type="submit">${esc(submit)}</button></div></form>`
  return new Promise(res=>{
   let finished=false;const finish=v=>{if(finished)return;finished=true;d.close();res(v)}
   d.querySelector('form').onsubmit=e=>{e.preventDefault();finish(Object.fromEntries(new FormData(e.target)))}
   for(const b of d.querySelectorAll('[data-nb-close]'))b.onclick=()=>finish(null)
   d.oncancel=e=>{e.preventDefault();finish(null)};d.onclose=()=>{if(!finished){finished=true;res(null)}}
   d.showModal();d.querySelector('input,textarea,select')?.focus()
  })
 }
 const confirm=async(title,message)=>!!(await form(title,[],'确认删除',`<p class="nb-warning">${esc(message)}</p>`))
 const sceneFields=s=>[{key:'name',label:'场景名称',value:s?.state.title||'新场景',required:true,max:54},{key:'notes',label:'拍摄笔记',value:s?.notes||'',multi:true}]
 const projectFields=p=>[{key:'name',label:'项目名称',value:p?.name||'',required:true},{key:'notes',label:'项目描述',value:p?.notes||'',multi:true}]
 const chosen=()=>ui.data?.project
 const association=i=>ui.data?.scenes.find(s=>s.id===i.sceneId)?.state.title
 const currentItems=()=>[...(ui.data?.scenes||[]),...(ui.data?.images||[])].sort((a,b)=>a.order-b.order)
 const visibleItems=()=>currentItems().filter(i=>(ui.filter==='all'||ui.filter===i.type)&&(!ui.query||((i.type==='scene'?i.state.title:i.name)+' '+i.notes+' '+(association(i)||'')).toLowerCase().includes(ui.query.toLowerCase())))
 function card(i,n,total){
  const move=`<div class="nb-move">${n>0?btn('up','↑','nb-small',i.id,i.type):'<span></span>'}${n<total-1?btn('down','↓','nb-small',i.id,i.type):''}</div>`
  if(i.type==='scene'){
   const render=ui.data.images.filter(x=>x.sceneId===i.id&&x.kind==='render').sort((a,b)=>b.createdAt-a.createdAt)[0]
   const preview=render?`<img loading="lazy" alt="此场景的历史取景照片" src="${objectURL(render.thumb||render.blob)}">`:diagram(i)
   return `<section class="nb-card" data-card="${i.id}" data-card-type="scene"><div class="nb-card-top"><span class="nb-tag scene">³D 场景</span><small>${date(i.updatedAt)}</small>${move}</div><button class="nb-preview" data-nb="open-scene" data-id="${i.id}">${preview}<span class="nb-preview-label">${render?'历史取景':'俯视布光示意'}</span></button><div class="nb-card-body"><h3>${esc(i.state.title)}</h3><p class="nb-meta">${esc(presets[i.state.preset]?.[0]||'自定义')} · ${i.state.cam.mm} mm · ${i.state.lights.filter(l=>l.on).length} 盏灯${i.state.environment?' · 3D 背景 '+esc(i.state.environment.name):''}</p>${i.notes?`<p class="nb-notes">${esc(i.notes)}</p>`:''}<div class="nb-card-actions">${btn('open-scene','打开场景','nb-primary',i.id)}${btn('edit-scene','编辑','',i.id)}${btn('duplicate-scene','复制','',i.id)}${btn('export-scene',i.state.environment?'导出含背景场景包':'导出 JSON','',i.id)}${btn('delete-scene','删除','nb-danger',i.id)}</div></div></section>`
  }
  return `<section class="nb-card" data-card="${i.id}" data-card-type="image"><div class="nb-card-top"><span class="nb-tag ${i.kind}">${i.kind==='render'?'取景照片':'参考图片'}</span><small>${date(i.createdAt)}</small>${move}</div><button class="nb-preview" data-nb="view-image" data-id="${i.id}"><img loading="lazy" alt="${esc(i.name)}" src="${objectURL(i.thumb||i.blob)}"></button><div class="nb-card-body"><h3>${esc(i.name)}</h3><p class="nb-meta">${i.width&&i.height?i.width+' × '+i.height+' · ':''}${sz(i.blob.size)}${association(i)?' · '+esc(association(i)):''}</p>${i.notes?`<p class="nb-notes">${esc(i.notes)}</p>`:''}<div class="nb-card-actions">${btn('use-image','用作 AI 参考','nb-primary',i.id)}${btn('edit-image','编辑','',i.id)}${btn('download-image','下载','',i.id)}${btn('delete-image','删除','nb-danger',i.id)}</div>${i.snapshot?btn('restore-snapshot','从该取景恢复为新场景','nb-link',i.id):''}</div></section>`
 }
 function renderCards(){
  const host=shell.querySelector('.nb-cards');if(!host)return
  clearUrls();const items=currentItems(),shown=visibleItems()
  host.innerHTML=shown.length?shown.map(i=>card(i,items.indexOf(i),items.length)).join(''):`<div class="nb-empty"><div class="nb-empty-icon">▧</div><h3>${items.length?'没有匹配条目':'这本 Notebook 还没有内容'}</h3><p>${items.length?'试试其他筛选条件。':'创建第一套 3D 场景，或导入已有场景、参考图。'}</p>${items.length?'':btn('new-scene','＋ 新建场景','nb-primary')+btn('import-background','导入背景模型','nb-outline')+btn('import-scenes','导入场景文件','nb-outline')+btn('import-images','导入图片')}</div>`
 }
 async function render(){
  const token=++ui.rev
  const projects=await db.listProjects()
  let data=null
  if(ui.projectId){try{data=await db.getProject(ui.projectId)}catch{ui.projectId=null}}
  if(token!==ui.rev)return
  ui.projects=projects;ui.data=data;clearUrls()
  const p=data?.project
  shell.innerHTML=`<header class="nb-top"><div class="nb-brand"><span class="nb-brand-icon">◈</span><b>LumaStage</b><span class="nb-brand-sub">NOTEBOOK</span></div><div class="nb-crumb">${p?'所有项目 / '+esc(p.name):'摄影项目库'}</div><div class="spacer"></div><span class="nb-local">● 本机保存 · AI 可选</span>${btn('import-backup','打开项目备份','nb-outline')}${btn('new-project','＋ 新建项目','nb-primary')}</header><div class="nb-layout"><nav class="nb-sidebar"><div class="nb-railhead"><span>项目</span><span>${projects.length}</span></div>${btn('home','▦ 所有项目',p?'nb-nav':'nb-nav selected')}${projects.map(x=>`<button class="nb-nav ${x.id===p?.id?'selected':''}" data-nb="open-project" data-id="${x.id}"><span class="nb-folder">▰</span><span class="nb-projectname">${esc(x.name)}</span><small>${x.sceneCount+x.imageCount}</small></button>`).join('')}<div class="nb-sidebar-foot"><b>离线摄影工作台</b><p>项目与原图保存在本机。使用「导出备份」可迁移或备份整个项目。</p></div></nav><div class="nb-work">${p?`<div class="nb-project-header"><div class="nb-eyebrow">PHOTO NOTEBOOK / 项目空间</div><h1>${esc(p.name)}</h1><p>${esc(p.notes||'在此汇集拍摄场景、参考图与模拟取景结果。')}</p><div class="nb-project-toolbar">${btn('new-scene','＋ 新建 3D 场景','nb-primary')}${btn('import-background','＋ 导入背景模型','nb-primary')}${btn('import-scenes','导入场景文件','nb-outline')}${btn('import-images','＋ 导入图片','nb-outline')}<div class="spacer"></div>${btn('edit-project','编辑项目')}${btn('export-backup','导出备份')}${btn('delete-project','删除','nb-danger')}</div></div><div class="nb-filter"><div class="nb-tabs">${[['all','全部',data.scenes.length+data.images.length],['scene','场景',data.scenes.length],['image','图片',data.images.length]].map(([k,l,n])=>btn('filter:'+k,l+' <span>'+n+'</span>',ui.filter===k?'selected':'')).join('')}</div><input id="nb-search" aria-label="搜索项目内容" placeholder="搜索标题、笔记…" value="${esc(ui.query)}"></div><div class="nb-drop-hint">拖入 .glb 创建带背景的场景，或拖入 .luma.json / .lumanb 导入已有场景</div><div class="nb-cards"></div>`:`<div class="nb-project-header nb-home-header"><div class="nb-eyebrow">PHOTOGRAPHY WORKSPACE</div><h1>我的摄影 Notebook</h1><p>每个项目都是一本独立的摄影笔记。创建任意多套场景，收集参考照片，保留每次布光测试的结果。</p><div class="nb-project-toolbar">${btn('new-project','＋ 创建新项目','nb-primary')}${btn('import-backup','打开已有项目','nb-outline')}</div></div><div class="nb-projects">${projects.length?projects.map(x=>`<button class="nb-project-card" data-nb="open-project" data-id="${x.id}"><span class="nb-project-icon">▰</span><strong>${esc(x.name)}</strong><span>${x.sceneCount} 个场景 · ${x.imageCount} 张图片</span><small>最近编辑 ${date(x.updatedAt)}</small></button>`).join(''):'<div class="nb-empty"><div class="nb-empty-icon">▦</div><h3>创建你的第一个项目</h3><p>例如：银杏人像、棚拍、Cosplay 拍摄方案。</p></div>'}</div>`}</div></div>`
  if(p){renderCards();shell.querySelector('#nb-search').oninput=e=>{ui.query=e.target.value;renderCards()}}
 }
 const selectProject=async pid=>{ui.projectId=pid;ui.filter='all';ui.query='';await render()}
 async function selectSceneForImage(im){
  const scenes=ui.data?.scenes||[]
  if(!scenes.length){const s=await db.createScene(im.projectId,im.name.slice(0,40)+' · 参考');return s}
  const r=await form('选择 AI 参考对应场景',[{key:'scene',label:'场景',value:im.sceneId||scenes[0].id,options:[...scenes.map(s=>[s.id,s.state.title]),['new','＋ 新建场景']]}],'进入摄影棚')
  if(!r)return null
  return r.scene==='new'?db.createScene(im.projectId,im.name.slice(0,40)+' · 参考'):db.getScene(r.scene)
 }
 async function showImage(i){
  const url=URL.createObjectURL(i.blob)
  d.innerHTML=`<div class="nb-modal-head"><h2>${esc(i.name)}</h2><button type="button" data-nb-close>×</button></div><div class="nb-large-image"><img src="${url}" alt="${esc(i.name)}"></div><p class="nb-meta">${i.width||''} × ${i.height||''} · ${sz(i.blob.size)} · ${esc(i.notes||'')}</p><div class="nb-modal-actions"><button data-nb-close>关闭</button><button data-nb-download class="nb-primary">下载原图</button></div>`
  d.querySelector('[data-nb-download]').onclick=()=>saveFile(i.blob,filename(i))
  for(const b of d.querySelectorAll('[data-nb-close]'))b.onclick=()=>d.close()
  d.oncancel=null;d.onclose=()=>URL.revokeObjectURL(url);d.showModal()
 }
 async function addFiles(files,pid=ui.projectId,sceneId=null){
  let ok=0,errors=[]
  for(const file of files){try{if(!mimeExt[file.type])throw Error('不支持的图片格式');const t=await photoThumbnail(file);await db.addImage(pid,file,{...t,name:file.name,sceneId});ok++}catch(e){errors.push(file.name+': '+e.message)}}
  toast(`已导入 ${ok} 张${errors.length?'；失败 '+errors.length+' 张：'+errors.slice(0,3).join('；'):''}`,errors.length?10000:4000);return ok
 }
 async function handle(a,iid,type){
  const p=chosen()
  if(a==='home')return selectProject(null)
  if(a==='open-project')return selectProject(iid)
  if(a==='new-project'){const v=await form('新建摄影项目',projectFields(),'创建');if(v){const x=await db.createProject(v.name,v.notes);return selectProject(x.id)}return}
  if(a==='import-backup'){root.querySelector('#nb-backup').click();return}
  if(!p)return
  if(a==='edit-project'){const v=await form('编辑项目',projectFields(p));if(v)await db.updateProject(p.id,v)}
  else if(a==='delete-project'){if(!(await confirm('删除项目','将删除该项目及所有场景和图片。建议先导出备份。')))return;await db.deleteProject(p.id);return selectProject(null)}
  else if(a==='export-backup'){const b=await db.exportProject(p.id);saveFile(b,p.name+'.lumanb');toast('已生成完整项目备份')}
  else if(a==='new-scene'){const v=await form('新建 3D 场景',sceneFields(),'创建');if(v)await db.createScene(p.id,v.name,initial(),v.notes)}
  else if(a==='import-images'){root.querySelector('#nb-images').click();return}
  else if(a==='import-background'){root.querySelector('#nb-background').click();return}
  else if(a==='import-scenes'){root.querySelector('#nb-scenes').click();return}
  else if(a.startsWith('filter:')){ui.filter=a.split(':')[1];await render();return}
  else if(a==='open-scene'){return openScene(await db.getScene(iid))}
  else if(a==='export-scene'){const s=await db.getScene(iid);if(s.state.environment)saveFile(await db.exportScene(s.id),s.state.title+'.lumanb');else saveFile(new Blob([JSON.stringify(s.state,null,2)],{type:'application/json'}),s.state.title+'.luma.json');return}
  else if(a==='duplicate-scene'){await db.duplicateScene(iid);toast('已创建独立副本')}
  else if(a==='edit-scene'){const v=await form('编辑场景',sceneFields(await db.getScene(iid)));if(v)await db.editScene(iid,v)}
  else if(a==='delete-scene'){if(!(await confirm('删除场景','场景参数将删除；项目中的图片会保留，仅解除关联。')))return;await db.deleteScene(iid)}
  else if(a==='view-image'){return showImage(await db.getImage(iid))}
  else if(a==='download-image'){const i=await db.getImage(iid);saveFile(i.blob,filename(i));return}
  else if(a==='use-image'){const i=await db.getImage(iid),s=await selectSceneForImage(i);if(s)return openScene(s,new File([i.blob],filename(i),{type:i.blob.type}));return}
  else if(a==='edit-image'){const i=await db.getImage(iid),v=await form('编辑图片',[{key:'name',label:'名称',value:i.name,required:true},{key:'notes',label:'备注',value:i.notes,multi:true},{key:'sceneId',label:'关联场景',value:i.sceneId||'',options:[['','未关联'],...ui.data.scenes.map(s=>[s.id,s.state.title])]}]);if(v)await db.editImage(iid,v)}
  else if(a==='delete-image'){if(!(await confirm('删除图片','此图片原文件及缩略图将从项目删除。')))return;await db.deleteImage(iid)}
  else if(a==='restore-snapshot'){const i=await db.getImage(iid);if(i.snapshot){await db.createScene(p.id,i.snapshot.title.slice(0,44)+' · 取景复原',i.snapshot);toast('已新建场景，不会覆盖现有场景')}}
  else if(a==='up'||a==='down')await db.move(p.id,iid,type,a==='up'?-1:1)
  await render()
 }
 async function importBackground(file){
  const p=chosen();if(!p)throw Error('请先选择目标项目')
  if(!/\.glb$/i.test(file.name))throw Error('请导出为 .glb 格式')
  toast('正在解析 3D 背景模型…',20000)
  let decoded=await decodeEnvironment(file)
  try{
   const asset=await db.addAsset(p.id,file.name,file),state=initial()
   state.environment=makeEnvironment(asset)
   const s=await db.createScene(p.id,file.name.replace(/\.glb$/i,'').slice(0,54)||'带背景场景',state)
   const ready=decoded;decoded=null;await openScene(s,null,ready)
  }finally{if(decoded)disposeEnvironment(decoded.root)}
 }
 async function importScenes(files){
  const p=chosen();if(!p)throw Error('请先选择目标项目')
  const {entries,errors}=await readSceneImports(files)
  const issues=errors.length?'<div class="nb-import-errors"><b>无法导入 '+errors.length+' 个文件</b><ul>'+errors.map(e=>'<li>'+esc(e.name)+'：'+esc(e.message)+'</li>').join('')+'</ul></div>':''
  const rows=entries.map((e,i)=>`<label class="nb-import-row"><input type="checkbox" name="scene-${i}" value="yes" checked><div><b>${esc(e.state.title||'新场景')}</b><small>${e.state.cam.mm} mm · ${e.state.lights.filter(l=>l.on).length} 盏灯 · ${esc(e.source)}</small></div></label>`).join('')
  const result=await form('导入场景到 '+p.name,[],entries.length?'导入所选场景':'关闭',`<p class="nb-meta">支持 LumaStage 导出的 .luma.json / .json 与 .lumanb 项目备份。备份仅导入所选场景、背景模型及笔记，不复制图片。每项均生成新场景，不覆盖已有场景。</p>${entries.length?'<div class="nb-import-list">'+rows+'</div>':''}${issues}`)
  if(!result||!entries.length)return
  const selected=entries.filter((_,i)=>result['scene-'+i]==='yes')
  if(!selected.length){toast('未选择任何场景');return}
  const added=await db.importScenes(p.id,selected)
  ui.filter='scene';ui.query='';await render();toast('已导入 '+added.length+' 个独立场景')
 }
 const run=async fn=>{if(ui.busy)return;ui.busy=true;root.classList.add('nb-busy');try{await fn()}catch(e){console.error(e);toast(e.message||'操作失败',8000)}finally{ui.busy=false;root.classList.remove('nb-busy')}}
 shell.addEventListener('dragover',e=>{
  if(ui.projectId&&e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy'}
 })
 shell.addEventListener('drop',e=>{
  if(!ui.projectId||!e.dataTransfer.files.length)return
  e.preventDefault();const files=[...e.dataTransfer.files]
  run(()=>files.length===1&&/\.glb$/i.test(files[0].name)?importBackground(files[0]):importScenes(files))
 })
 shell.addEventListener('click',e=>{const b=e.target.closest('button[data-nb]');if(b)run(()=>handle(b.dataset.nb,b.dataset.id,b.dataset.type))})
 for(const [key,fn] of Object.entries({
  'nb-images':async files=>{if(ui.projectId){await addFiles(files);await render()}},
  'nb-scenes':importScenes,
  'nb-background':async files=>importBackground(files[0]),
  'nb-backup':async files=>{const p=await db.importProject(files[0]);toast('已导入为独立项目');await selectProject(p.id)}
 }))root.querySelector('#'+key).addEventListener('change',e=>{const files=[...e.target.files];e.target.value='';if(files.length)run(()=>fn(files))})
 return {
  db,
  get projectId(){return ui.projectId},
  async show(pid){root.hidden=false;ui.projectId=pid??ui.projectId;await render()},
  hide(){root.hidden=true;clearUrls();ui.rev++},
  async addRender(s,blob,state){const t=await photoThumbnail(blob);return db.addImage(s.projectId,blob,{...t,sceneId:s.id,kind:'render',name:state.title+' · '+new Date().toLocaleTimeString('zh-CN',{hour12:false}).replaceAll(':','-'),snapshot:state})},
  async chooseImage(pid){const data=await db.getProject(pid);if(!data.images.length)throw Error('项目还没有图片，请先导入');const result=await form('选择项目参考图',[{key:'image',label:'项目图片',value:data.images[0].id,options:data.images.map(i=>[i.id,i.name])}],'选用');if(!result)return null;const i=await db.getImage(result.image);return new File([i.blob],filename(i),{type:i.blob.type})},
  async addReference(s,file){const t=await photoThumbnail(file);return db.addImage(s.projectId,file,{...t,sceneId:s.id,name:file.name,kind:'reference'})}
 }
}
