// Pure scene contract, shared with the existing Notebook/Agent.
// Meters and glTF coordinates at the boundary; UE conversion is in native backend.
import {sensor,profile} from './optics.js'
import {lensOf,shapes} from './state.js'
export function ueRenderSpec(s,{mode='lumen',longEdge=720,samples=16,focus}={}){
 if(!['lumen','path','forward','compatibility'].includes(mode))throw Error('未知 UE 渲染模式')
 if(!Number.isInteger(longEdge)||longEdge<256||longEdge>3000)throw Error('尺寸必须为 256–3000')
 if(!Number.isInteger(samples)||samples<1||samples>256)throw Error('采样数量无效')
 const c=s.cam,[sw,sh]=sensor(c.dx,c.portrait),aspect=sw/sh
 const width=Math.round(longEdge*Math.min(1,aspect)),height=Math.round(longEdge*Math.min(1,1/aspect))
 const overscan=1.25,pf=profile(lensOf(c),c.mm,c.mode,c.abc,c.dx)
 return {version:1,mode,samples,output:{width,height,rawWidth:Math.ceil(width*overscan),rawHeight:Math.ceil(height*overscan),overscan},camera:{p:[...c.p],t:[...c.t],roll:c.roll,mm:c.mm,aperture:c.f,focusM:focus??c.focus,filmbackWidth:sw*overscan,filmbackHeight:sh*overscan},distortion:{abc:pf.abc,scale:pf.scale,aspect},lights:s.lights.map(o=>({id:o.id,p:[...o.p],t:[...o.t],roll:o.roll,shape:o.shape,power:o.on?o.power:0,temp:o.temp,w:o.w,h:o.h,grid:o.grid,transmission:shapes[o.shape][3]*(o.grid?.77:1),beam:shapes[o.shape][4]*(o.grid?.51:1)})),room:{ambient:s.room.ambient,ev:s.room.ev,bg:s.room.bg}}
}
export function geometryKeys(s){
 return {avatar:JSON.stringify(s.actor),environment:JSON.stringify([s.props,s.environment,s.room.bg,s.room.wall])}
}
export function lensSourceUV(u,v,{abc,scale,aspect},overscan=1.25){
 const px=u-.5,py=v-.5,rd=Math.hypot(px*aspect,py)*2*scale/Math.min(1,aspect)
 let ratio=1
 if(rd>1e-6&&abc.some(Boolean)){
  const [a,b,c]=abc,d=1-a-b-c
  let x=rd
  for(let i=0;i<8;i++){const y=(((a*x+b)*x+c)*x+d)*x,deriv=((4*a*x+3*b)*x+2*c)*x+d;x=Math.min(1.25*rd,Math.max(0,x-(y-rd)/Math.max(deriv,.1)))}
  ratio=x/rd
 }
 return [.5+px*ratio/overscan,.5+py*ratio/overscan]
}
