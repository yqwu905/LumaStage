import {Box3,Vector3} from 'three'
import './style.css'
import {createIcons,Aperture,Undo2,Redo2,RotateCcw,FolderOpen,Download,Camera,Plus,ChevronDown,Check,
 Lightbulb,Box,UserRound,Layers,Sun,ImageUp,PenTool,SlidersHorizontal,Eye,EyeOff,Copy,Trash2,
 Grid2x2,Scan,Focus,Move3d,Rotate3d,Crosshair,Maximize2,Minimize2,Home,ArrowDownToLine,ChevronRight,
 CircleHelp,Lock,Ellipsis,FlipHorizontal2,Expand,PanelLeft,Settings2,ChevronLeft,ScanLine,SwatchBook,View,
 Image,FileJson,Save,ShieldCheck,X,FileUp,Move,MousePointer2} from 'lucide'
import {createModel,POSES,JOINTS} from './model.js'
import {studio} from './studio.js'
import {initial,shapes,equalSize,light,presets,setPreset,objects,find,idFor,addProp,lensOf,constrain,parseState,clamp} from './state.js'
import {lenses,minFstop,maxFstop,parseLens,sensor,fov,profile} from './optics.js'
import {estimatePose,drawReference} from './pose.js'
import {runAgent,imageData} from './agent.js'
import {createNotebook} from './notebook.js'
import {readSceneFile} from './scene-import.js'
import {makeEnvironment} from './environment-format.js'
import {decodeEnvironment,disposeEnvironment} from './environment-model.js'
import {ueRenderSpec} from './ue-spec.js'
import {warpUERender} from './ue-image.js'
const icons={Aperture,Undo2,Redo2,RotateCcw,FolderOpen,Download,Camera,Plus,ChevronDown,Check,
 Lightbulb,Box,UserRound,Layers,Sun,ImageUp,PenTool,SlidersHorizontal,Eye,EyeOff,Copy,Trash2,
 Grid2x2,Scan,Focus,Move3d,Rotate3d,Crosshair,Maximize2,Minimize2,Home,ArrowDownToLine,ChevronRight,
 CircleHelp,Lock,Ellipsis,FlipHorizontal2,Expand,PanelLeft,Settings2,ChevronLeft,ScanLine,SwatchBook,View,
 Image,FileJson,Save,ShieldCheck,X,FileUp,Move,MousePointer2}
const macShortcuts=/Mac|iPhone|iPad/.test(navigator.platform||'')
const undoKey=macShortcuts?'⌘Z':'Ctrl+Z',redoKey=macShortcuts?'⇧⌘Z':'Ctrl+Shift+Z',saveKey=macShortcuts?'⌘S':'Ctrl+S'
const $=id=>document.getElementById(id)
const all=q=>[...document.querySelectorAll(q)]
const drawIcons=()=>createIcons({icons})
const icon=i=>`<i data-lucide="${i}"></i>`
const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(act,i,t='',title=t,cl='')=>`<button data-act="${act}" title="${title}" class="${cl}">${i?icon(i):''}${t}</button>`
const section=(name,inner,aside='')=>`<section><h3>${name}${aside}</h3>${inner}</section>`
const info=t=>`<p class="tip">${t}</p>`
const opts=(items,current)=>items.map(([k,l])=>`<option value="${escape(k)}" ${k===current?'selected':''}>${escape(l)}</option>`).join('')
const sel=(key,items,current,cl='')=>`<select data-field="${key}" class="${cl}">${opts(items,current)}</select>`
const tabs=(act,items,current)=>`<div class="tabs">${items.map(([k,l])=>btn(act+':'+k,null,l,l,k===current?'active':'')).join('')}</div>`
const axisNames=['X','Y','Z']
const fmt=n=>String(+n.toFixed(5))
const num=(key,n,min,max,step,unit='')=>`<div class="value"><input type="number" data-field="${key}" value="${fmt(n)}" min="${min}" max="${max}" step="${step}" aria-label="${key}">${unit?`<em>${unit}</em>`:''}</div>`
const slider=(key,label,n,min,max,step=1,unit='')=>`<div class="slider"><label>${label}</label>${num(key,n,min,max,step,unit)}<input type="range" aria-label="${label}" data-field="${key}" min="${min}" max="${max}" step="${step}" value="${n}" style="--pct:${100*(n-min)/(max-min)}%"></div>`
const axes=(key,arr,names=axisNames,min=-99,max=99,step=.01)=>`<div class="axes">${arr.map((n,i)=>`<div><b>${names[i]}</b>${num(key+'.'+i,n,min,max,step)}</div>`).join('')}</div>`
const check=(key,label,on)=>`<label class="switch">${label}<input data-field="${key}" type="checkbox" ${on?'checked':''}></label>`
const clone=structuredClone
let state=initial(),ids=['L1'],app,model,past=[],future=[],before,mode='translate',layout='split',joint='head',personTab='pose',ref,overlay=true,timer,exportCancel=false,locked=false
let firstFrame=false,notebook,activeScene=null,pendingAIFile=null,saveQueue=Promise.resolve(true),saveRevision=0,saveFailed=false,studioStarting=false
let envStatus='',ueAvailable=false,rendererMode='three',uePreviewURL=null,ueRendering=false
let agentActive=false,agentAbort,agentFile=null,agentImage=null
const aiConfig={base:'https://api.openai.com/v1',model:'gpt-6.3-astra',key:'',tokenField:'max_completion_tokens',maxTokens:3000}
const current=()=>find(state,ids[0])
const isLight=o=>o?.id?.startsWith('L')
const kind=o=>o.id==='actor'?'user-round':o.id==='cam'?'camera':o.id==='room'||o.id==='environment'?'layers':isLight(o)?'lightbulb':'box'
function notify(text,ms=3000){
 clearTimeout(timer);$('toast').textContent=text;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,ms)
}
function saveStatus(text,error=false){const el=$('nbSaveState');if(el){el.textContent=text;el.classList.toggle('error',error)}}
function queueSave(){
 if(!activeScene||!notebook)return Promise.resolve(true)
 const sid=activeScene.id,snapshot=clone(state),rev=++saveRevision
 saveStatus('保存中…')
 saveQueue=saveQueue.catch(()=>false).then(async()=>{
  try{await notebook.db.updateScene(sid,snapshot);if(rev===saveRevision){saveFailed=false;saveStatus('已保存')}return true}
  catch(e){console.error(e);if(rev===saveRevision){saveFailed=true;saveStatus('保存失败',true);notify('项目保存失败：'+e.message,7000)}return false}
 })
 return saveQueue
}
async function returnNotebook(){
 if(!activeScene||locked||studioStarting)return
 const pid=activeScene.projectId
 locked=true
 try{if(before)commit();if(!await queueSave())return
 clearUEPreview();pendingAIFile=null;activeScene=null;app?.pause?.();$('app').hidden=true
 await notebook.show(pid)}finally{locked=false}
}
function menu(){
 $('app').innerHTML=`
 <header>
  ${btn('notebook','folder-open','Notebook','返回项目笔记','nb-back')}<strong class="brand nb-studio-brand"><span>${icon('aperture')}</span>LumaStage Godot</strong>
  <input id="title" maxlength="54" aria-label="场景名"><span id="nbSaveState" class="nb-save-state">已保存</span>
  <div class="tools">${btn('undo','undo-2','','撤销  '+undoKey)}${btn('redo','redo-2','','重做  '+redoKey)}${btn('reset','rotate-ccw','','复位整个场景')}</div>
  <div class="spacer"></div>
  ${btn('ai','sun','AI 摄影助手','根据提示词或参考图调整场景','accent')}${btn('background-file','layers','背景','导入 3D 背景模型 GLB','accent')}${btn('help','circle-help','','操作帮助')}${btn('open','folder-open','','导入 JSON 为新场景')}${btn('save','save','','保存场景至项目')}${btn('export-json','file-json','','导出场景（含背景时为 .lumanb）')}${btn('export','camera','保存取景','保存照片到项目或下载','primary')}
 </header>
 <main>
 <aside id="left">
  <div id="outliner"></div>
  <div id="presets"></div>
  <div class="spacer"></div>
  <div class="badge">${icon('shield-check')} 本机运行 · AI 可选</div>
 </aside>
 <article>
  <div class="viewbar">
  <div class="tools" id="modes">${btn('mode:translate','move-3d','','移动 · W')}${btn('mode:rotate','rotate-3d','','旋转人物或道具 · E')}${btn('mode:aim','crosshair','','移动相机或灯的目标点 · T')}</div>
  <div id="layouts"></div><div class="tools ue-tools"><select id="rendererMode" aria-label="摄影渲染引擎"><option value="three">Three.js 交互预览</option><option value="forward">Godot Forward+（高画质）</option><option value="compatibility">Godot Compatibility（兼容）</option></select>${btn('ue-preview','camera','渲染预览','使用 Godot 渲染当前场景')}</div>
  <div class="tools">${btn('grid','grid-2x2','','切换场地网格')}${btn('top','arrow-down-to-line','','俯视布光')}${btn('home','home','','返回透视图')}</div>
  </div>
  <div id="views">
   <canvas id="gl"></canvas>
   <div id="world"><div class="floating lefttitle"><i></i> 布光视图</div><div id="labels"></div>
   <div class="footnote">左键环绕　右键平移　滚轮缩放</div></div>
   <div id="photo"><div id="frame"><img id="uePhoto" alt="Godot 取景" hidden><div id="thirds"></div><div id="corner"></div></div><div class="floating righttitle"><i></i> 取景器</div>
    ${btn('thirds','scan-line','','切换九宫格','overlayBtn')}<div id="sample"></div><div id="ueStatus"></div></div>
  </div>
  <div class="specs" id="specs"></div>
 </article>
 <aside id="right"><div id="head"></div><div id="inspector"></div></aside>
 </main>
 <footer><span id="hint"></span><div class="spacer"></div><span id="summary"></span></footer>
 <div id="toast" hidden></div>
 <dialog id="modal"></dialog>
 <dialog id="aiModal" aria-label="AI 摄影助手"></dialog>
 <input type="file" id="backgroundFile" accept=".glb,model/gltf-binary" hidden><input type="file" id="sceneFile" accept=".json" hidden><input id="lensFile" type="file" accept=".json" hidden><input id="picture" type="file" accept="image/jpeg,image/png,image/webp" hidden>`
}
function outliner(){
 const list=objects(state).map(o=>`<div class="obj ${ids.includes(o.id)?'chosen':''}"><button data-act="pick:${o.id}">${icon(kind(o))}<span>${escape(o.name)}</span>${isLight(o)?`<small>${o.id}</small>`:''}</button>${isLight(o)?btn('on:'+o.id,o.on?'eye':'eye-off','','开关此灯'):''}</div>`).join('')
 $('outliner').innerHTML=section('场景对象',list+btn('background-file','layers','导入背景 GLB','导入三维背景模型','wide')+btn('background-library','folder-open','项目背景库','复用本项目的模型','wide')+(state.environment?'<p id="env-status" class="tip">'+escape(envStatus)+'</p>':''),btn('add','plus','','添加灯或道具'))
 $('presets').innerHTML=section('布光预设',presets.map(([name,bg,lights],i)=>{
  const sym=`<svg viewBox="0 0 40 32" class="map"><circle cx="20" cy="16" r="3" fill="#e2e6eb"/><path d="M18 20L20 22L22 20" stroke="#c0c7d3" fill="none"/>${lights.map((l,j)=>{
   const x=20+l.p[0]*8,y=15+l.p[2]*6
   return `<path d="M20,16L${x},${y}" stroke="#586064" stroke-width="1.2"/><rect x="${x-4}" y="${y-1.7}" width="8" height="3.4" rx="1" fill="${j===0?'#d5fa83':j===1?'#a1bdd4':'#efba8d'}" transform="rotate(${-Math.atan2(l.p[0],l.p[2])*180/Math.PI},${x},${y})"/>`
  }).join('')}</svg>`
  return `<button data-act="preset:${i}" class="preset ${state.preset===i?'set':''}">${sym}${name}${state.preset===i?icon('check'):''}</button>`
 }).join(''))
}
function location(o){
 return section('位置　<small>米</small>',axes('p',o.p)+(o.t?`<h4>朝向目标　<small>米</small></h4>${axes('t',o.t)}${slider('roll','滚转',o.roll,-180,180,1,'°')}`:slider('yaw','水平旋转',o.yaw,-180,180,1,'°')))
}
function lightPanel(o){
 return section('光源',slider('power','相对强度',o.power,0,400,1,'%')+slider('temp','色温',o.temp,1800,11000,50,'K'),check('on','',o.on))+
 section('控光附件',sel('shape',Object.entries(shapes).map(([k,a])=>[k,a[0]]),o.shape)+
 slider('w',equalSize(o.shape)?o.shape==='square'?'边长':'直径':'宽度',o.w,3,250,1,'cm')+
 (equalSize(o.shape)?'':slider('h','高度',o.h,3,250,1,'cm'))+
 check('grid','蜂巢控光',o.grid)+info('尺寸影响发光面采样和阴影柔度。蜂巢收窄光束并降低通光量。反光板按独立补光近似。'))+
 location(o)+section('操作',`<div class="row">${btn('duplicate','copy','复制灯光')}${btn('remove','trash-2','删除')}</div>`)
}
function actorPanel(o){
 return `<div class="pad">${tabs('person',[['pose','姿态'],['body','身材与位置']],personTab)}</div>`+
 (personTab==='body'?section('身体参数',slider('height','身高',o.height,145,195,1,'cm')+slider('bust','胸围',o.bust,68,116,1,'cm')+slider('waist','腰围',o.waist,50,92,1,'cm')+slider('hips','臀围',o.hips,74,124,1,'cm')+info('身高指直立身高。三围用局部网格形变近似，极端组合有限幅，非人体测量值。'))+location(o):
 section('照片估姿',btn('posefile','image-up','从照片提取姿态','JPG / PNG / WebP','wide accent')+
 (ref?`<canvas id="reference"></canvas><div class="row">${btn('overlay',null,overlay?'隐藏骨架':'叠加骨架')}${btn('clearRef',null,'关闭参考')}</div><p class="confidence">可见度 ${Math.round(ref.confidence*100)}%　手部 ${ref.hands} / 2</p>${info(escape(ref.note))}${ref.uncertain.length?info('请复核　'+escape(ref.uncertain.join('、'))):''}`:info('本机识别单人全身照。深度和遮挡为估计，导入后可逐关节修正。')))+
 section('动作模板',`<div class="poses">${POSES.map(p=>btn('pose:'+p.id,null,p.label,p.label,p.label===o.poseName?'active':'')).join('')}</div>`)+
 section('关节微调',sel('joint',JOINTS.map(j=>[j.id,j.label]),joint)+axisNames.map((k,i)=>slider('joint.'+i,k+' 轴',(o.pose[joint]||[0,0,0])[i],-180,180,1,'°')).join('')+info('左右按模特自身方向。角度相对绑定姿态，手指可逐节调整。'),btn('zero','rotate-ccw','','将当前关节归零')))
}
function cameraPanel(c){
 const l=lensOf(c),list=[...lenses,...(c.custom?[c.custom]:[])]
 const lensRow=sel('lens',list.map(l=>[l.id,l.name]),c.lens)
 const params=section('镜头　<small>原厂 50 款 + 3 个 TC 档</small>',lensRow+
 tabs('dx',[['fx','FX 全画幅'],['dx','DX 裁切']],c.dx?'dx':'fx')+
 tabs('orientation',[['portrait','竖构图'],['landscape','横构图']],c.portrait?'portrait':'landscape')+
 (l.min===l.max?`<h4>定焦　${c.mm} mm</h4>`:slider('mm','实际焦距',c.mm,l.min,l.max,.5,'mm'))+
 `<div id="aperture">${slider('f','光圈 ƒ/',c.f,minFstop(l,c.mm),maxFstop(l,c.mm),.1)}</div>`+
 check('auto','对焦到模特附近',c.auto)+(c.auto?'':slider('focus','对焦距离',c.focus,.15,80,.01,'m'))+
 info('光圈改变景深，亮度自动补偿。对焦取模特上身附近估计值，可关闭后手动指定。')+
 `<div class="row">${btn('frame:full','scan','全身')}${btn('frame:half','focus','半身')}${btn('frame:face','user-round','特写')}</div>`)
 return params+section('镜头畸变',tabs('warp',[['auto','标定'],['off','关闭'],['manual','手动']],c.mode)+
 `<div id="profile"></div>`+(c.mode==='manual'?axes('abc',c.abc,['a','b','c'],-1,1,.0001):'')+
 btn('importlens','file-up','导入自定义镜头 JSON','读取本地镜头 JSON','wide')+info('仅模拟径向畸变，不模拟机内修正。导入格式见镜头说明。'))+location(c)
}
function roomPanel(r){
 return section('3D 背景',btn('background-file','file-up','导入背景 GLB','模型及嵌入材质','wide accent')+btn('background-library','folder-open','项目背景库','复用模型','wide')+(state.environment?btn('pick:environment','layers','调整当前背景','','wide'):info('可以导入实景、房间、街景模型；不是二维图片。')))+section('背景纸',`<label class="switch">背景颜色<input type="color" data-field="bg" value="${r.bg}"></label>
 <div class="swatches">${['#e4e2db','#9e9b94','#646874','#292b37','#724541','#395155','#847559'].map(c=>`<button data-act="color:${c}" style="background:${c}"></button>`).join('')}</div>`+
 slider('wall','背墙 Z',r.wall,-10,-.75,.05,'m')+check('grid','场地网格 · 0.5 m',r.grid))+
 section('曝光',slider('ev','曝光补偿',r.ev,-4,4,.1,'EV')+slider('ambient','环境光',r.ambient,0,2,.01)+
 info('直接光采用距离平方衰减。环境光填补暗部，不含全局光线反弹。'))+
 section('取景器质量',sel('quality',[[1,'快速 · 单次采样'],[16,'标准 · 16 次'],[48,'细致 · 48 次']],quality)+info('停下后逐步采样柔光和景深。快速模式只预览中心光线。'))
}
function environmentPanel(e){
 const stats=app?.environmentStats()
 return section('背景模型',info('模型：'+escape(e.name))+info(escape(envStatus||'模型保存在项目中'))+(stats?info(stats.meshes+' 网格 · '+stats.triangles.toLocaleString()+' 三角面 · '+stats.textures+' 贴图'):'')+check('visible','在取景中显示',e.visible)+check('inWorld','在布光视图显示',e.inWorld)+check('keepStudio','同时保留默认影棚地面/背景纸',e.keepStudio)+check('castShadow','投射阴影',e.castShadow)+check('receiveShadow','接收阴影',e.receiveShadow)+info('关闭布光视图显示可在封闭房间中方便移动灯光与相机；取景仍保留背景。'))+
 section('模型变换',axes('p',e.p)+slider('yaw','水平旋转',e.yaw,-360,360,1,'°')+slider('pitch','俯仰旋转',e.pitch,-360,360,1,'°')+slider('roll','滚转',e.roll,-360,360,1,'°')+ '<h4>整体缩放</h4>'+num('scale',e.scale,.0001,1000,.0001,'×')+info('缩放 1 表示保留 GLB 原始尺寸（米），可输入 0.01 或 100 做单位转换。')+btn('background-align','move-3d','底面落地 / 水平居中','','wide')+btn('background-reset','rotate-ccw','复位模型变换','','wide'))+
 section('操作',btn('background-file','file-up','更换背景 GLB','','wide')+btn('background-library','folder-open','项目背景库','','wide')+btn('background-remove','trash-2','移除当前背景','','wide'))
}
async function importBackground(file){
 let decoded
 locked=true
 modal('导入三维背景','<p>正在离线解析模型和材质，请稍候…</p><progress></progress>',false)
 try{
  if(!/\.glb$/i.test(file.name))throw Error('请将模型导出为 GLB 文件')
  decoded=await decodeEnvironment(file)
  const asset=await notebook.db.addAsset(activeScene.projectId,file.name,file)
  app.adoptEnvironment(asset.id,decoded);decoded=null;envStatus='背景已载入'
  edit(()=>{state.environment=makeEnvironment(asset);ids=['environment']},true)
  notify('背景已导入：可调整位置、旋转和比例')
 }catch(e){if(decoded)disposeEnvironment(decoded.root);notify(e.message,8000)}
 finally{locked=false;$('modal').close()}
}
async function chooseBackground(){
 const list=await notebook.db.listAssets(activeScene.projectId)
 modal('项目背景库',(list.length?list.map(a=>btn('background-use:'+a.id,'layers',escape(a.name)+' · '+(a.size/1048576).toFixed(1)+' MB','','wide')).join('')+info('复用模型会保留本项目原有模型文件，场景变换独立。'):info('本项目还没有模型。请先导入 GLB。'))+btn('background-file','file-up','导入背景 GLB','','wide accent')+btn('background-example','home','示例：窗光室内','','wide'))

}
function propPanel(o){
 return section('道具尺寸',`<label class="switch">颜色<input type="color" data-field="color" value="${o.color}"></label>`+
 slider('w','宽度',o.w,.03,4,.01,'m')+slider('h','高度',o.h,.06,4,.01,'m')+
 (['block','card'].includes(o.type)?slider('d','纵深',o.d,.01,4,.01,'m'):''))+
 location(o)+section('操作',`<div class="row">${btn('duplicate','copy','复制')}${btn('remove','trash-2','删除')}</div>`)
}
let quality=16
function inspector(){
 const o=current(),area=$('inspector')
 $('head').innerHTML=`${icon(kind(o))}<b>${escape(o.name)}</b><div class="spacer"></div>${ids.length>1?`<small>已选 ${ids.length}</small>`:isLight(o)?`<small>${o.id}</small>`:''}`
 const y=area.scrollTop
 area.innerHTML=o===state.actor?actorPanel(o):o===state.cam?cameraPanel(o):o===state.room?roomPanel(o):o===state.environment?environmentPanel(o):isLight(o)?lightPanel(o):propPanel(o)
 if($('reference'))drawReference($('reference'),ref,{overlay})
 area.scrollTop=y
}
function specs(){
 const c=state.cam,l=lensOf(c),[w,h]=sensor(c.dx,c.portrait),pf=profile(l,c.mm,c.mode,c.abc,c.dx)
 $('specs').innerHTML=`<button data-act="pick:cam" title="镜头与机位">${icon('camera')} <b>${escape(l.name)}</b></button><div class="spacer"></div>
 <span>${c.dx?'DX':'FX'}</span><span>${fmt(c.mm)} mm</span><span>ƒ/${fmt(c.f)}</span><span>${app.focus.toFixed(2)} m</span>
 <button data-act="pick:room" title="曝光与影棚">${state.room.ev>0?'+':''}${state.room.ev.toFixed(1)} EV</button>`
 if($('profile'))$('profile').innerHTML=`<p>${pf.label}</p><small>${pf.abc.map(x=>x.toFixed(5)).join('　')}</small><p>${w} × ${h} mm　垂直视角 ${fov(c.mm,h).toFixed(1)}°</p>`
 $('hint').textContent=ids.length>1?'移动手柄可同步平移选中对象，数值修改作用于主对象':'⇧ 点选多个对象　·　W 移动　 E 旋转　 T 目标点'
 $('summary').textContent=state.lights.filter(l=>l.on).length+' 盏灯开启　 /　'+objects(state).length+' 个对象　 ·　 '+pf.label
}
function labels(coords){
 $('labels').innerHTML=coords.filter(p=>p.z<1&&p.z>-1).map(({id,x,y})=>`<button data-act="pick:${id}" style="left:${100*x}%;top:${100*y}%" class="${ids.includes(id)?'chosen':''}">${id==='cam'?'CAM':id}</button>`).join('')
}
function historyUI(){
 document.querySelector('[data-act="undo"]').disabled=!past.length
 document.querySelector('[data-act="redo"]').disabled=!future.length
}
function clearUEPreview(){
 if(uePreviewURL)URL.revokeObjectURL(uePreviewURL);uePreviewURL=null
 const e=$('uePhoto');if(e){e.hidden=true;e.removeAttribute('src')}
 const status=$('ueStatus');if(status)status.textContent=rendererMode==='three'?(ueAvailable?'Three.js 预览':'Godot 后端未安装 · Three.js 预览'):'Godot 取景待刷新 · 下方为 Three.js 交互画面'
}
async function renderPhoto(samples,longEdge,{preview=false}={}){
 if(rendererMode==='three')return app.still(samples,longEdge)
 if(!ueAvailable||!window.lumaUE)throw Error('Godot 后端尚不可用，未生成替代图片')
 if(ueRendering)throw Error('Godot 已有渲染任务')
 ueRendering=true
 const snapshot=clone(state),mode=rendererMode
 try{
  const spec=ueRenderSpec(snapshot,{mode,longEdge,samples,focus:app.focus})
  const assets=await app.exportUEGeometry(snapshot)
  if(exportCancel)throw Error('渲染已取消')
  if($('ueStatus'))$('ueStatus').textContent='Godot '+mode+' 渲染中…'
  const result=await window.lumaUE.render(spec,assets)
  if(exportCancel)throw Error('渲染已取消')
  const blob=await warpUERender(result.bytes,spec)
  if(JSON.stringify(state)===JSON.stringify(snapshot)){
   clearUEPreview();uePreviewURL=URL.createObjectURL(blob)
   const el=$('uePhoto');el.src=uePreviewURL;el.hidden=false
   $('ueStatus').textContent='Godot '+(mode==='forward'?'Forward+':'Compatibility')+' · '+spec.output.width+'×'+spec.output.height
  }
  return blob
 }finally{ueRendering=false}
}
async function previewUE(){
 if(rendererMode==='three')return notify('请先选择 Godot 渲染模式')
 if(!ueAvailable)return notify('Godot 后端尚未安装')
 locked=true;exportCancel=false
 modal('Godot 取景预览','<p>正在渲染真实三维场景…</p><progress></progress>'+btn('cancel',null,'取消'),false)
 try{await renderPhoto(8,640,{preview:true});notify('Godot 取景已刷新')}
 catch(e){notify(e.message,8000)}
 finally{locked=false;$('modal').close()}
}
function refresh(reset=false){
 clearUEPreview()
 ids=ids.filter(id=>find(state,id));if(!ids.length)ids=['actor']
 $('title').value=state.title
 $('layouts').innerHTML=tabs('layout',[['world','场景'],['split','双视图'],['photo','取景']],layout)
 $('views').className=layout
 all('#modes button').forEach(b=>b.classList.toggle('active',b.dataset.act==='mode:'+mode))
 document.querySelector('[data-act="grid"]').classList.toggle('active',state.room.grid)
 outliner();inspector();if(reset)$('inspector').scrollTop=0
 app.sync(state,ids);specs();drawIcons();historyUI()
}
function begin(){if(!before)before=clone(state)}
function commit(){
 if(before&&JSON.stringify(before)!==JSON.stringify(state)){past.push(before);if(past.length>80)past.shift();future=[];queueSave()}
 before=null;historyUI()
}
function edit(fn,reset=false){begin();fn();commit();refresh(reset)}
function history(back){
 const list=back?past:future
 if(!list.length)return
 ;(back?future:past).push(state);state=list.pop();before=null;refresh();queueSave()
}
function pick(id,multi=false){
 if(!find(state,id))return
 ids=multi&&id!=='room'&&!ids.includes('room')?(ids.includes(id)&&ids.length>1?ids.filter(i=>i!==id):[id,...ids.filter(i=>i!==id)]):[id]
 if(mode==='rotate'&&current().yaw===undefined||mode==='aim'&&!current().t){mode='translate';app.mode(mode)}
 refresh(true)
}
function save(blob,name){
 if(!blob)throw Error('文件生成失败')
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name.replace(/[\\/:*?"<>|]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function modal(title,html,close=true){
 $('modal').innerHTML=`<h2>${title}<div class="spacer"></div>${close?btn('close','x','','关闭'):''}</h2>${html}`
 drawIcons();if(!$('modal').open)$('modal').showModal()
}
function progress(i,n,exporting=false){
 if(exporting&&agentActive){$('aiStatus').textContent='取景器采样 '+i+' / '+n;return}
 if(exporting){$('renderStatus').textContent='采样 '+i+' / '+n;$('bar').value=i/n;return}
 $('sample').textContent=i===n?n+' SPP':i+' / '+n
 if(!firstFrame&&activeScene){
  firstFrame=true;for(const a of ['ai','export'])document.querySelector('[data-act='+a+']').disabled=false
  if(pendingAIFile){const f=pendingAIFile;pendingAIFile=null;setTimeout(()=>{if(activeScene&&!$('app').hidden)openAI(f)},0)}
 }
}
async function capture(download=false){
 const [quality,longEdge]=$('output').value.split('-').map(Number)
 exportCancel=false;locked=true
 modal('正在生成照片','<p id="renderStatus">准备渲染</p><progress id="bar" max="1"></progress>'+btn('cancel',null,'取消'),false)
 try{const snapshot=clone(state),s=activeScene;const blob=await renderPhoto(quality,longEdge);if(!blob)throw Error('取景未完成');await notebook.addRender(s,blob,snapshot);if(download)save(blob,state.title+'.png');notify(download?'照片已保存到项目并生成 PNG 下载':'取景照片已保存到项目')}
 catch(e){notify(e.message)}
 finally{locked=false;$('modal').close()}
}
function frame(what){
 const c=state.cam,a=state.actor,[w,h]=sensor(c.dx,c.portrait)
 const k={full:[.5,1.19],half:[.74,.63],face:[.874,.32]}[what]
 const distance=Math.min(98,c.mm*k[1]*a.height/100/h+.076)
 const dir=c.p.map((x,i)=>x-c.t[i]),len=Math.hypot(...dir)
 c.t=a.p.map((n,i)=>n+(i===1?a.height*.01*k[0]:0))
 c.p=c.t.map((n,i)=>+clamp(n+distance*(len?dir[i]/len:i===2?1:0),-99,99).toFixed(4))
 c.auto=true
}
function fitPhoto(s=state){
 const c=s.cam,a=s.actor
 model.apply(a);model.root.position.fromArray(a.p);model.root.rotation.y=0;model.root.updateMatrixWorld(true)
 const bounds=new Box3().setFromObject(model.root,true)
 const center=bounds.getCenter(new Vector3()),size=bounds.getSize(new Vector3())
 c.portrait=size.y>=size.x
 const [sw,sh]=sensor(c.dx,c.portrait)
 const d=Math.max(size.x/sw,size.y/sh)*1.14*c.mm+size.z*.5
 c.roll=0;c.t=center.toArray();c.p=[center.x,center.y,Math.min(99,center.z+d)];c.auto=true
}
function chooseLens(id){
 const c=state.cam;c.lens=id;const l=lensOf(c)
 c.mode='auto';c.mm=clamp(c.mm,l.min,l.max);c.dx=l.dx;constrain(c)
}
function modify(el){
 clearUEPreview()
 const [k,index]=el.dataset.field.split('.'),o=current()
 let value=el.type==='checkbox'?el.checked:el.value
 if(el.type==='range'||el.type==='number'){
  if(!isFinite(el.valueAsNumber))return
  value=clamp(el.valueAsNumber,+el.min,+el.max)
 }
 if(el.dataset.field==='quality'){quality=+value;app.quality(quality);return}
 if(k==='joint'&&!index){joint=value;inspector();drawIcons();return}
 begin()
 if(k==='lens')chooseLens(value)
 else if(k==='shape'){
   o.shape=value;[o.w,o.h]=shapes[value].slice(1,3)
 }else if(k==='joint'){
   o.pose[joint]??=[0,0,0];o.pose[joint][index]=value;o.poseName='手动修改'
 }else if(index)o[k][index]=value
 else o[k]=value
 if(k==='w'&&isLight(o)&&equalSize(o.shape))o.h=o.w
 if(o===state.cam)constrain(o)
 all('[data-field="'+el.dataset.field+'"]').forEach(x=>{
  if(x!==el)x.value=value
  if(x.type==='range')x.style.setProperty('--pct',100*(value-x.min)/(x.max-x.min)+'%')
 })
 if(k==='mm')$('aperture').innerHTML=slider('f','光圈 ƒ/',o.f,minFstop(lensOf(o),o.mm),maxFstop(lensOf(o),o.mm),.1)
 app.sync(state,ids);specs();drawIcons()
}
function handle(act,multi){
 const [action,k]=act.split(':'),c=state.cam,o=current()
 if(!activeScene||studioStarting||(locked&&action!=='cancel'))return
 switch(action){
 case 'notebook':return returnNotebook()
 case 'ue-preview':return previewUE()
 case 'background-file':$('modal').close();return $('backgroundFile').click()
 case 'background-library':return chooseBackground().catch(e=>notify(e.message))
 case 'background-example':$('modal').close();return (async()=>{const r=await fetch(new URL('examples/WindowStudio.glb',location.href));if(!r.ok)throw Error('示例背景读取失败');await importBackground(new File([await r.blob()],'窗光室内.glb',{type:'model/gltf-binary'}))})().catch(e=>notify(e.message))
 case 'background-use':return (async()=>{const a=await notebook.db.getAsset(activeScene.projectId,k);$('modal').close();edit(()=>{state.environment=makeEnvironment(a);ids=['environment']},true)})().catch(e=>notify(e.message))
 case 'background-remove':return edit(()=>{state.environment=null;ids=['room']},true)
 case 'background-reset':return edit(()=>{Object.assign(state.environment,{p:[0,0,0],yaw:0,pitch:0,roll:0,scale:1})},true)
 case 'background-align':{
  const b=app.environmentBounds();if(!b)return notify('请先等待背景载入')
  const c=b.getCenter(new Vector3());return edit(()=>{const e=state.environment;e.p=e.p.map((v,i)=>+clamp(v-(i===0?c.x:i===1?b.min.y:c.z),-99,99).toFixed(4))},true)
 }
 case 'pick':return pick(k,multi)
 case 'person':personTab=k;return refresh(true)
 case 'on':return edit(()=>{const l=find(state,k);l.on=!l.on})
 case 'preset':return edit(()=>{setPreset(state,+k);ids=['L1']},true)
 case 'pose':return edit(()=>{const p=POSES.find(x=>x.id===k);state.actor.pose=clone(p.pose);state.actor.poseName=p.label})
 case 'zero':return edit(()=>{o.pose[joint]=[0,0,0];o.poseName='手动修改'})
 case 'posefile':return $('picture').click()
 case 'overlay':overlay=!overlay;return refresh()
 case 'clearRef':ref=null;return refresh()
 case 'grid':return edit(()=>state.room.grid=!state.room.grid)
 case 'home':return app.home()
 case 'top':return app.home(true)
 case 'thirds':return $('thirds').classList.toggle('show')
 case 'layout':layout=k;return refresh()
 case 'mode':
  if(k==='rotate'&&o.yaw===undefined){notify('旋转手柄用于模特和道具。灯或相机可移动目标点或调节滚转。');return}
  if(k==='aim'&&!o.t){notify('请先选择相机或灯光');return}
  mode=k;app.mode(k);return refresh()
 case 'undo':return history(true)
 case 'redo':return history(false)
 case 'reset':ref=null;mode='translate';app.mode(mode);layout='split';app.home();return edit(()=>{state=initial();ids=['L1']},true)
 case 'open':return $('sceneFile').click()
 case 'save':return queueSave().then(ok=>{if(ok)notify('场景已保存至项目')})
 case 'export-json':return (async()=>{if(!state.environment)return save(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),state.title+'.luma.json');if(before)commit();if(await queueSave())save(await notebook.db.exportScene(activeScene.id),state.title+'.lumanb')})().catch(e=>notify(e.message))
 case 'export':return modal('保存取景器照片',`<p>PNG · ${c.portrait?'竖构图':'横构图'} · 不包含辅助线和标签</p><select id="output"><option value="8-1200">快速 · 长边 1200 px / 8 次</option><option value="32-1920" selected>标准 · 长边 1920 px / 32 次</option><option value="96-3000">精细 · 长边 3000 px / 96 次</option></select>${info('采样次数越高，阴影和焦外过渡越平滑。精细模式需要较长时间。')}<div class="row">${btn('render:project','camera','保存到项目','','primary')}${btn('render:download','download','保存并下载 PNG')}</div>`)
 case 'render':return capture(k==='download')
 case 'cancel':exportCancel=true;window.lumaUE?.cancel().catch(()=>{});return
 case 'orientation':return edit(()=>c.portrait=k==='portrait')
 case 'dx':if(k==='fx'&&lensOf(c).dx)return notify('DX 镜头采用 DX 成像区域');return edit(()=>c.dx=k==='dx')
 case 'warp':return edit(()=>c.mode=k)
 case 'frame':return edit(()=>frame(k))
 case 'color':return edit(()=>state.room.bg=k)
 case 'importlens':return $('lensFile').click()
 case 'close':return $('modal').close()
 case 'add':
   return modal('添加到场景',`<div class="addgrid">${[['light','lightbulb','摄影灯'],['block','box','方台'],['round','box','圆台'],['stool','box','拍摄凳'],['card','layers','遮光旗']].map(([id,i,l])=>btn('new:'+id,i,l)).join('')}</div>`+info('最多 5 盏灯和 12 件道具。道具可投射和接收阴影。'))
 case 'duplicate':
 case 'new':{
  $('modal').close()
  const duplicate=action==='duplicate',lamp=duplicate?isLight(o):k==='light'
  if(lamp?state.lights.length>=5:state.props.length>=12)return notify('已达对象数量上限')
  return edit(()=>{
   const id=idFor(state,lamp?'L':'P')
   if(duplicate){
    const x=clone(o);x.id=id;x.p[0]=clamp(x.p[0]+.35,-99,99);x.name=x.name.slice(0,9)+' 副本'
    ;(lamp?state.lights:state.props).push(x);ids=[id]
   }else if(lamp){state.lights.push(light(id,'摄影灯',[1.5,2.25,.55],'oct',60));ids=[id]}
   else ids=[addProp(state,k)]
  },true)
 }
 case 'remove':return edit(()=>{state.lights=state.lights.filter(x=>!ids.includes(x.id));state.props=state.props.filter(x=>!ids.includes(x.id));ids=['actor']},true)
 case 'ai':return openAI()
 case 'help':return modal('工作台操作',`<p>选择左侧布光预设，点击灯具调整亮度、色温和附件。选择「影棚」更换背景与曝光。</p><p>场景内左键环绕，右键平移，滚轮缩放。⇧ 点选可多选。W 移动，E 旋转模特或道具，T 移动灯或相机的朝向目标。坐标按米计，Y 向上。</p><p>在「模特」导入照片后核对关节。选择「拍摄相机」调镜头和构图，超长焦请先点全身或半身自动调整机位。畸变只在取景器显示。</p><p>${undoKey} 撤销，${redoKey} 重做。${saveKey} 保存当前场景，编辑会自动保存到项目。使用顶部 JSON 图标可以另存场景；包含背景时导出含模型的 .lumanb 场景包。背景 GLB 可从顶部「背景」导入。取景照片也可保存在 Notebook 中。</p>${btn('close',null,'知道了','','primary wide')}`)
 }
}

function openAI(referenceFile=null){
 if(!firstFrame){if(referenceFile)pendingAIFile=referenceFile;return notify('请等待取景器首帧渲染完成')}
 const d=$('aiModal')
 if(agentActive||d.open)return
 d.innerHTML=`<h2><span class="aiDot">✦</span> AI 摄影助手 <small>工具调用 · 渲染反馈</small><div class="spacer"></div><button id="aiClose" title="关闭">×</button></h2>
 <div class="aiBody">
 <div class="aiControls">
 <label>拍摄要求<textarea id="aiPrompt" rows="4" maxlength="4000" placeholder="例如：85mm 半身人像，人物微侧回眸，右侧柔和暖光，背景压暗，轮廓光偏冷。"></textarea></label>
 <div class="aiExamples"><button id="aiExample1">伦勃朗光 · 85mm</button><button id="aiExample2">暖冷对比 · 半身</button></div>
 <label>参考图 <small>可选 · 本机估姿 · 导入原图保存于项目</small><input id="aiFile" type="file" accept="image/jpeg,image/png,image/webp"></label><button id="aiChoose" type="button">从项目图片中选择</button>
 <div class="aiRefRow"><img id="aiRef" alt="参考图" hidden><span id="aiRefName">未选择图片</span><button id="aiClear" disabled>移除</button></div>
 <details open><summary>API 设置（OpenAI 兼容 Chat Completions）</summary>
 <label>Base URL<input id="aiBase" autocomplete="off" spellcheck="false"></label>
 <label>模型 ID<input id="aiModel" autocomplete="off" spellcheck="false"></label>
 <label>API Key <small>仅本次 APP 进程内存</small><input id="aiKey" type="password" autocomplete="off" spellcheck="false" placeholder="粘贴新 API Key"></label>
 <div class="aiSettings"><label>Token 参数<select id="aiTokenField"><option value="max_completion_tokens">max_completion_tokens</option><option value="max_tokens">max_tokens</option></select></label><label>单轮输出上限<select id="aiTokens"><option>1500</option><option selected>3000</option><option>5000</option></select></label><label>最多轮数<select id="aiRounds"><option>2</option><option selected>4</option><option>6</option></select></label></div></details>
 <p class="aiPrivacy">点击执行后，将请求、场景参数、参考图（若选择）及实际取景预览发送到所填 API。密钥不写入磁盘或场景；普通手动模式仍完全离线。调用 API 可能产生费用。</p>
 <div class="row"><button id="aiRun" class="primary">执行 AI 调整</button><button id="aiStop" disabled>停止并回滚</button></div><p id="aiStatus" role="status">就绪</p>
 </div><div class="aiReview">
 <div class="aiPreview"><figure><figcaption>调整前</figcaption><img id="aiBefore" alt="实际初始渲染" hidden><span id="aiBeforeEmpty">等待渲染</span></figure><figure><figcaption>最新取景</figcaption><img id="aiAfter" alt="实际调整渲染" hidden><span id="aiAfterEmpty">等待执行</span></figure></div>
 <h3>执行记录 <small>可查看每次真实工具调用</small></h3><div id="aiLog" role="log" aria-live="polite"></div>
 <div id="aiOutcome" hidden></div>
 </div></div>`
 for(const [id,key]of [['aiBase','base'],['aiModel','model'],['aiKey','key'],['aiTokenField','tokenField'],['aiTokens','maxTokens']])$(id).value=aiConfig[key]
 agentFile=null;agentImage=null
 $('aiClose').onclick=()=>{if(!agentActive)d.close()}
 $('aiExample1').onclick=()=>$('aiPrompt').value='85mm 竖构图半身，模特微侧，伦勃朗光，偏暖主光，弱补光，冷色轮廓光，深灰背景。'
 $('aiExample2').onclick=()=>$('aiPrompt').value='50mm 横构图半身，模特侧身回眸，左前方大柔光箱暖光，右后冷色轮廓光，背景蓝灰。'
 $('aiClear').onclick=()=>{agentFile=null;agentImage=null;$('aiFile').value='';$('aiRef').hidden=true;$('aiRef').removeAttribute('src');$('aiRefName').textContent='未选择图片';$('aiClear').disabled=true}
 async function setAIFile(file,storeRef=false){
  if(!file)return
  agentFile=null;agentImage=null;$('aiRef').hidden=true;$('aiRef').removeAttribute('src');$('aiClear').disabled=true;$('aiRun').disabled=true
  try{
   if(file.size>24*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('请选择不超过 24MB 的 JPG、PNG 或 WebP')
   const url=await imageData(file,1024)
   if(d.open&&$('aiRef')){
    agentFile=file;agentImage=url;$('aiRef').src=url;$('aiRef').hidden=false;$('aiRefName').textContent=file.name;$('aiClear').disabled=false
    if(storeRef&&activeScene)try{await notebook.addReference(activeScene,file)}catch(e){$('aiRefName').textContent=file.name+'（项目保存失败：'+e.message+'）'}
   }
  }catch(e){if($('aiRefName'))$('aiRefName').textContent=e.message}
  finally{if(d.open&&$('aiRun'))$('aiRun').disabled=!window.lumaAI}
 }
 $('aiFile').onchange=()=>setAIFile($('aiFile').files[0],true)
 $('aiChoose').onclick=async()=>{try{const f=await notebook.chooseImage(activeScene.projectId);if(f)await setAIFile(f)}catch(e){$('aiStatus').textContent=e.message}}

 $('aiRun').onclick=executeAI
 $('aiStop').onclick=stopAI
 if(!window.lumaAI){$('aiRun').disabled=true;$('aiStatus').textContent='AI 联网工具需在 LumaStage 桌面 APP 中使用；浏览器预览保持离线。'}
 d.showModal()
 if(referenceFile)setAIFile(referenceFile)
}
function stopAI(){
 if(!agentActive)return
 agentAbort?.abort();exportCancel=true;window.lumaUE?.cancel().catch(()=>{});window.lumaAI?.cancel().catch(()=>{})
 $('aiStatus').textContent='正在停止，将恢复执行前场景…';$('aiStop').disabled=true
}
function aiLog(kind,text){
 const row=document.createElement('div');row.className='aiLine '+kind
 const mark=document.createElement('small');mark.textContent={request:'模型',tool:'工具',render:'渲染',answer:'总结',error:'错误',info:'信息'}[kind]||kind
 const body=document.createElement('span');body.textContent=text;row.append(mark,body);$('aiLog').append(row);$('aiLog').scrollTop=$('aiLog').scrollHeight
}
function aiPreview(url,label){
 const id=label==='初始场景'?'aiBefore':'aiAfter'
 $(id).src=url;$(id).hidden=false;$(id+'Empty').hidden=true
 if(id==='aiBefore'){$('aiAfter').src=url;$('aiAfter').hidden=false;$('aiAfterEmpty').hidden=true}
}
async function executeAI(){
 if(agentActive||!window.lumaAI)return
 const prompt=$('aiPrompt').value.trim()
 if(!prompt&&!agentFile){$('aiStatus').textContent='请填写拍摄需求或选择图片';return}
 const config={base:$('aiBase').value.trim(),model:$('aiModel').value.trim(),key:$('aiKey').value.trim(),tokenField:$('aiTokenField').value,maxTokens:Number($('aiTokens').value)}
 try{const u=new URL(config.base);if(u.username||u.password||u.search||u.hash||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw Error();if(!config.model)throw Error()}catch{$('aiStatus').textContent='请输入有效 API Base URL 和模型 ID；远程地址必须使用 HTTPS。';return}
 Object.assign(aiConfig,config)
 const start=clone(state),startRef=ref,startIds=[...ids],startMode=mode,roundLimit=Number($('aiRounds').value)
 agentAbort=new AbortController();agentActive=true;exportCancel=false;locked=true
 $('aiLog').replaceChildren();$('aiOutcome').hidden=true
 for(const id of ['aiBefore','aiAfter']){$(id).hidden=true;$(id).removeAttribute('src');$(id+'Empty').hidden=false}
 const controls=all('#aiModal input,#aiModal textarea,#aiModal select,#aiModal button').filter(el=>el.id!=='aiStop')
 const prior=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);$('aiStop').disabled=false
 $('aiStatus').textContent='执行中…'
 try{
  const out=await runAgent({prompt,reference:agentImage,initialState:start,config,transport:(cfg,body)=>window.lumaAI.complete(cfg,body),
   signal:agentAbort.signal,maxRounds:roundLimit,
   render:async()=>imageData(await renderPhoto(app.software?2:8,app.software?512:720),720),
   onState:incoming=>{state=clone(incoming);refresh()},
   onLog:aiLog,onPreview:aiPreview,
   estimate:agentFile?async incoming=>{
    const result=await estimatePose(agentFile,model.rest,t=>{$('aiStatus').textContent=t;aiLog('info',t)})
    if(agentAbort.signal.aborted)throw Error('已停止')
    const candidate=clone(incoming);candidate.actor.pose=clone(result.pose);candidate.actor.poseName='AI 参考图估姿';candidate.actor.yaw=0
    fitPhoto(candidate);const next=parseState(JSON.stringify(candidate))
    ref=result;overlay=true;personTab='pose';ids=['actor']
    return {state:next,result:{ok:true,visibility:result.confidence,hands:result.hands,uncertain:result.uncertain,note:result.note,actor:next.actor,cam:next.cam}}
   }:null
  })
  if(agentAbort.signal.aborted)throw Error('已停止')
  state=clone(out.state);before=null
  if(JSON.stringify(start)!==JSON.stringify(state)){past.push(start);if(past.length>80)past.shift();future=[];queueSave()}
  refresh()
  $('aiStatus').textContent=out.complete?(out.changed?'调整完成，可关闭后手动微调':'模型结束，场景未修改'):'达到轮数上限，可继续微调'
  $('aiOutcome').hidden=false;$('aiOutcome').textContent=out.rounds+' 轮 • '+out.toolCount+' 次工具调用 • '+out.previewCount+' 张实际预览 • '+out.failures+' 次工具拒绝'+(out.usage.reported?' • API 上报 tokens '+out.usage.total:' • 服务未返回 token 用量')+(out.changed?' • 可用 '+undoKey+' 一次撤销':'')
 }catch(e){
  state=start;ref=startRef;ids=startIds;mode=startMode;app.mode(mode);before=null;refresh()
  const why=agentAbort.signal.aborted?'已停止':String(e.message).slice(0,600)
  $('aiStatus').textContent=why+'；已恢复初始场景。'
  $('aiAfter').src=$('aiBefore').src;$('aiAfter').hidden=$('aiBefore').hidden;$('aiAfterEmpty').hidden=!$('aiAfter').hidden
  aiLog('error',why+'（本轮操作已回滚）')
 }finally{
  agentActive=false;agentAbort=null;exportCancel=false;locked=false
  controls.forEach((el,i)=>el.disabled=prior[i]);if($('aiStop'))$('aiStop').disabled=true
 }
}

function listen(){
 document.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-act]')
  if(btn)handle(btn.dataset.act,e.shiftKey)
 })
 document.addEventListener('input',e=>{
  if(e.target.matches('[data-field]')&&e.target.tagName==='INPUT'&&e.target.type!=='checkbox')modify(e.target)
 })
 document.addEventListener('change',e=>{
  const el=e.target
  if(el.matches('[data-field]')){
   if(el.tagName==='SELECT'||el.type==='checkbox')modify(el)
   commit();refresh()
  }
  if(el.id==='rendererMode'){rendererMode=el.value;clearUEPreview();return}
  if(el.id==='title')edit(()=>state.title=el.value.trim()||'新场景')
 })
 document.addEventListener('keydown',e=>{
  if(!activeScene||$('app').hidden||$('nb-dialog')?.open)return
  if(locked){if(e.key==='Escape'){if(agentActive)stopAI();else exportCancel=true}return}
  if($('modal').open||$('aiModal').open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return
  const key=e.key.toLowerCase()
  const action=(e.metaKey||e.ctrlKey)?{s:'save',o:'open',z:e.shiftKey?'redo':'undo',y:'redo'}[key]:{w:'mode:translate',e:'mode:rotate',t:'mode:aim'}[key]
  if(action){e.preventDefault();handle(action)}
 })
 $('modal').addEventListener('cancel',e=>{if(locked)e.preventDefault()})
 $('aiModal').addEventListener('cancel',e=>{if(agentActive){e.preventDefault();stopAI()}})
 $('aiModal').addEventListener('close',()=>{agentFile=null;agentImage=null;$('aiModal').replaceChildren()})
 $('backgroundFile').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f&&!locked)importBackground(f)})
 for(const id of ['picture','sceneFile','lensFile'])$(id).addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return
  try{
   if(id==='picture'){
    locked=true
    modal('本机姿态估计','<p id="status"></p><progress></progress>',false)
    const result=await estimatePose(file,model.rest,t=>$('status').textContent=t)
    ref=result;overlay=true;personTab='pose';ids=['actor']
    edit(()=>{state.actor.pose=clone(result.pose);state.actor.poseName='照片估姿';state.actor.yaw=0;fitPhoto()},true)
    try{await notebook.addReference(activeScene,file);notify('已应用照片姿态，原图已保存至项目。请核对遮挡和手指。',4800)}catch(e){notify('估姿已应用，但图片保存失败：'+e.message,6200)}
   }else{
    if(file.size>1048576)throw Error('JSON 文件过大')
    if(id==='sceneFile'){
     locked=true
     const incoming=await readSceneFile(file)
     if(before)commit()
     if(!await queueSave())throw Error('当前场景未成功保存，导入已取消')
     const [created]=await notebook.db.importScenes(activeScene.projectId,[{state:incoming}])
     await openNotebookScene(created);notify('已导入为独立新场景，原场景保持不变')
    }else{const l=parseLens(await file.text());edit(()=>{state.cam.custom=l;chooseLens('custom');ids=['cam']})}
   }
  }catch(e){console.error(e);notify(e.message,6200)}
  finally{locked=false;$('modal').close()}
 })
}
async function openNotebookScene(scene,referenceFile=null,decodedEnvironment=null){
 if(studioStarting)return
 studioStarting=true;activeScene=scene;state=parseState(JSON.stringify(scene.state));ids=[state.environment?'environment':state.lights[0]?.id||'actor'];envStatus=state.environment?'正在读取背景模型…':''
 past=[];future=[];before=null;ref=null;mode='translate';layout='split';personTab='pose';joint='head';overlay=true;firstFrame=false;pendingAIFile=referenceFile;saveFailed=false
 notebook.hide();$('app').hidden=false
 try{
  if(!app){
   $('loading').textContent='正在载入本地 3D 摄影棚…';$('loading').hidden=false
   menu();model=await createModel()
   app=studio(model,{begin,end(){commit();refresh()},move(){clearUEPreview();inspector();specs();drawIcons()},pick,labels,progress,cancelled:()=>exportCancel,loadEnvironment:id=>notebook.db.getAsset(activeScene.projectId,id),environmentStatus:t=>{envStatus=t;const el=$('env-status');if(el)el.textContent=t;if(t.startsWith('背景载入失败'))notify(t,9000)}})
   if(app.software)quality=1;listen()
   ueAvailable=!!(await window.lumaUE?.status().catch(()=>null))?.available
   rendererMode=ueAvailable?'forward':'three'
   $('rendererMode').value=rendererMode
   for(const opt of $('rendererMode').options)if(opt.value!=='three')opt.disabled=!ueAvailable
   document.querySelector('[data-act="ue-preview"]').disabled=!ueAvailable
  }
  for(const a of ['ai','export'])document.querySelector('[data-act='+a+']').disabled=true
  if(decodedEnvironment&&state.environment){app.adoptEnvironment(state.environment.assetId,decodedEnvironment);decodedEnvironment=null}
  app.resume?.();refresh(true);app.mode(mode);app.home()
  try{await app.ensureEnvironment()}catch(e){notify('背景读取失败：'+e.message+'；可更换或移除背景',9000)}
  if(state.environment)inspector();drawIcons()
  saveStatus('已保存');$('loading').hidden=true
 }catch(e){
  if(decodedEnvironment)disposeEnvironment(decodedEnvironment)
  const pid=scene.projectId;activeScene=null;pendingAIFile=null;app?.pause?.();$('app').hidden=true;$('loading').hidden=true;await notebook.show(pid);throw e
 }finally{studioStarting=false}
}
async function start(){
 notebook=await createNotebook({root:$('notebook'),openScene:openNotebookScene,saveFile:save})
 $('app').hidden=true;$('loading').hidden=true
 await notebook.show()
 window.lumaNotebook?.onFlush(async()=>{if(activeScene&&!locked&&!agentActive&&(before||saveFailed)){if(before)commit();return queueSave()}return saveQueue})
}
start().catch(e=>{console.error(e);$('loading').hidden=false;$('loading').textContent='Notebook 启动失败，请确认本地存储可用。 '+e.message})
