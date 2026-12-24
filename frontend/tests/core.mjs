import {strict as assert} from 'node:assert'
import * as T from 'three'
import {initial,parseState,presets,setPreset,addProp,constrain,lensOf,shapes,objects} from '../src/state.js'
import {kelvin,sample,fixture,updateLight} from '../src/fixtures.js'
import {parseLens,lenses,profile,fov,sensor} from '../src/optics.js'
import {JOINTS,POSES} from '../src/model.js'
const state=initial()
const roundTrip=s=>assert.deepEqual(parseState(JSON.stringify(s)),s)
roundTrip(state)
for(let i=0;i<presets.length;i++){setPreset(state,i);roundTrip(state)}
for(const p of POSES){state.actor.pose=p.pose;roundTrip(state)}
for(const t of ['card','stool','round','block']){addProp(state,t);roundTrip(state)}
for(const l of lenses){
 state.cam.lens=l.id
 constrain(state.cam)
 assert.ok(state.cam.mm>=l.min&&state.cam.mm<=l.max)
 assert.ok(state.cam.f>=l.a0)
 roundTrip(state)
}
state.cam.lens='custom'
state.cam.custom=parseLens({name:'自定义 35mm',min:35,a0:2})
constrain(state.cam);roundTrip(state)
assert(!profile(lensOf(state.cam),35).calibrated)
assert.throws(()=>parseState('{"format":1}'))
assert.throws(()=>parseState(JSON.stringify({...state,lights:Array(6).fill(state.lights[0])})))
assert.throws(()=>parseState(JSON.stringify({...state,props:[...state.props,state.props[0]]})))
assert.equal(JOINTS.length,51)
assert.ok(kelvin(3200).b<kelvin(9000).b)
assert.ok(fov(85)<fov(50))
assert.ok(fov(50,sensor(true)[1])<fov(50,sensor(false)[1]))
for(const shape of Object.keys(shapes)){
 const points=Array.from({length:64},(_,i)=>sample({shape},i))
 assert(points.flat().every(x=>Number.isFinite(x)&&Math.abs(x)<=.5))
 assert.deepEqual(points[0],[0,0])
 assert.ok(new Set(points.map(JSON.stringify)).size>=63)
}
// Non-origin fixture: its emitter plane must face its actual world target.
const lamp=initial().lights[0]
const q=fixture(lamp,false),axis=new T.Vector3(0,0,1).applyQuaternion(q.head.quaternion)
const expected=new T.Vector3(...lamp.t).sub(new T.Vector3(...lamp.p)).normalize()
assert(axis.dot(expected)>1-1e-9)
const spot=new T.SpotLight()
for(let n=1;n<12;n++){
 updateLight(spot,lamp,q.head,n,0)
 const offset=spot.position.clone().sub(new T.Vector3(...lamp.p))
 assert(Math.abs(offset.dot(expected))<1e-7,'light origin sampling must lie in emitter plane')
}
console.log('PASS fixture world-space aim and area sampling plane')
console.log('PASS scene round trips + invalid data rejection, presets, lenses, custom, 51 joints, 8 light sampler shapes')

