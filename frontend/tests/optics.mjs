import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  lenses, getLens, fov, sensor, radial, inverseRadius, minFstop, maxFstop, profile, parseLens
} from '../src/optics.js'
const official = lenses.filter(l => !l.tc)
assert.equal(official.length, 50)
assert.equal(official.filter(l=>l.dx).length, 7)
assert.equal(official.filter(l=>l.cal).length, 37)
assert.equal(official.reduce((sum,l)=>sum+(l.cal?.length||0),0), 131)
assert.equal(lenses.filter(l=>l.tc).length, 3)
assert.equal(new Set(lenses.map(l=>l.id)).size, lenses.length)
assert.deepEqual(lenses.filter(l=>l.tc).map(l=>[l.min,l.max,l.a0,l.stop0]),
  [[560,560,4,32],[840,840,5.6,45],[168,420,4,32]])
assert.deepEqual(sensor(), [36,24])
assert.deepEqual(sensor(true,true), [15.7,23.5])
const near = (a, b, tol=1e-10) => assert.ok(Math.abs(a - b) <= tol, a + ' != ' + b)
near(fov(12,24), 90)
near(fov(50,36), 39.597752709049864)
assert.ok(fov(50,15.7) < fov(50,24))
assert.equal(getLens('24-70-28').cal[0][1], .03963)
assert.equal(getLens('24-70-28-ii').cal[0][1], .015)
assert.equal(getLens('40-2-se').cal, null)
assert.equal(getLens('70-200-28-ii').cal, null)
assert.equal(getLens('58-095').a0, .95)
assert.equal(profile(getLens('dx-12-28-35'), 12, 'auto', null, false).calibrated, false)
assert.equal(profile(getLens('35-12'), 35).label, '无标定参数，仅理想投影')
assert.deepEqual(profile(getLens('14-30-4'),14,'off').abc, [0,0,0])
assert.deepEqual(profile(getLens('14-30-4'),14,'manual',[0,-1,0]).abc, [0,0,0])
assert.deepEqual(profile(getLens('14-30-4'),14,'manual',[0,.01,0]).abc, [0,.01,0])
assert.ok(radial(1.8,profile(getLens('14-30-4'),14).abc)<1.8)
assert.ok(radial(1.8,profile(getLens('14-30-4'),30).abc)>1.8)
near(profile(getLens('14-30-4'),14,'auto',null,true).scale, 15.7 / 24)
near(profile(getLens('dx-12-28-35'),12).scale, 1.531 * 15.7 / 24)
const db = JSON.parse(readFileSync(new URL('../public/licenses/Lensfun-Nikon-Z.json',import.meta.url)))
let shots = 0, worst = 0, max = 0
for(const l of lenses) {
  assert.equal(getLens(l.id),l)
  assert.ok(l.min>0 && l.min<=l.max)
  assert.ok(l.a0>0 && l.a0<=l.stop0 && l.a1>0 && l.a1<=l.stop1)
  assert.equal(minFstop(l,l.min),l.a0)
  assert.equal(minFstop(l,l.max),l.a1)
  assert.equal(maxFstop(l,l.min),l.stop0)
  assert.equal(maxFstop(l,l.max),l.stop1)
  if (!l.cal) {
    assert.deepEqual(profile(l,(l.min+l.max)/2).abc,[0,0,0])
    continue
  }
  assert.deepEqual(l.cal,db[l.name.replace('NIKKOR','Nikkor')].cal)
  assert.equal(l.cal[0][0],l.min)
  assert.equal(l.cal.at(-1)[0],l.max)
  for (const [mm,...abc] of l.cal) {
    const p = profile(l,mm)
    assert.equal(p.exact,true)
    assert.deepEqual(p.abc,abc)
    near(radial(1,abc),1)
  }
  for (const dx of l.dx ? [true] : [false,true]){
    for (let i=0;i<=100;i++){
      const mm = l.min + (l.max - l.min) * i / 100
      const {abc, scale, calibrated} = profile(l,mm,'auto',null,dx)
      assert.ok(calibrated, l.name + ' at ' + mm + 'mm')
      const [w,h] = sensor(dx)
      const edge = Math.hypot(w,h) / h * scale
      for(let k=1;k<=100;k++){
        const rd = edge * k / 100
        const ru = inverseRadius(rd,abc)
        max = Math.max(max,ru/rd)
        worst = Math.max(worst, Math.abs(radial(ru, abc) - rd)); shots++
      }
    }
  }
}
assert.ok(max < 1.25 && worst < 1e-10)
const example = {name:'测试焦段',min:24,max:70,a0:2.8,cal:[[60,0,.002,0],[30,0,-.003,0]]}
const lens = parseLens(JSON.stringify(example))
assert.equal(profile(lens,24).calibrated,false)
assert.equal(profile(lens,30).exact,true)
assert.equal(profile(lens,45).exact,false)
near(profile(lens,45).abc[1],(60*.002-30*.003)/90)
assert.deepEqual(parseLens(lens), lens)
for(const bad of [null, 'n/a', {}, {min:0}, {max:23}, {name:'<img>'},{a1:0},{cal:[[]]},
 {model:'acm'},{cal:[[35,0,NaN,0]]},{cal:[[35,0,0,0],[35,0,0,0]]}]) {
  if (bad && typeof bad==='object' && Object.keys(bad).length) assert.throws(()=>parseLens({...example,...bad}))
  else assert.throws(()=>parseLens(bad))
}
console.log({models:official.length, calibrated:37, samples:131, shots, maxInverseScale:max, worstResidual:worst})
