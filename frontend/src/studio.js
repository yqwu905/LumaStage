import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {TransformControls} from 'three/addons/controls/TransformControls.js'
import {v,rad,fixture,cyclorama,prop,dispose,sample,updateLight} from './fixtures.js'
import {objects,find,lensOf} from './state.js'
import {profile,warpGLSL,sensor,fov} from './optics.js'
import {decodeEnvironment,disposeEnvironment} from './environment-model.js'
import {exportWorldGLB} from './ue-geometry.js'
import {geometryKeys} from './ue-spec.js'

const by=id=>document.getElementById(id)
const vertexShader='varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}'
function pass(uniforms,fragmentShader){
 const mat=new T.ShaderMaterial({uniforms:Object.fromEntries(Object.entries(uniforms).map(([k,value])=>[k,{value}])),vertexShader,fragmentShader,depthWrite:false,depthTest:false})
 return new T.Mesh(new T.PlaneGeometry(2,2),mat)
}
export function studio(model,hooks){
 const canvas=by('gl'),host=by('views'),stage=by('world'),photo=by('photo')
 const r=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})
 const gl=r.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info')
 const software=debug&&/swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap;r.toneMapping=T.ACESFilmicToneMapping
 const scene=new T.Scene(),eye=new T.PerspectiveCamera(39,1,.025,180),cam=new T.PerspectiveCamera(35,1.5,.013,300),screen=new T.OrthographicCamera(-1,1,1,-1,0,1)
 scene.background=new T.Color(0x292e35)
 const orbit=new OrbitControls(eye,stage),gizmo=new TransformControls(eye,stage)
 const hardware=new T.Group(),anchor=new T.Group(),floor=cyclorama(),sky=new T.HemisphereLight(0xf8faff,0xd4c8ca)
 const grid=new T.GridHelper(20,40,0xc3cfda,0x999fa9)
 grid.position.y=.004;grid.material.transparent=true;grid.material.opacity=.23
 const helper=gizmo.getHelper()
 hardware.add(helper,grid);scene.add(model.root,hardware,anchor,floor,sky)
 orbit.minDistance=.35;orbit.maxDistance=80;orbit.maxPolarAngle=Math.PI*.54
 gizmo.setSize(.64)
 const lightPool=Array.from({length:5},()=>{
  const l=new T.SpotLight(0xffffff,0,0,1,.72,2)
  l.castShadow=true;l.shadow.mapSize.setScalar(software?512:1024)
  l.shadow.bias=-.00016;l.shadow.normalBias=.0035;l.shadow.camera.near=.08;l.shadow.camera.far=40
  return l
 })
 const bodies=new Map(),extras=new Map()
 const high=r.extensions.has('EXT_color_buffer_float')
 const opts={type:high?T.HalfFloatType:T.UnsignedByteType,depthBuffer:false}
 const film=new T.WebGLRenderTarget(2,2,{...opts,depthBuffer:true}),sum=[0,1].map(()=>new T.WebGLRenderTarget(2,2,opts))
 const mixPass=pass({source:null,prior:null,amount:1},`uniform sampler2D source,prior;uniform float amount;varying vec2 uv0;
 void main(){gl_FragColor=amount>=1.0?texture2D(source,uv0):mix(texture2D(prior,uv0),texture2D(source,uv0),amount);}`)
 const finalPass=pass({frame:null,abc:new T.Vector3(),aspect:1,scale:1},`uniform sampler2D frame;uniform vec3 abc;uniform float aspect,scale;varying vec2 uv0;
 ${warpGLSL}
 void main(){
 vec2 p=0.5+(lensUV(uv0,abc,aspect,scale)-0.5)/1.25;
 gl_FragColor=vec4(texture2D(frame,p).rgb,1.0);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`)
 let s,ids=[],focus,aspect,sw,sh,angle,prof,drag,dirty=true,viewDirty=true,frameId=0,index=0,width,height,dpr,busy=false,gizmoMode='translate',lastBody,cacheBase
 let envId=null,envData=null,envPending=Promise.resolve(),envError=null,envGeneration=0
 function releaseEnvironment(){
  if(envData)disposeEnvironment(envData.root)
  envData=null
 }
 function applyEnvironment(){
  const e=s?.environment,r=envData?.root
  if(!e||!r||e.assetId!==envId)return
  r.position.fromArray(e.p);r.rotation.set(rad(e.pitch),rad(e.yaw),rad(e.roll),'YXZ');r.scale.setScalar(e.scale)
  r.traverse(o=>{if(o.isMesh){o.castShadow=e.castShadow;o.receiveShadow=e.receiveShadow}})
  r.updateMatrixWorld(true)
 }
 function environmentVisibility(world){
  const e=s?.environment,r=envData?.root,show=!!(e?.visible&&envId===e.assetId&&r&&(!world||e.inWorld))
  if(r)r.visible=show
  floor.visible=!show||e.keepStudio
 }
 function requestEnvironment(){
  const e=s?.environment,key=e?.assetId||null
  if(key===envId){applyEnvironment();return envPending}
  const token=++envGeneration;envId=key;envError=null;releaseEnvironment()
  if(!key){envPending=Promise.resolve();hooks.environmentStatus?.('');return envPending}
  hooks.environmentStatus?.('正在读取背景模型…')
  envPending=(async()=>{
   let decoded
   try{
    const asset=await hooks.loadEnvironment(key)
    decoded=await decodeEnvironment(asset.blob)
    if(token!==envGeneration){disposeEnvironment(decoded.root);return}
    envData=decoded;scene.add(decoded.root);applyEnvironment()
    hooks.environmentStatus?.('背景已载入')
   }catch(err){
    if(token!==envGeneration)return
    if(decoded)disposeEnvironment(decoded.root)
    envError=err;hooks.environmentStatus?.('背景载入失败：'+err.message)
   }finally{if(token===envGeneration)invalidate()}
  })()
  return envPending
 }
 function adoptEnvironment(assetId,decoded){
  ++envGeneration;releaseEnvironment();envId=assetId;envError=null;envData=decoded
  scene.add(decoded.root);envPending=Promise.resolve();hooks.environmentStatus?.('背景已载入');invalidate()
 }
 async function ensureEnvironment(){
  await requestEnvironment()
  if(s?.environment?.visible&&envError)throw envError
  if(s?.environment?.visible&&(!envData||envId!==s.environment.assetId))throw Error('背景模型尚未载入')
 }
 function environmentBounds(){
  if(!envData||envId!==s?.environment?.assetId)return null
  applyEnvironment();return new T.Box3().setFromObject(envData.root,true)
 }
 let limit=software?1:16,paused=false
 const wake=()=>{if(!paused&&!frameId&&!busy)frameId=requestAnimationFrame(tick)}
 function invalidate(viewOnly=false){viewDirty=true;if(!viewOnly){dirty=true;index=0};wake()}
 function home(top=false){
  eye.position.set(...(top?[0,8,.002]:[1.22,5.94,6.45]));orbit.target.set(0,1,.51);orbit.update();invalidate(true)
 }
 orbit.addEventListener('change',()=>invalidate(true))
 home()
 function select(){
  gizmo.detach()
  const o=find(s,ids[0])
  if(!o?.p)return
  const aim=gizmoMode==='aim'&&o.t
  anchor.position.fromArray(aim?o.t:o.p);anchor.rotation.set(0,0,0)
  if(gizmoMode==='rotate'&&o.yaw!==undefined){anchor.rotation.y=rad(o.yaw);gizmo.setMode('rotate');gizmo.showX=false;gizmo.showZ=false}
  else {gizmo.setMode('translate');gizmo.showX=true;gizmo.showZ=true}
  gizmo.attach(anchor)
 }
 gizmo.addEventListener('change',()=>invalidate(true))
 gizmo.addEventListener('dragging-changed',e=>{
  orbit.enabled=!e.value
  if(e.value){
   drag={origin:anchor.position.clone(),list:ids.map(id=>find(s,id)).filter(o=>o?.p).map(o=>({o,p:v(o.p),t:o.t&&v(o.t)}))}
   hooks.begin()
  }else if(drag){drag=null;hooks.end()}
 })
 gizmo.addEventListener('objectChange',()=>{
  if(!drag)return
  const delta=anchor.position.clone().sub(drag.origin)
  drag.list.forEach(({o,p,t},i)=>{
   if(gizmo.mode==='rotate'){if(!i)o.yaw=+T.MathUtils.radToDeg(anchor.rotation.y).toFixed(1);return}
   const aim=gizmoMode==='aim'&&t
   const pos=(aim?t:p).clone().add(delta)
   o[aim?'t':'p']=pos.toArray().map(x=>+T.MathUtils.clamp(x,-99,99).toFixed(3))
  })
  sync(s,ids,false);hooks.move()
 })
 let pointer
 stage.addEventListener('pointerdown',e=>{pointer=[e.clientX,e.clientY,!!gizmo.axis]},true)
 stage.addEventListener('pointerup',e=>{
  if(!pointer||pointer[2]||e.button!==0||Math.hypot(e.clientX-pointer[0],e.clientY-pointer[1])>4||e.target!==stage)return
  const rect=stage.getBoundingClientRect(),ray=new T.Raycaster()
  ray.params.Line.threshold=.009
  ray.setFromCamera(new T.Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),eye)
  const pool=[model.root,...Array.from(bodies.values(),x=>x.root),...Array.from(extras.values(),x=>x.root)]
  const hit=ray.intersectObjects(pool,true).find(h=>h.object.isMesh&&h.object.visible)
  let n=hit?.object
  while(n&&!n.userData.pick)n=n.parent
  if(n)hooks.pick(n.userData.pick,e.shiftKey)
 })
 function rebuild(o,store,key,create,parent){
  const old=store.get(o.id)
  if(old?.key===key)return
  if(old)dispose(old.root)
  const n=create();n.root.userData.pick=o.id;parent.add(n.root);store.set(o.id,{...n,key})
 }
 function sync(state,selection,attach=true){
  s=state;ids=selection
  const c=s.cam,a=s.actor
  ;[sw,sh]=sensor(c.dx,c.portrait);aspect=sw/sh;angle=fov(c.mm,sh)
  prof=profile(lensOf(c),c.mm,c.mode,c.abc,c.dx)
  const axis=v(c.t).sub(v(c.p))
  if(axis.length()<1e-5)axis.set(0,0,-1)
  focus=c.auto?Math.max(c.mm/1000+.01,v(a.p).add(new T.Vector3(0,a.height*.009,0)).sub(v(c.p)).dot(axis.normalize())-.07):Math.max(c.focus,c.mm/1000+.001)
  const u=finalPass.material.uniforms
  u.abc.value.fromArray(prof.abc);u.scale.value=prof.scale;u.aspect.value=aspect
  const body=JSON.stringify([a.height,a.bust,a.waist,a.hips,a.pose])
  if(lastBody!==body){model.apply(a);lastBody=body}
  model.root.userData.pick='actor';model.root.position.fromArray(a.p);model.root.rotation.y=rad(a.yaw)
  sky.intensity=s.room.ambient;grid.visible=s.room.grid;floor.position.z=s.room.wall;floor.material.color.set(s.room.bg);requestEnvironment()
  for(const store of [bodies,extras])for(const [id,x] of store)if(!find(s,id)){dispose(x.root);store.delete(id)}
  for(const o of [c,...s.lights])rebuild(o,bodies,JSON.stringify([o,ids.includes(o.id)]),()=>fixture(o,ids.includes(o.id),angle,aspect),hardware)
  for(const o of s.props)rebuild(o,extras,JSON.stringify(o),()=>({root:prop(o)}),scene)
  lightPool.forEach((l,i)=>{
   if(s.lights[i]&&!l.parent)scene.add(l,l.target)
   if(!s.lights[i]&&l.parent)scene.remove(l,l.target)
  })
  if(attach)select()
  by('frame').style.aspectRatio=String(aspect)
  size();invalidate()
  return {focus,prof,angle,sw,sh}
 }
 function size(){
  dpr=Math.min(devicePixelRatio,1.75)
  width=host.clientWidth;height=host.clientHeight
  if(!width||!height)return
  if(canvas.width!==Math.floor(width*dpr)||canvas.height!==Math.floor(height*dpr))r.setSize(Math.floor(width*dpr),Math.floor(height*dpr),false)
  if(aspect){
   const h=Math.min(photo.clientHeight,photo.clientWidth/aspect)
   by('frame').style.width=h*aspect+'px';by('frame').style.height=h+'px'
  }
 }
 new ResizeObserver(()=>{if(!busy&&s){size();invalidate()}}).observe(host)
 function rect(el){
  const a=el.getBoundingClientRect(),b=host.getBoundingClientRect()
  return [a.x-b.x,b.bottom-a.bottom,a.width,a.height].map(x=>Math.round(x*dpr))
 }
 function viewport(box){
  r.setRenderTarget(null);r.setViewport(...box);r.setScissor(...box);r.setScissorTest(true)
 }
 function lights(n){
  s.lights.forEach((o,i)=>updateLight(lightPool[i],o,bodies.get(o.id).head,n,i))
 }
 function renderStage(){
  cacheBase=false;const box=rect(stage);if(!box[2]||!box[3])return
  hardware.visible=true;environmentVisibility(true);viewport(box)
  eye.aspect=box[2]/box[3];eye.fov=T.MathUtils.radToDeg(2*Math.atan(Math.max(.325,.314/eye.aspect)));eye.updateProjectionMatrix()
  lights(0);r.toneMappingExposure=2**s.room.ev
  sky.intensity=s.room.ambient+.49; r.render(scene,eye);sky.intensity=s.room.ambient;cacheBase=true
  const coords=[...bodies].map(([id,n])=>{
   const p=n.root.position.clone().project(eye);return {id,x:(p.x+1)*.5,y:(1-p.y)*.5,z:p.z}
  })
  hooks.labels(coords)
 }
 function expose(box,n){
  const c=s.cam
  hardware.visible=false;environmentVisibility(false)
  const [,,w,h]=box
  const k=[Math.ceil(w*1.25),Math.ceil(h*1.25)]
  film.setSize(...k);sum.forEach(t=>t.setSize(...k))
  cam.aspect=aspect;cam.fov=fov(c.mm,sh*1.25);cam.position.fromArray(c.p);cam.lookAt(v(c.t));cam.rotateZ(rad(-c.roll))
  cam.updateProjectionMatrix()
  // Shift the physical pupil and use an off-axis frustum to lock the focus plane.
  const [u,vv]=sample({shape:'aperture'},n,6),diameter=c.mm/(1000*c.f)
  const dx=u*diameter,dy=vv*diameter
  cam.translateX(dx);cam.translateY(dy)
  const m=cam.projectionMatrix.elements
  m[8]-=m[0]*dx/focus;m[9]-=m[5]*dy/focus
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
  lights(n);r.setScissorTest(false);r.setRenderTarget(film)
  r.shadowMap.autoUpdate=n!==0||!cacheBase||!!(s.environment?.visible&&!s.environment?.inWorld)
  r.render(scene,cam)
  r.shadowMap.autoUpdate=true;cacheBase=false
  const p=mixPass.material.uniforms
  p.source.value=film.texture;p.prior.value=sum[1-n%2].texture;p.amount.value=1/(n+1)
  r.setRenderTarget(sum[n%2]);r.render(mixPass,screen)
  viewport(box);finalPass.material.uniforms.frame.value=sum[n%2].texture
  r.toneMappingExposure=2**s.room.ev;r.render(finalPass,screen)
  hardware.visible=true
 }
 function tick(){
  frameId=0;if(!s||busy||paused)return
  if(dirty){
   r.setRenderTarget(null);r.setScissorTest(false);r.setClearColor(0x101215);r.clear()
   dirty=false;viewDirty=true
  }
  if(viewDirty){renderStage();viewDirty=false}
  const box=rect(by('frame'))
  if(index<limit&&box[2]&&box[3]){
   expose(box,index++);hooks.progress(index,limit)
   if(index<limit)wake()
  }
 }
 async function still(quality=32,longEdge=1920){
  if(busy)return
  await ensureEnvironment()
  busy=true;cacheBase=false
  const w=Math.round(longEdge*Math.min(1,aspect)),h=Math.round(longEdge*Math.min(1,1/aspect))
  const off=document.createElement('canvas');off.width=w;off.height=h
  const ctx=off.getContext('2d')
  try{
   r.setSize(w,h,false)
   // Read back the final tone-mapped default framebuffer synchronously,
   // before yielding to the compositor. Do not capture a composited DOM canvas.
   const px=new Uint8Array(w*h*4)
   const uniform=()=>{for(let j=4;j<px.length;j+=4)if(px[j]!==px[0]||px[j+1]!==px[1]||px[j+2]!==px[2])return false;return true}
   for(let attempt=0;attempt<2;attempt++){
   for(let i=0;i<quality;i++){
    if(hooks.cancelled())throw Error('已取消导出')
    expose([0,0,w,h],i)
    if(i===quality-1){
     gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px)
    }
    if(i%4===0||i===quality-1){
     hooks.progress(i+1,quality,true)
     if(i!==quality-1)await new Promise(resolve=>setTimeout(resolve,4))
    }
   }
   if(!uniform()||attempt===1)break
   // Recover from a cold context or stale default framebuffer. Retry using
   // the same scene; no change to exposure or the user's lighting parameters.
   r.resetState();r.setRenderTarget(null);r.setSize(w+1,h,false);r.setSize(w,h,false)
   cacheBase=false;await new Promise(resolve=>requestAnimationFrame(resolve))
   }
   const pixels=ctx.createImageData(w,h),stride=w*4
   for(let y=0;y<h;y++)pixels.data.set(px.subarray((h-1-y)*stride,(h-y)*stride),y*stride)
   ctx.putImageData(pixels,0,0)
   return await new Promise(resolve=>off.toBlob(resolve,'image/png'))
  }finally{busy=false;size();invalidate()}
 }
 const ueGeometryCache={avatar:null,environment:null}
 async function exportUEGeometry(snapshot){
  await ensureEnvironment()
  if(JSON.stringify(s)!==JSON.stringify(snapshot))throw Error('场景在导出过程中发生变化')
  const keys=geometryKeys(snapshot)
  if(ueGeometryCache.avatar?.key!==keys.avatar)ueGeometryCache.avatar={key:keys.avatar,bytes:await exportWorldGLB([model.root])}
  if(ueGeometryCache.environment?.key!==keys.environment){
   const useEnvironment=!!(snapshot.environment?.visible&&envData)
   const roots=[...Array.from(extras.values(),x=>x.root)]
   if(useEnvironment)roots.push(envData.root)
   if(!useEnvironment||snapshot.environment.keepStudio)roots.push(floor)
   ueGeometryCache.environment={key:keys.environment,bytes:await exportWorldGLB(roots)}
  }
  if(JSON.stringify(s)!==JSON.stringify(snapshot))throw Error('导出时场景已更新，请重试')
  return {avatar:ueGeometryCache.avatar.bytes,environment:ueGeometryCache.environment.bytes}
 }
 return {sync,home,still,size,software,exportUEGeometry,adoptEnvironment,ensureEnvironment,environmentBounds,environmentStats(){return envData?{meshes:envData.meshes,triangles:envData.triangles,textures:envData.textures}:null},pause(){paused=true;if(frameId){cancelAnimationFrame(frameId);frameId=0}},resume(){paused=false;size();invalidate()},layout(){size();invalidate()},mode(x){gizmoMode=x;select();invalidate(true)},quality(n){limit=n;invalidate()},get focus(){return focus},get samples(){return index}}
}
