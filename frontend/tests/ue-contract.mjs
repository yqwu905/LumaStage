import assert from 'node:assert/strict'
import {initial,parseState} from '../src/state.js'
import {ueRenderSpec,geometryKeys,lensSourceUV} from '../src/ue-spec.js'
import {lenses,inverseRadius} from '../src/optics.js'
const s=initial(),a=ueRenderSpec(s,{mode:'path',longEdge:1920,samples:96,focus:1.8})
assert.equal(a.output.height,1920);assert.equal(a.output.width,1280);assert.equal(a.output.rawHeight,2400)
assert.equal(a.camera.filmbackWidth,30);assert.equal(a.camera.filmbackHeight,45);assert.equal(a.camera.focusM,1.8)
assert.equal(a.lights.length,3);assert.equal(a.lights[0].shape,'oct')
assert.deepEqual(lensSourceUV(.5,.5,a.distortion),[.5,.5])
const base=geometryKeys(s);s.cam.mm=85;s.lights[0].power=37;assert.deepEqual(geometryKeys(s),base)
s.actor.pose.leftIndex1=[15,20,30];assert.notEqual(geometryKeys(s).avatar,base.avatar);assert.equal(geometryKeys(s).environment,base.environment)
s.room.bg='#ffffff';assert.notEqual(geometryKeys(s).environment,base.environment)
let n=0
for(const l of lenses){for(const dx of [false,true])for(const portrait of [true,false]){
 const st=initial();st.cam.lens=l.id;st.cam.mm=(l.min+l.max)/2;st.cam.dx=dx||l.dx;st.cam.portrait=portrait
 const spec=ueRenderSpec(parseState(JSON.stringify(st)),{mode:'lumen',longEdge:720})
 for(const [x,y] of [[.01,.01],[.99,.99],[.1,.5],[.5,.1]]){
  const {abc,aspect,scale}=spec.distortion,rd=Math.hypot((x-.5)*aspect,y-.5)*2*scale/Math.min(1,aspect),rat=rd?inverseRadius(rd,abc)/rd:1
  const uv=lensSourceUV(x,y,spec.distortion)
  assert(Math.abs(uv[0]-(.5+(x-.5)*rat/1.25))<1e-6);assert(Math.abs(uv[1]-(.5+(y-.5)*rat/1.25))<1e-6);n++
 }
}}
console.log(JSON.stringify({pass:true,lensSamples:n,unchangedGeometryForLightingAndCamera:true,poseChangesGeometry:true,overscan:true,mode:'contract-only'}))
