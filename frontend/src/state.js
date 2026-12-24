import {getLens,minFstop,maxFstop,parseLens} from './optics.js'
import {DEFAULT_BODY,JOINTS,POSES} from './model.js'
export const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
export const shapes={
 oct:['八角柔光箱',105,105,.79,57],rect:['矩形柔光箱',90,120,.76,55],
 square:['方形柔光箱',90,90,.76,55],strip:['条形柔光箱',32,120,.71,48],
 umbrella:['透射伞',120,120,.62,73],dish:['美人碟',55,55,.86,44],
 bounce:['反光板 · 等效光',100,150,.42,71],bare:['裸灯',9,9,1,82]
}
export const equalSize=s=>['oct','square','umbrella','dish','bare'].includes(s)
export function light(id,name,p,shape,power,temp=5500,width,height,grid=false,t=[0,1.28,0],roll=0){
 const d=shapes[shape]
 return {id,name,p,t,shape,power,temp,w:width||d[1],h:height||width||d[2],grid,roll,on:true}
}
const key=(...x)=>light('L1','主光',...x),fill=(...x)=>light('L2','补光',...x),rim=(...x)=>light('L3','轮廓光',...x)
export const presets=[
 ['经典三点光','#646874',[key([-1.32,2.19,1.35],'oct',108,5250),fill([1.48,1.57,1.65],'rect',39,6150),rim([.89,2.03,-1.13],'strip',62,5200,30,110,true)]],
 ['蝴蝶光','#918888',[key([0,2.35,1.34],'dish',84,5200,62),fill([0,.62,.95],'bounce',24,5350,95,53,false,[0,1.49,0])]],
 ['伦勃朗光','#65574d',[key([-1.68,2.38,.97],'square',122,4650,86,86,true,[0,1.34,0]),fill([1.72,1.23,1.6],'bounce',21,5900)]],
 ['短光','#44505f',[key([1.53,2.12,.93],'strip',98,5000,55,115,true),rim([-1.37,1.74,-1],'strip',55,7450,36,117,true)]],
 ['双侧轮廓','#292b37',[key([.18,2.05,1.9],'oct',41,5500,128),fill([-1.17,1.65,-.93],'strip',92,2950,26,137,true),rim([1.15,1.76,-1.06],'strip',97,9250,26,137,true)]],
 ['柔和窗光','#999592',[key([-1.58,1.83,.44],'rect',81,6650,175,210),fill([1.22,1.15,.45],'bounce',27,4550,119,180)]],
 ['单灯硬光','#7e7d82',[key([-1.65,2.36,1.42],'bare',99,5600)]]
]
export function setPreset(s,i){
 const [name,bg,lights]=presets[i]; s.preset=i;s.lights=structuredClone(lights);s.room.bg=bg
 const [x,y,z]=s.actor.p
 for(const l of s.lights) {l.t[0]+=x;l.t[1]+=y;l.t[2]+=z;l.p[0]+=x;l.p[1]+=y;l.p[2]+=z}
 if(i===3)s.actor.yaw=29
 else if(s.actor.yaw===29)s.actor.yaw=0
}
export function initial(){
 const state={format:1,title:'人像练习 01',actor:{id:'actor',name:'模特',p:[0,0,0],yaw:0,...DEFAULT_BODY,pose:structuredClone(POSES[0]?.pose||{}),poseName:POSES[0]?.label||'初始'},
 cam:{id:'cam',name:'拍摄相机',p:[0,1.38,1.86],t:[0,1.185,0],roll:0,lens:'50-18',custom:null,mm:50,f:2.8,dx:false,portrait:true,focus:1.79,auto:true,mode:'auto',abc:[0,0,0]},
 room:{id:'room',name:'影棚',bg:'#484751',ambient:.23,ev:0,wall:-2.4,grid:true},props:[],lights:[],environment:null,preset:0}
 setPreset(state,0);return state
}
export function lensOf(c){return c.lens==='custom'&&c.custom?c.custom:getLens(c.lens)}
export function constrain(c){
 const l=lensOf(c);c.mm=clamp(c.mm,l.min,l.max);c.f=clamp(c.f,minFstop(l,c.mm),maxFstop(l,c.mm))
 if(l.dx)c.dx=true
}
export const objects=s=>[s.actor,s.cam,...s.lights,...s.props,...(s.environment?[s.environment]:[]),s.room]
export const find=(s,id)=>objects(s).find(o=>o.id===id)
export const idFor=(s,pre)=>{let i=1;while(find(s,pre+i))i++;return pre+i}
export function addProp(s,type){
 const prop={id:idFor(s,'P'),name:{block:'方台',round:'圆台',stool:'拍摄凳',card:'遮光旗'}[type],type,p:[.6,0,0],yaw:0,w:.44,h:.52,d:.44,color:'#bcb2a6'}
 if(type==='card') Object.assign(prop,{w:1,h:1.7,d:.025,color:'#222328',p:[1,.1,.21]})
 s.props.push(prop);return prop.id
}
export function parseState(src){
 const data=JSON.parse(src)
 const fail=()=>{throw Error('场景文件不完整、参数越界或版本不兼容')}
 if(data?.format!==1||!Array.isArray(data.lights)||!Array.isArray(data.props)||data.lights.length>5||data.props.length>12)fail()
 const num=(n,a=-100,b=100)=>Number.isFinite(n)&&n>=a&&n<=b?n:fail()
 const vec=(v,a,b)=>Array.isArray(v)&&v.length===3?v.map(n=>num(n,a,b)):fail()
 const name=n=>typeof n==='string'?n.slice(0,54):fail()
 const color=v=>/^#[0-9a-f]{6}$/i.test(v)?v:fail()
 const one=(v,arr)=>arr.includes(v)?v:fail()
 const id=(o,pre)=>new RegExp('^'+pre+'[1-9][0-9]?$').test(o.id)?o.id:fail()
 const s=initial(),a=data.actor,c=data.cam,r=data.room
 s.preset=one(data.preset,presets.map((_,i)=>i));s.title=name(data.title)
 Object.assign(s.actor,{p:vec(a.p),yaw:num(a.yaw,-360,360),poseName:name(a.poseName),pose:{}})
 for(const k of Object.keys(DEFAULT_BODY))s.actor[k]=num(a[k],30,240)
 for(const {id} of JOINTS)if(Object.hasOwn(a.pose,id))s.actor.pose[id]=vec(a.pose[id],-720,720)
 Object.assign(s.room,{bg:color(r.bg),grid:!!r.grid,ambient:num(r.ambient,0,5),wall:num(r.wall,-30,-.3),ev:num(r.ev,-8,8)})
 Object.assign(s.cam,{p:vec(c.p),t:vec(c.t),roll:num(c.roll,-360,360),lens:name(c.lens),custom:c.custom?parseLens(c.custom):null,mm:num(c.mm,1,5000),f:num(c.f,.1,200),dx:!!c.dx,portrait:!!c.portrait,focus:num(c.focus,.05,500),auto:!!c.auto,mode:one(c.mode,['auto','manual','off']),abc:vec(c.abc,-2,2)})
 constrain(s.cam)
 s.lights=data.lights.map(l=>Object.assign(light(id(l,'L'),name(l.name),vec(l.p),one(l.shape,Object.keys(shapes)),num(l.power,0,2000),num(l.temp,1000,16000),num(l.w,1,400),num(l.h,1,400),!!l.grid,vec(l.t),num(l.roll,-360,360)),{on:!!l.on}))
 s.props=data.props.map(p=>({id:id(p,'P'),name:name(p.name),p:vec(p.p),yaw:num(p.yaw,-360,360),w:num(p.w,.005,10),h:num(p.h,.005,10),d:num(p.d,.005,10),type:one(p.type,['round','stool','block','card']),color:color(p.color)}))
 if(data.environment!=null){
  const e=data.environment
  if(typeof e.assetId!=='string'||! /^[0-9a-f-]{36}$/i.test(e.assetId))fail()
  s.environment={id:'environment',name:name(e.name),assetId:e.assetId,p:vec(e.p),yaw:num(e.yaw,-360,360),pitch:num(e.pitch,-360,360),roll:num(e.roll,-360,360),scale:num(e.scale,.0001,1000),visible:e.visible!==false,inWorld:e.inWorld!==false,keepStudio:e.keepStudio===true,castShadow:e.castShadow!==false,receiveShadow:e.receiveShadow!==false}
 }
 if(new Set(objects(s).map(o=>o.id)).size!==objects(s).length)fail()
 return s
}
