// Photos stay in memory. All inference URLs resolve inside the app bundle.
import {Vector3, Matrix4, Quaternion, Euler, MathUtils} from 'three'

const THRESHOLD = 0.56
const core = [
  [0, '鼻尖'], [11, '左肩'], [12, '右肩'], [13, '左肘'], [14, '右肘'],
  [15, '左腕'], [16, '右腕'], [23, '左髋'], [24, '右髋'], [25, '左膝'],
  [26, '右膝'], [27, '左踝'], [28, '右踝']
]
const connections = [[7,2,0,5,8],[11,12,24,23,11],[15,13,11],[16,14,12],
  [23,25,27,29,31,27],[24,26,28,30,32,28]]
const handConnections = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]
const finite = l => Number.isFinite(l?.x) && Number.isFinite(l?.y) && Number.isFinite(l?.z)
const score = l => finite(l) && l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1 ? MathUtils.clamp(l.visibility ?? 1, 0, 1) : 0
const asset = path => new URL('./vision/' + path, document.baseURI).href
const canvasFor = (w, h) => Object.assign(document.createElement('canvas'), {width:w, height:h})
const frame = () => new Promise(resolve => setTimeout(resolve, 12))
let filesPromise, bodyPromise, handPromise
async function detector(kind) {
  const {FilesetResolver, PoseLandmarker, HandLandmarker} = await import('@mediapipe/tasks-vision')
  const files = await (filesPromise ??= FilesetResolver.forVisionTasks(asset('wasm')))
  const body = kind === 'body'
  const type = body ? PoseLandmarker : HandLandmarker
  const create = () => type.createFromOptions(files, {
    baseOptions: {modelAssetPath: asset(body ? 'pose_landmarker_full.task' : 'hand_landmarker.task'), delegate:'CPU'},
    runningMode:'IMAGE',
    ...(body ? {numPoses:1,minPoseDetectionConfidence:.46,minPosePresenceConfidence:.48} :
      {numHands:2,minHandDetectionConfidence:.47,minHandPresenceConfidence:.50})
  })
  if (body) return bodyPromise ??= create().catch(e=>{bodyPromise = null; throw e})
  return handPromise ??= create().catch(e=>{handPromise = null; throw e})
}
async function decode(file) {
  if (!(file instanceof Blob) || !file.size) throw Error('请先选择本地照片')
  if (file.size > 64*1024*1024) throw Error('照片超过 64 MB，请先缩小尺寸')
  let source
  try {
    source = await createImageBitmap(file, {imageOrientation:'from-image'})
    const scale = Math.min(1, 2048 / Math.max(source.width,source.height))
    const photo = canvasFor(Math.max(1,Math.round(source.width*scale)), Math.max(1,Math.round(source.height*scale)))
    const ctx = photo.getContext('2d')
    ctx.fillStyle = '#777'
    ctx.fillRect(0, 0, photo.width, photo.height)
    ctx.drawImage(source, 0, 0, photo.width, photo.height)
    return photo
  } catch { throw Error('无法解码照片，请将 HEIC 或 RAW 转为 JPEG、PNG 或 WebP') }
  finally { source?.close() }
}

function detectHands(model, photo, landmarks) {
  const {width:w,height:h} = photo
  const matches = {}
  const dist = (p,q) => Math.hypot((p.x-q.x)*w,(p.y-q.y)*h)
  const shoulderWidth = dist(landmarks[11], landmarks[12])
  const bodySize = Math.max(shoulderWidth, dist(landmarks[11], landmarks[23])*.74)
  const accepted = []
  for(const [index,side] of ['left','right'].entries()) {
    const wrist=landmarks[15+index], tips = [17,19,21].map(i=>landmarks[i+index]).filter(l=>score(l)>.24)
    if(score(wrist)<.4) continue
    const center = tips.reduce((a,l)=>({x:a.x+l.x,y:a.y+l.y}),{x:wrist.x,y:wrist.y})
    center.x/=tips.length+1
    center.y/=tips.length+1
    // Second pass uses a larger crop to tolerate incorrect coarse finger estimates.
    for(const factor of [1,1.7]) {
      const size = Math.min(Math.max(w,h), factor*Math.max(68, bodySize*1.12,
        ...tips.map(p=>dist(p,wrist)*3.3)))
      const left = center.x*w-size/2, top = center.y*h-size/2
      const crop=canvasFor(448,448)
      const ctx=crop.getContext('2d')
      ctx.fillStyle='#777'
      ctx.fillRect(0,0,crop.width,crop.height)
      ctx.drawImage(photo,left,top,size,size,0,0,crop.width,crop.height)
      const result=model.detect(crop)
      let best=null
      for(const [id,points] of result.landmarks.entries()) {
        const world = result.worldLandmarks[id]
        if (world?.length!==21 || !world.every(finite)) continue
        const pts=points.map(p=>({...p,x:(p.x*size+left)/w,y:(p.y*size+top)/h}))
        if (pts.some(p=>!finite(p)) || pts.filter(p=>p.x<0||p.x>1||p.y<0||p.y>1).length>3) continue
        const span = Math.max(dist(pts[0],pts[9]), dist(pts[5],pts[17]))
        const error=dist(wrist,pts[0])
        if (span<6 || error>Math.max(span*1.12,bodySize*.19) || error>(best?.error??Infinity)) continue
        if (accepted.some(hand=>dist(hand[0],pts[0])<span*.43 && dist(hand[9],pts[9])<span*.57)) continue
        best={points:pts,world,error}
      }
      if (best) {
        matches[side]=best
        accepted.push(best.points)
        break
      }
    }
  }
  return matches
}

let busy=false
/** Run a single photo through the bundled body and hand models. */
export async function estimatePose(file,rest,onStatus=()=>{}) {
  if (busy) throw Error('正在识别上一张照片，请稍候')
  busy=true
  try {
    onStatus('正在本机解码照片…')
    const photo=await decode(file)
    onStatus('加载本地人体模型…')
    let detection
    try {
      const body=await detector('body')
      await frame()
      detection=body.detect(photo)
    } catch (e) {
      console.error('Pose Landmarker',e)
      throw Error('人体模型未能运行，请检查本机 WebGL 和 vision 资源是否完整')
    }
    const landmarks=detection.landmarks[0], worldLandmarks=detection.worldLandmarks[0]
    if (landmarks?.length!==33 || worldLandmarks?.length!==33 || !worldLandmarks.every(finite))
      throw Error('未识别到人体，请让单人主体完整入镜，并减少遮挡')
    const visible=core.filter(([i])=>score(landmarks[i])>=THRESHOLD)
    if (visible.length<4 || ![11,12,23,24].some(i=>score(landmarks[i])>=THRESHOLD))
      throw Error('可信关节太少，已保留原动作。请换一张肩部与髋部清楚的照片')
    const confidence=core.reduce((s,[i])=>s+score(landmarks[i]),0)/core.length
    const uncertain=core.filter(([i])=>score(landmarks[i])<THRESHOLD).map(([,name])=>name)
    onStatus('核对手腕与指节…')
    let handData={},handWarning=''
    try {
      const hand=await detector('hand')
      await frame()
      handData=detectHands(hand,photo,landmarks)
    } catch (e) {
      console.warn('Hand Landmarker',e)
      handWarning='手部模型未能运行。'
    }
    const hands=Object.keys(handData).length
    for (const [side,observation] of Object.entries(handData)) {
      const h=observation.world.map(world)
      if (widthRatio(h)<.41) uncertain.push(side==='left'?'左掌转向':'右掌转向')
    }
    const pose=retarget(rest,worldLandmarks,landmarks,handData,photo.width/photo.height)
    const note=handWarning+(hands===2 ? '双手已匹配。' :
      hands===1 ? (handData.left?'右手':'左手')+'指节待调整。' : '未匹配到手指，请手动调整。')+
      '可见度为主要关节均值。单图深度有歧义，请核对遮挡、转身和落脚。'
    const result={pose,confidence,uncertain,hands,note,landmarks,worldLandmarks,handData,photo}
    const canvas=canvasFor(1,1)
    drawReference(canvas,result)
    result.preview=canvas.toDataURL('image/jpeg',.90)
    return result
  } finally {busy=false}
}

/** The original decoded photo lives only in the reference result. */
export function drawReference(canvas,result,{overlay=true}={}) {
  const {photo,landmarks,handData}=result
  const factor=Math.min(1,1400/Math.max(photo.width,photo.height))
  const w=canvas.width=Math.max(1,Math.round(photo.width*factor))
  const h=canvas.height=Math.max(1,Math.round(photo.height*factor))
  const ctx=canvas.getContext('2d')
  ctx.drawImage(photo,0,0,w,h)
  if(!overlay) return
  const unit=Math.max(1,Math.min(w,h)/365)
  ctx.lineCap='round'
  ctx.lineJoin='round'
  function lines(points,chains,color,radius,withScores) {
    const used=new Set()
    ctx.save()
    ctx.shadowColor='rgba(0,0,0,.75)'
    ctx.shadowBlur=unit*2
    for(const path of chains) {
      for(let i=1;i<path.length;i++) {
        const a=points[path[i-1]], b=points[path[i]]
        if (!finite(a)||!finite(b)) continue
        const low=withScores && Math.min(score(a),score(b))<THRESHOLD
        ctx.strokeStyle=low?'#ffb24e':color
        ctx.lineWidth=unit*radius
        ctx.setLineDash(low?[unit*2,unit*3]:[])
        ctx.beginPath()
        ctx.moveTo(a.x*w,a.y*h); ctx.lineTo(b.x*w,b.y*h)
        ctx.stroke()
        used.add(a);used.add(b)
      }
    }
    ctx.setLineDash([])
    for(const p of used) {
      ctx.beginPath();ctx.arc(p.x*w,p.y*h,radius*unit*1.32,0,Math.PI*2)
      ctx.fillStyle=withScores && score(p)<THRESHOLD?'#ffb24e':'#fff'
      ctx.fill();ctx.strokeStyle='#062d34';ctx.lineWidth=unit*.49;ctx.stroke()
    }
    ctx.restore()
  }
  lines(landmarks,connections,'#52ffe5',1.96,true)
  for(const hand of Object.values(handData)) lines(hand.points,handConnections,'#f4de74',.85,false)
  return canvas
}

const V=(...xyz)=>new Vector3(...xyz)
const Q=()=>new Quaternion()
const delta=(a,b)=>a.clone().sub(b)
const mid=(a,b)=>a.clone().lerp(b,.5)
const rad=MathUtils.degToRad
const toEuler=q=>new Euler().setFromQuaternion(q,'XYZ').toArray().slice(0,3)
  .map(a=>Math.round(MathUtils.radToDeg(a)*100)/100)
const world=l=>V(l.x,-l.y,-l.z)
const capped=(q,degrees)=>Q().rotateTowards(q,rad(degrees))
function basis(across,up) {
  const x=across.clone().normalize()
  const z=V().crossVectors(x,up)
  if (z.lengthSq()<1e-9) return Q()
  const y=V().crossVectors(z.normalize(),x)
  return Q().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z))
}
function widthRatio(h) {
  const palm=delta(h[9],h[0])
  const span=delta(h[5],h[17]).projectOnPlane(palm.clone().normalize())
  return span.length()/Math.max(.001,palm.length())
}
function twistAngle(axis,a,b) {
  const p=a.clone().projectOnPlane(axis).normalize()
  const r=b.clone().projectOnPlane(axis).normalize()
  return Math.atan2(axis.dot(V().crossVectors(p,r)),MathUtils.clamp(p.dot(r),-1,1))
}
/**
 * Absolute landmark positions supply directions. The skeleton retains the avatar's
 * bind lengths. Every resulting quaternion is parent-relative in the bind basis.
 */
export function retarget(rest,worldLandmarks,landmarks,handData={},aspect=1) {
  if (!rest?.hips?.pos || !rest?.chest?.end) throw Error('人物骨架尚未就绪')
  const p=worldLandmarks.map(world)
  const reliable=(...ids)=>Math.min(...ids.map(i=>score(landmarks[i])))
  const strength=(...ids)=>MathUtils.smoothstep(reliable(...ids),.22,.64)
  const absolute={},pose={}
  function parent(name) {
    const parentName=rest[name]?.parent
    if (!parentName) return Q()
    return absolute[parentName]?.clone()??parent(parentName)
  }
  function set(name,target,weight=1,maxRotation=180) {
    if(!rest[name]) return Q()
    const par=parent(name)
    const local=par.clone().invert().multiply(target).normalize()
    const rotation=Q().slerp(capped(local,maxRotation),weight)
    absolute[name]=par.multiply(rotation)
    if (weight>0) pose[name]=toEuler(rotation)
    return absolute[name].clone()
  }
  function direction(name) {
    return delta(V(...rest[name].end),V(...rest[name].pos)).normalize()
  }
  function aim(name,target,weight,limit,pole=null,twist=0) {
    if(!rest[name]||target.lengthSq()<1e-9) return
    const par=parent(name)
    const start=direction(name).applyQuaternion(par)
    const end=target.clone().normalize()
    const desired=Q().setFromUnitVectors(start,end).multiply(par)
    if(pole && twist) {
      const angle=twistAngle(end,V(0,0,1).applyQuaternion(desired),pole)
      desired.premultiply(Q().setFromAxisAngle(end,MathUtils.clamp(angle*twist,-rad(80),rad(80))))
    }
    return set(name,desired,weight,limit)
  }

  const hipAxis=delta(p[23],p[24]),shoulderAxis=delta(p[11],p[12])
  const pelvis=mid(p[23],p[24]),neck=mid(p[11],p[12])
  const torso=delta(neck,pelvis).normalize()
  const trunkConfidence=strength(11,12,23,24)
  const chestY=V(0,1,0).lerp(torso,trunkConfidence).normalize()
  const hipY=V(0,1,0).lerp(chestY,.53).normalize()
  const hip=basis(hipAxis,hipY), chest=basis(shoulderAxis,chestY)
  const trunk=set('hips',hip,strength(23,24))
  set('spine',trunk.clone().slerp(chest,.57),strength(11,12),38)
  set('chest',chest,strength(11,12),46)

  // Estimate facing independently of the shoulders. Ears can be asymmetric
  // during a profile view, so blend their axis with the eye axis.
  const eyes=mid(p[2],p[5]),ears=mid(p[7],p[8])
  const eyeAxis=delta(p[2],p[5]).normalize()
  const earAxis=delta(p[7],p[8]).normalize().lerp(eyeAxis,.35).normalize()
  const front=delta(p[0],ears).normalize()
  const faceUp=V().crossVectors(front,earAxis).normalize()
  const upCorrection=delta(eyes,mid(p[9],p[10])).normalize()
  // Nose sits below the ears on many estimates. Use the eye-mouth vector
  // as a second, independent estimate of head pitch.
  faceUp.lerp(upCorrection,.52).normalize()
  // The separation of ear landmarks compresses on strong profiles. Bring
  // the 3D estimate toward that image-space cue only for a clear profile.
  const projected=landmarks.map(l=>V(l.x*aspect,-l.y,0))
  const earSpan=delta(projected[7],projected[8])
  const noseFromEars=delta(projected[0],mid(projected[7],projected[8]))
  const sideOffset=noseFromEars.dot(earSpan.clone().normalize())
  const profile=Math.atan2(1.58*sideOffset,Math.max(.002,earSpan.length()))
  const assist=.78*MathUtils.smoothstep(Math.abs(profile),.25,1.2)*strength(0,7,8)
  if(earAxis.x>0 && Math.sign(profile)===Math.sign(-earAxis.z)) {
    const reference=V(Math.cos(profile),earAxis.y,-Math.sin(profile))
    earAxis.lerp(reference,assist).normalize()
  }
  const face=basis(earAxis,faceUp.lerp(chestY,.32+assist*.31))
  const headQuality=MathUtils.smoothstep(Math.max(reliable(0,2,5),reliable(0,7,8)),.18,.60)
  const neckParent=parent('neck')
  set('neck',neckParent.clone().slerp(face,.42),headQuality,37)
  set('head',face,headQuality,49)

  // Reconcile the world-space and image-space predictions. Keep the depth
  // and bone length, rotate in the sensor plane only where both directions
  // are supported and the limb is not pointing nearly straight at the lens.
  function limb(a,b) {
    const dir=delta(p[b],p[a]).normalize()
    const hint=delta(projected[b],projected[a])
    const correction=Math.atan2(dir.x*hint.y-dir.y*hint.x,dir.x*hint.x+dir.y*hint.y)
    const quality=strength(a,b)*MathUtils.smoothstep(hint.length(),.012,.055)*
      MathUtils.smoothstep(Math.hypot(dir.x,dir.y),.20,.63)*
      (1-MathUtils.smoothstep(Math.abs(correction),.28,.76))
    return dir.applyAxisAngle(V(0,0,1),correction*quality*.68)
  }
  for(const [i,side] of ['left','right'].entries()) {
    const arm=side+'UpperArm',forearm=side+'LowerArm',hand=side+'Hand'
    const thigh=side+'UpperLeg',shin=side+'LowerLeg',foot=side+'Foot'
    const shoulder=11+i, elbow=13+i,wrist=15+i,hip=23+i,knee=25+i,ankle=27+i
    const upper=limb(shoulder,elbow)
    const lower=limb(elbow,wrist)
    const upLeg=limb(hip,knee)
    const lowLeg=limb(knee,ankle)
    // Only rotate around a long bone when the projected bend direction is
    // observable. Axial twist is poorly constrained for a straight limb.
    const bend=(a,b)=>MathUtils.smoothstep(V().crossVectors(a,b).length(),.15,.68)
    const lift=Math.max(0,upper.dot(chestY)+.18)
    const clavicle=side+'Shoulder'
    const clavQ=parent(clavicle).multiply(Q().setFromAxisAngle(V(0,0,1),(i===0?1:-1)*lift*.29))
    set(clavicle,clavQ,strength(shoulder,elbow),22)
    aim(arm,upper,strength(shoulder,elbow),173,lower,bend(upper,lower)*strength(elbow,wrist)*.77)
    aim(forearm,lower,strength(elbow,wrist),152)
    aim(thigh,upLeg,strength(hip,knee),140,lowLeg.clone().negate(),bend(upLeg,lowLeg)*strength(knee,ankle))
    aim(shin,lowLeg,strength(knee,ankle),150)
    const heel=29+i,toe=31+i
    if (rest[foot]) {
      const forward=delta(p[toe],p[heel]).normalize()
      // Reduce roll when an estimated foot is close to the lower support
      // plane. The short heel-to-ankle baseline is noisy in a single view.
      const lowPoint=Math.min(p[29].y,p[30].y,p[31].y,p[32].y)
      const nearGround=1-MathUtils.smoothstep(Math.min(p[heel].y,p[toe].y)-lowPoint,.055,.19)
      const planted=nearGround*(1-MathUtils.smoothstep(Math.abs(forward.y),.26,.48))
      const up=delta(p[ankle],p[heel]).normalize().lerp(V(0,1,0),.58+.42*planted)
      forward.y*=1-planted
      const sideAxis=V().crossVectors(up,forward)
      if (sideAxis.lengthSq()>.05) {
        const footUp=V().crossVectors(forward,sideAxis).normalize()
        const oriented=basis(sideAxis,footUp)
        set(foot,oriented,strength(heel,toe,ankle),87)
      }
    }
    if (!rest[hand]) continue
    if (!handData[side] || !rest[side+'Middle1'] || !rest[side+'Index1'] || !rest[side+'Pinky1']) {
      const coarse=delta(mid(p[17+i],p[19+i]),p[wrist])
      aim(hand,coarse,strength(wrist,17+i,19+i)*.86,48)
      continue
    }
    // Wrist and finger orientations are inferred from the separate 21-point
    // hand detector. It has its own origin and scale. Never add it to the body.
    const h=handData[side].world.map(world)
    const joint=n=>V(...rest[side+n].pos)
    const bindPalm=delta(joint('Middle1'),joint('Hand'))
    const bindAcross=delta(joint('Index1'),joint('Pinky1'))
    const palm=delta(h[9],h[0]),across=delta(h[5],h[17])
    // The palm's long axis is more robust than its foreshortened width.
    // Downgrade axial rotation for edge-on hands and flag it in the UI.
    const palmDir=palm.clone().normalize()
    const wristParent=parent(hand)
    const handQ=Q().setFromUnitVectors(bindPalm.normalize().applyQuaternion(wristParent),palmDir).multiply(wristParent)
    const currentAcross=bindAcross.clone().applyQuaternion(handQ)
    const observed=twistAngle(palmDir,currentAcross,across)
    const reliableWidth=MathUtils.smoothstep(widthRatio(h),.16,.58)
    const forward=V(0,0,1).applyQuaternion(chest)
    const relaxed=twistAngle(palmDir,currentAcross,forward)*.6*(1-Math.abs(palmDir.dot(chestY)))
    const roll=MathUtils.clamp(MathUtils.lerp(relaxed,observed,reliableWidth),-rad(112),rad(112))
    handQ.premultiply(Q().setFromAxisAngle(palmDir,roll))
    // Split pronation between the forearm and wrist instead of imposing
    // the entire rotation on the wrist skinning weights.
    if (absolute[forearm]) {
      const rollQ=Q().setFromAxisAngle(lower,MathUtils.clamp(roll*.65,-rad(72),rad(72)))
      set(forearm,rollQ.multiply(absolute[forearm]),1,162)
    }
    set(hand,handQ,1,87)
    for(const [finger,base] of Object.entries({Thumb:1,Index:5,Middle:9,Ring:13,Pinky:17})) {
      for(let n=1;n<=3;n++) {
        const name=side+finger+n
        const dir=delta(h[base+n],h[base+n-1])
        aim(name,dir,.95,n===1?77:100)
      }
    }
  }
  const active=Object.keys(pose).filter(n=>/UpperArm|LowerArm|UpperLeg|LowerLeg/.test(n))
  if (!active.length) throw Error('缺少可用于摆姿的四肢关节，请让手臂或双腿完整入镜')
  return pose
}

