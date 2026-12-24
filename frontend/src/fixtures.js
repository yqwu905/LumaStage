import * as T from 'three'
import {shapes,clamp} from './state.js'
export const v=a=>new T.Vector3(...a),rad=T.MathUtils.degToRad
export function kelvin(k){
 const t=k*.01
 const rgb=t<=66?[255,99.4708*Math.log(t)-161.1196,t<=19?0:138.5177*Math.log(t-10)-305.0448]:
 [329.6987*(t-60)**(-.13320476),288.1222*(t-60)**(-.07551485),255]
 const [r,g,b]=rgb.map(c=>clamp(c,0,255)/255)
 return new T.Color(r,g,b).convertSRGBToLinear()
}
export function dispose(o){
 o.traverse(n=>{n.geometry?.dispose();if(Array.isArray(n.material))n.material.forEach(m=>m.dispose());else n.material?.dispose()})
 o.removeFromParent()
}
const metal=0x30343c,grey=0x545966
function mesh(root,geo,color,pos=[0,0,0],physical=false){
 const mat=physical?new T.MeshStandardMaterial({color,roughness:.66}):new T.MeshBasicMaterial({color,side:T.DoubleSide,toneMapped:false})
 const m=new T.Mesh(geo,mat);m.position.fromArray(pos);root.add(m);return m
}
const box=(r,size,c,p,s)=>mesh(r,new T.BoxGeometry(...size),c,p,s)
function bar(r,p,q,thick=.012,c=metal,physical=false){
 const a=v(p),b=v(q),dir=b.clone().sub(a)
 const m=mesh(r,new T.CylinderGeometry(thick,thick,dir.length(),10),c,a.lerp(b,.5).toArray(),physical)
 m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());return m
}
function line(r,points,color,opacity=1){
 const m=new T.Line(new T.BufferGeometry().setFromPoints(points.map(v)),new T.LineBasicMaterial({color,opacity,transparent:true,depthWrite:false}))
 r.add(m);return m
}
export function fixture(o,selected,angle=0,aspect=1){
 const root=new T.Group(),head=new T.Group(),cam=o.id==='cam',p=v(o.p),h=p.y,accent=selected?0xd5fa83:0x78818e
 root.position.copy(p);root.add(head)
 // Object3D.lookAt takes a world-space point; the fixture root is already translated.
 head.lookAt(v(o.t));head.rotateZ(-rad(o.roll))
 if(h>.22){
 const top=cam?-.095:0,mid=cam?Math.max(-.17,.36-h):.27-h
 bar(root,[0,top,0],[0,mid,0],.018,grey)
 for(let i=0;i<3;i++){
 const a=i*2*Math.PI/3,pt=[.35*Math.cos(a),.014-h,.35*Math.sin(a)]
 bar(root,[0,mid,0],pt,cam?.018:.012);bar(root,[0,.12-h,0],pt,.006,grey)
 }
 bar(root,[0,mid+.052,0],[0,mid,0],.027,accent)
 }
 if(cam){
 box(head,[.27,.175,.13],metal);box(head,[.126,.055,.092],grey,[0,.1,0])
 box(head,[.06,.15,.084],grey,[.116,0,.05]);box(head,[.18,.11,.011],0x121b24,[-.012,0,-.066])
 bar(head,[0,0,.05],[0,0,.215],.085,0x20252b);bar(head,[0,0,.14],[0,0,.15],.087,accent)
 bar(head,[0,0,.216],[0,0,.219],.061,0x40535f)
 const z=Math.min(4.5,p.distanceTo(v(o.t))),y=z*Math.tan(rad(angle/2)),x=y*aspect
 const pts=[[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z]]
 for(const t of pts)line(head,[[0,0,.15],t],accent,selected?.54:.23)
 line(head,[...pts,pts[0]],accent,selected?.48:.22)
 }else{
 const w=o.w/100,d=o.h/100,depth=Math.min(.5,Math.max(.125,w*.38))
 const round=['oct','umbrella','dish','bare'].includes(o.shape),n=round?o.shape==='oct'?8:32:4
 const rim=Array.from({length:n},(_,i)=>{
 const a=(i+.5)*Math.PI*2/n,r=round?.5:.70710678
 return [r*w*Math.cos(a),r*d*Math.sin(a),0]})
 const tint=o.on?kelvin(o.temp).multiplyScalar(.92):new T.Color(0x41444b)
 const geo=new T.ShapeGeometry(new T.Shape(rim.map(([x,y])=>new T.Vector2(x,y))))
 mesh(head,geo,tint)
 const inner=rim.map(([x,y])=>[x*.22,y*.22,-depth])
 for(let i=0;i<n;i++){
 const j=(i+1)%n
 mesh(head,new T.BufferGeometry().setFromPoints([rim[i],inner[i],rim[j],inner[j],inner[i],rim[j]].map(v)),o.shape==='umbrella'?0xaaa99e:i%2?0x333842:0x2d3038)
 if(n<12||i%4===0)line(head,[inner[i],rim[i]],grey)
 }
 line(head,[...rim,rim[0]],accent);line(head,[...inner,inner[0]],accent)
 box(head,[.15,.14,.19],metal,[0,0,-depth-.035])
 box(head,[.09,.066,.01],accent,[0,0,-depth-.133])
 if(o.shape==='dish')bar(head,[0,0,.01],[0,0,.016],w*.13,metal)
 if(o.grid)for(let i=-4;i<=4;i++){
 const f=i*.1,r=round?Math.sqrt(.226-f*f):.5
 line(head,[[w*f,-d*r,.004],[w*f,d*r,.004]],metal,.6)
 line(head,[[-w*r,d*f,.004],[w*r,d*f,.004]],metal,.6)
 }
 if(selected)line(head,[[0,0,0],[0,0,p.distanceTo(v(o.t))]],accent,.42)
 }
 return {root,head}
}
export function prop(o){
 const g=new T.Group(),{w,h,d}=o
 if(o.type==='stool'){
 mesh(g,new T.CylinderGeometry(w*.5,w*.48,.052,48),o.color,[0,h-.026,0],true)
 for (let i=0;i<4;i++){
 const a=Math.PI*(.25+i*.5)
 bar(g,[w*.39*Math.cos(a),.005,w*.39*Math.sin(a)],[w*.3*Math.cos(a),h-.04,w*.3*Math.sin(a)],.018,o.color,true)
 }
 }else if(o.type==='round')mesh(g,new T.CylinderGeometry(w*.5,w*.5,h,64),o.color,[0,h*.5,0],true)
 else box(g,[w,h,d],o.color,[0,h*.5,0],true)
 g.position.fromArray(o.p);g.rotation.y=rad(o.yaw)
 g.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true});return g
}
export function cyclorama(){
 const curve=[[25,0],[.65,0]]
 for(let i=1;i<=24;i++){const a=i*Math.PI/48;curve.push([.65-.65*Math.sin(a),.65-.65*Math.cos(a)])}
 curve.push([0,16])
 const geo=new T.BufferGeometry(),pos=[],idx=[]
 curve.forEach(([z,y],i)=>{pos.push(-24,y,z,24,y,z);const a=2*i;if(i)idx.push(a-2,a-1,a,a-1,a+1,a)})
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals()
 const m=new T.Mesh(geo,new T.MeshStandardMaterial({roughness:.9}));m.receiveShadow=true;return m
}
export function halton(i,base){
 let f=1,r=0
 while(i>0){f/=base;r+=f*(i%base);i=Math.floor(i/base)}
 return r
}
export function sample(o,index,lightIndex=0){
 if(!index)return [0,0]
 const i=index+lightIndex*67,u=halton(i,2),a=halton(i,3)*Math.PI*2
 if(['rect','strip','square','bounce'].includes(o.shape))return [u-.5,a/(Math.PI*2)-.5]
 const r=.5*(o.shape==='dish'?Math.sqrt(.17+.83*u):Math.sqrt(u))*(o.shape==='oct'?Math.cos(Math.PI/8)/Math.cos((a+Math.PI/8)%(Math.PI/4)-Math.PI/8):1)
 return [r*Math.cos(a),r*Math.sin(a)]
}
export function updateLight(light,o,head,index,i){
 const [x,y]=sample(o,index,i),dist=v(o.t).distanceTo(v(o.p))
 light.position.set(o.w*x*.01,o.h*y*.01,0).applyQuaternion(head.quaternion).add(v(o.p))
 light.target.position.fromArray(o.t)
 light.color.copy(kelvin(o.temp)).multiply(new T.Color(1,1.11,1.30))
 light.intensity=o.on?o.power*.115*shapes[o.shape][3]*(o.grid?.77:1):0
 light.angle=rad(shapes[o.shape][4]*(o.grid?.51:1));light.penumbra=o.grid?.5:.82
 light.shadow.radius=index?1.25:clamp(Math.sqrt(o.w*o.h)*.13/Math.max(.4,dist),1,9)
}

