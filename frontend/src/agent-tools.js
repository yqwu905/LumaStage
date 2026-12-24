import {initial, shapes, equalSize, presets, light, setPreset, idFor, lensOf, constrain, parseState, clamp} from './state.js'
import {lenses,sensor} from './optics.js'
import {POSES,JOINTS,DEFAULT_BODY} from './model.js'

const fail=m=>{throw new Error(m)}
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const obj=(v,keys)=>{if(!plain(v))fail('需要 JSON 对象');for(const k of Object.keys(v))if(!keys.includes(k))fail('未知字段 '+k);return v}
const n=(v,min,max)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail('数值范围 '+min+'…'+max);return v}
const v3=(v,min=-20,max=20)=>{if(!Array.isArray(v)||v.length!==3)fail('需要 3 个数值');return v.map(x=>n(x,min,max))}
const e=(v,values)=>{if(!values.includes(v))fail('不支持的值 '+String(v).slice(0,80));return v}
const b=v=>typeof v==='boolean'?v:fail('需要布尔值')
const str=v=>typeof v==='string'&&v.length>0&&v.length<=48?v:fail('名称必须为 1–48 字符')
const copy=structuredClone
const num=(minimum,maximum,description)=>({type:'number',minimum,maximum,description})
const vec=(description,minimum=-20,maximum=20)=>({type:'array',items:{type:'number',minimum,maximum},minItems:3,maxItems:3,description})
const en=(values,description)=>({type:'string',enum:values,description})
const flag=description=>({type:'boolean',description})
const text=description=>({type:'string',description})
const schema=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const tool=(name,description,properties,required=[])=>({type:'function',function:{name,description,parameters:schema(properties,required)}})
const jointIds=JOINTS.map(x=>x.id),poseIds=POSES.map(x=>x.id)
const pFields={p:vec('世界坐标 [X,Y,Z] 米；Y 向上、+Z 正面'),t:vec('世界坐标朝向点，米'),roll:num(-180,180,'滚转度')}
const lightFields={id:text('现有灯 ID (L1…)，新增用 new'),name:text('名称'),...pFields,shape:en(Object.keys(shapes),'控光附件'),power:num(0,400,'相对强度，%'),temp:num(1800,11000,'色温 K'),w:num(3,250,'宽/直径 cm'),h:num(3,250,'高 cm'),grid:flag('蜂巢'),on:flag('开灯')}
const actorFields={p:vec('模特位置，米'),yaw:num(-180,180,'整体绕 Y 旋转度；0 面向 +Z'),height:num(145,195,'身高 cm'),bust:num(68,116,'胸围 cm'),waist:num(50,92,'腰围 cm'),hips:num(74,124,'臀围 cm'),pose:en(poseIds,'姿势模板，先应用模板，再逐关节修改'),joints:{type:'array',maxItems:51,items:schema({id:en(jointIds,'关节 ID'),xyz:vec('相对绑定姿势 XYZ 欧拉角度，绝对设置，不是增量',-180,180)},['id','xyz'])}}
const cameraFields={lens:text('准确镜头 ID，先查询 list_lenses；custom 仅在已导入时可用'),mm:num(8,2000,'实际 mm，必须在选中镜头范围内'),f:num(.9,64,'光圈 f-number，限制在镜头支持范围'),...pFields,dx:flag('DX 裁切'),portrait:flag('竖构图'),auto:flag('自动对焦'),focus:num(.15,80,'手动对焦距离 m'),mode:en(['auto','off'],'标定畸变或理想投影'),frame:en(['full','half','face'],'快速构图：全身/半身/特写，自动估算距离'),orbit:schema({azimuth:num(-180,180,'相对朝向点水平角：0=+Z，正角=+X'),elevation:num(-65,65,'仰视/俯视：正数相机高于目标'),distance:num(.15,20,'相机到目标的距离；省略保留/使用 frame 算出距离')},['azimuth','elevation'])}
export const TOOLS=[
 tool('get_scene','查看当前完整场景参数、镜头范围及关节约定',{}),
 tool('list_lenses','检索原厂 Nikon Z 镜头 ID、焦段和支持的最大/最小光圈',{query:text('名称或 ID 的子串，空字符串列出全部')}),
 tool('set_actor','调整模特位置、朝向、体型、姿态模板及逐关节角度。左右为模特自身左右。',actorFields),
 tool('set_camera','调整镜头焦段、机位、目标、滚转、构图及对焦；p 与 orbit 不可同时设置；frame 自动构图可先用，随后用 orbit 微调。',cameraFields),
 tool('set_lighting','调整光源，可同时配置多盏；upsert 编辑，replace 替换全部，remove 删除指定灯，preset 从预设开始。',{operation:en(['upsert','replace','remove','preset'],'操作'),lights:{type:'array',maxItems:5,items:schema(lightFields)},remove_ids:{type:'array',items:text('现有灯 ID'),maxItems:5},preset:num(0,presets.length-1,'布光预设编号')},['operation']),
 tool('set_studio','修改影棚背景、曝光和环境光',{bg:text('#RRGGBB'),ev:num(-4,4,'曝光补偿 EV'),ambient:num(0,2,'环境光强度'),wall:num(-10,-.75,'背景墙 Z，米')}),
 tool('estimate_reference_pose','对用户已选择的参考图运行本地 MediaPipe 姿势/手部估计并应用到真实模特；单视图深度不唯一。之后可微调。',{}),
 tool('render_preview','请求新的实际取景器渲染；工具结果后的下一条用户消息会携带预览图。每批修改自动渲染，无需重复调用。',{})
]
export const descriptions=Object.fromEntries(TOOLS.map(x=>[x.function.name,x.function.description]))
export function sceneSummary(s){
 const l=lensOf(s.cam)
 return {scene:s,lens:{id:l.id,name:l.name,min:l.min,max:l.max,calibrated:!!l.cal},presets:presets.map((p,i)=>({id:i,name:p[0]})),pose_templates:POSES.map(p=>({id:p.id,label:p.label})),joint_ids:JOINTS,attachments:Object.fromEntries(Object.entries(shapes).map(([k,v])=>[k,v[0]])),units:'m, degrees, cm for body/softboxes, K; world +Y up, +Z avatar front (yaw 0), X right in world; viewed from +Z +X appears image right.'}
}
function xyz(o,args){for(const k of ['p','t'])if(k in args)o[k]=v3(args[k]);if('roll'in args)o.roll=n(args.roll,-180,180)}
function aimCheck(o){if(Math.hypot(...o.p.map((x,i)=>x-o.t[i]))<.05)fail('位置和朝向点不能重合')}
function camera(s,a){
 obj(a,Object.keys(cameraFields));const c=s.cam
 if('p'in a&&('orbit'in a||'frame'in a))fail('p 不可同时设 orbit/frame，请分步设置')
 if('lens'in a){e(a.lens,[...lenses.map(l=>l.id),...(c.custom?['custom']:[])]);c.lens=a.lens;c.dx=lensOf(c).dx;c.mode='auto'}
 const l=lensOf(c)
 if('mm'in a)c.mm=n(a.mm,l.min,l.max)
 if('f'in a)c.f=n(a.f,.9,64)
 for(const k of ['dx','portrait'])if(k in a)c[k]=b(a[k])
 if('mode'in a)c.mode=e(a.mode,['auto','off'])
 constrain(c)
 if('frame'in a){
  const [y,coverage]={full:[.5,1.19],half:[.74,.63],face:[.874,.32]}[e(a.frame,['full','half','face'])]
  const old=c.p.map((x,i)=>x-c.t[i]),len=Math.hypot(...old)||1
  const d=clamp(c.mm*coverage*s.actor.height/100/sensor(c.dx,c.portrait)[1]+.076,.15,20)
  c.t=s.actor.p.map((x,i)=>x+(i===1?s.actor.height*.01*y:0))
  c.p=c.t.map((x,i)=>x+d*old[i]/len);c.auto=true
 }
 xyz(c,a)
 if('orbit'in a){const o=obj(a.orbit,['azimuth','elevation','distance']),az=n(o.azimuth,-180,180)*Math.PI/180,el=n(o.elevation,-65,65)*Math.PI/180
  const d='distance'in o?n(o.distance,.15,20):Math.hypot(...c.p.map((x,i)=>x-c.t[i]))
  if(d<.15||d>20)fail('orbit 距离需在 .15–20 米')
  c.p=[Math.cos(el)*Math.sin(az),Math.sin(el),Math.cos(el)*Math.cos(az)].map((x,i)=>x*d+c.t[i])
 }
 if('auto'in a)c.auto=b(a.auto)
 if('focus'in a){c.focus=n(a.focus,.15,80);if(!('auto'in a))c.auto=false}
 aimCheck(c);if(c.p[1]<.03)fail('相机位于地面以下')
}
function actor(s,a){
 obj(a,Object.keys(actorFields));const o=s.actor
 if('p'in a)o.p=v3(a.p)
 if('yaw'in a)o.yaw=n(a.yaw,-180,180)
 for(const [k,range] of Object.entries({height:[145,195],bust:[68,116],waist:[50,92],hips:[74,124]}))if(k in a)o[k]=n(a[k],...range)
 if('pose'in a){const p=POSES.find(x=>x.id===e(a.pose,poseIds));o.pose=copy(p.pose);o.poseName=p.label}
 if('joints'in a){if(!Array.isArray(a.joints)||a.joints.length>51)fail('关节列表过长');for(const j of a.joints){obj(j,['id','xyz']);o.pose[e(j.id,jointIds)]=v3(j.xyz,-180,180)}if(a.joints.length)o.poseName='AI 微调'}
}
function lights(s,a){
 obj(a,['operation','lights','remove_ids','preset']);const op=e(a.operation,['upsert','replace','remove','preset'])
 if(op==='preset'){if(!Number.isInteger(a.preset))fail('预设编号必须为整数');const oldYaw=s.actor.yaw,oldBg=s.room.bg;setPreset(s,n(a.preset,0,presets.length-1));s.actor.yaw=oldYaw;s.room.bg=oldBg;return}
 if(op==='remove'){if(!Array.isArray(a.remove_ids)||a.remove_ids.length>5)fail('需要 remove_ids');for(const id of a.remove_ids)e(id,s.lights.map(l=>l.id));s.lights=s.lights.filter(l=>!a.remove_ids.includes(l.id));return}
 if(!Array.isArray(a.lights)||a.lights.length>5)fail('需要灯光列表，最多五盏')
 if(op==='replace')s.lights=[]
 for(const x of a.lights){
  obj(x,Object.keys(lightFields));let l=s.lights.find(l=>l.id===x.id)
  if(op==='replace'||x.id==='new'||x.id===undefined){if(s.lights.length>=5)fail('最多五灯');const id=idFor(s,'L');l=light(id,'摄影灯',[1.5,2.2,1.3],'oct',60);s.lights.push(l)}
  if(!l)fail('找不到灯 '+x.id)
  xyz(l,x);if('name'in x)l.name=str(x.name)
  if('shape'in x){l.shape=e(x.shape,Object.keys(shapes));[l.w,l.h]=shapes[l.shape].slice(1,3)}
  for(const[k,range]of Object.entries({power:[0,400],temp:[1800,11000],w:[3,250],h:[3,250]}))if(k in x)l[k]=n(x[k],...range)
  if(equalSize(l.shape)){if('h'in x&&!('w'in x))l.w=l.h;l.h=l.w}
  for(const k of ['grid','on'])if(k in x)l[k]=b(x[k])
  aimCheck(l)
 }
}
function studio(s,a){
 obj(a,['bg','ev','ambient','wall']);if('bg'in a){if(typeof a.bg!=='string'||!/^#[a-f0-9]{6}$/i.test(a.bg))fail('需要 #RRGGBB');s.room.bg=a.bg}
 for(const[k,range]of Object.entries({ev:[-4,4],ambient:[0,2],wall:[-10,-.75]}))if(k in a)s.room[k]=n(a[k],...range)
}
export function applyTool(state,name,args){
 const s=copy(state)
 if(name==='get_scene'){obj(args,[]);return {state,result:sceneSummary(state)}}
 if(name==='list_lenses'){obj(args,['query']);const q=args.query??'';if(typeof q!=='string'||q.length>100)fail('query 无效')
  return {state,result:lenses.filter(l=>(l.id+' '+l.name).toLowerCase().includes(q.toLowerCase())).map(({id,name,min,max,a0,a1,stop0,stop1,dx,cal})=>({id,name,min,max,a0,a1,stop0,stop1,dx,calibrated:!!cal}))}}
 if(name==='set_actor')actor(s,args)
 else if(name==='set_camera')camera(s,args)
 else if(name==='set_lighting')lights(s,args)
 else if(name==='set_studio')studio(s,args)
 else fail('未知工具 '+name)
 const validated=parseState(JSON.stringify(s));return {state:validated,result:{ok:true,updated:name,actor:name==='set_actor'?validated.actor:undefined,cam:name==='set_camera'?validated.cam:undefined,lights:name==='set_lighting'?validated.lights:undefined,room:name==='set_studio'?validated.room:undefined}}
}
