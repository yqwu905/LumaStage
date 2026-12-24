import * as T from 'three'

export const DEFAULT_BODY = {height:168, bust:88, waist:65, hips:93}
const sides = [['left','左'], ['right','右']]
const fingers = [['Thumb','拇指'],['Index','食指'],['Middle','中指'],['Ring','无名指'],['Pinky','小指']]
export const JOINTS = Object.entries({head:'头部',neck:'颈部',chest:'胸椎',spine:'腰椎',hips:'骨盆'})
  .map(([id,label]) => ({id,label}))
for (const [side,prefix] of sides) {
  for (const [key,label] of Object.entries({Shoulder:'锁骨', UpperArm:'上臂',LowerArm:'前臂',Hand:'手腕',UpperLeg:'大腿',LowerLeg:'小腿',Foot:'脚踝', Toe:'脚趾'}))
    JOINTS.push({id:side+key,label:prefix+label})
}
for (const [side,prefix] of sides) {
  for (const [finger,label] of fingers) for(let i=1;i<=3;i++)
    JOINTS.push({id:side+finger+i,label:prefix+label+' · '+i})
}

function fingersAtRest(side,amount=1){
  const pose={},s=side==='left'?1:-1
  for(const [index,name] of ['Index','Middle','Ring','Pinky'].entries()){
    const factor=amount*(.70+.17*index)
    for(const [n,bend] of [5,16,9].entries()){
      const a=bend*factor
      pose[side+name+(n+1)]=[.40*a,-s*.38*a,-s*.84*a].map(n=>Math.round(n*10)/10)
    }
  }
  return pose
}
const neutral = {...fingersAtRest('left'),...fingersAtRest('right'),
  leftUpperArm:[7.1,-13.7,-29.4],leftLowerArm:[13.2,9.9,-12],leftHand:[7.1,16.9,2.7],rightUpperArm:[7.1,13.7,29.4],rightLowerArm:[13.2,-9.9,12],rightHand:[7.1,-16.9,-2.7],
  leftUpperLeg:[1,4,-5],rightUpperLeg:[1,-4,5],leftFoot:[-1,-2,5],rightFoot:[-1,2,-5]}
const portrait = {...neutral,
  spine:[0,10,-2],chest:[0,5,3],neck:[0,-9,0],head:[1,-9,-4],
  leftUpperArm:[33.8,-17.5,5.5],leftLowerArm:[-51.7,-38,-50.2],leftHand:[-1.9,13.3,9.9],
  rightUpperArm:[10.5,4.9,25.5],rightLowerArm:[1,19.3,0.3],rightHand:[25.3,-7.9,11.2],
  rightUpperLeg:[-5,-11,6],rightLowerLeg:[10,0,1],rightFoot:[-4,0,-7]}
export const POSES = [
  {id:'portrait',label:'微侧人像',pose:portrait},
  {id:'relaxed',label:'自然站立',pose:neutral},
  {id:'turn',label:'侧身回眸',pose:{...neutral,hips:[0,-28,0],spine:[0,-8,0],chest:[0,-5,0],neck:[0,13,0],head:[-2,27,4]}},
  {id:'wave',label:'抬手致意',pose:{...portrait,...fingersAtRest('left',.16),leftUpperArm:[-21,15,15.5],leftLowerArm:[-57.9,-42.2,17.7],leftHand:[-18.5,3.3,30.8],head:[2,-12,8]}},
  {id:'reach',label:'双臂舒展',pose:{...neutral,leftShoulder:[0,-4,14],rightShoulder:[0,4,-14],
    leftUpperArm:[0,8,53],rightUpperArm:[0,-8,-53],leftLowerArm:[12,20,-4],rightLowerArm:[12,-20,4],head:[-15,21,0]}},
  {id:'sit',label:'坐姿',pose:{...neutral,spine:[10,0,0],chest:[-4,0,0],head:[-6,-14,0],
    leftUpperLeg:[-88,0,-6],rightUpperLeg:[-88,0,6],leftLowerLeg:[95,0,0],rightLowerLeg:[95,0,0],
    leftFoot:[-7,0,6],rightFoot:[-7,0,-6],
    leftUpperArm:[-13,-14.6,-36.2],leftLowerArm:[20.7,-39.5,43.7],leftHand:[20.7,-0.8,25.9],rightUpperArm:[-13,14.6,36.2],rightLowerArm:[20.7,39.5,-43.7],rightHand:[20.7,0.8,-25.9]}},
  {id:'rest',label:'绑定姿势 · A',pose:{}}
]

const asset = file => new URL('./avatar/'+file, document.baseURI).href
const get = async (file,binary=false) => {
  const r = await fetch(asset(file))
  if (!r.ok) throw new Error('人物资源加载失败 '+file)
  return binary ? r.arrayBuffer() : r.json()
}
const loader = new T.TextureLoader()
async function texture(name) {
  const map = await loader.loadAsync(asset(name+'.webp'))
  if (name!=='normal') map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}
async function material(name) {
  const [map,normalMap] = await Promise.all([texture(name),name==='suit'?texture('normal'):null])
  const props={
    skin:{roughness:.57},
    suit:{roughness:.8,normalMap,normalScale:new T.Vector2(.62,.62),side:T.DoubleSide},
    shoes:{roughness:.73,side:T.DoubleSide},
    hair:{color:0xcabcd1,roughness:.58,side:T.DoubleSide,alphaTest:.28},
    eyes:{roughness:.24,alphaTest:.18},
    lashes:{side:T.DoubleSide,alphaTest:.03,roughness:.82,transparent:true,opacity:.69,depthWrite:false,forceSinglePass:true},
    brows:{side:T.DoubleSide,alphaTest:.025,transparent:true,depthWrite:false,roughness:.82,opacity:.84,forceSinglePass:true},
  }
  const mat=new T.MeshStandardMaterial({name,map,...props[name]})
  if(name==='suit'){
    // The shirt and leggings use one atlas. Neutralize the blue dye above
    // the waistband while keeping the cloth weave, seams and normal map.
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying float shirt;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nshirt=step(1.05,position.y);')
      shader.fragmentShader='varying float shirt;\n'+shader.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\nif(shirt>.5){float cloth=diffuseColor.r>diffuseColor.b?diffuseColor.r*.51:diffuseColor.b*1.58;diffuseColor.rgb=vec3(.96,.957,.91)*min(.85,cloth);}')
    }
  }
  return mat
}

const smooth = T.MathUtils.smoothstep
const limited = (cm,base,scale) => T.MathUtils.clamp(cm/(base*scale),.72,1.32)-1
// Smooth radial deformation calibrated against the convex hull of horizontal
// body sections. Deform the garment and skin in the same rest space.
function shaper(geometry,boneNames) {
  const pos=geometry.attributes.position, norm=geometry.attributes.normal
  const xyz=pos.array.slice(), baseline=norm.array.slice()
  const {skinWeight,skinIndex}=geometry.attributes
  const torso=new Float32Array(pos.count)
  for(let i=0;i<torso.length;i++) for(let j=i*4;j<i*4+4;j++){
    if(/^(hips|spine|chest)$|UpperLeg/.test(boneNames[skinIndex.array[j]]))
      torso[i]+=skinWeight.array[j]
  }
  return ({height,bust,waist,hips})=>{
    const scale=height/168
    const B=limited(bust,89.5,scale),W=limited(waist,66.6,scale),H=limited(hips,97.2,scale)
    const size=(y,limit) => {
      const BW=smooth(y,1.075,1.225), WH=smooth(y,.825,1.075)
      return 1+limit*(H*(1-WH)*smooth(y,.59,.825)+W*WH*(1-BW)+B*BW*(1-smooth(y,1.225,1.37)))
    }
    for (let i=0;i<xyz.length;i+=3){
      const x=xyz[i], y=xyz[i+1], z=xyz[i+2]-.035
      const limit=torso[i/3]
      if(y<.59||y>1.37||!limit)continue
      const factor=size(y,limit)
      pos.array[i]=x*factor
      pos.array[i+2]=.035+z*factor
      // Inverse transpose of the local deformation gradient.
      const dy=(size(y+.001,limit)-size(y-.001,limit))*500
      const nz=baseline[i+2]/factor
      const nx=baseline[i]/factor
      const ny=baseline[i+1]-dy*(x*nx+z*nz)
      const len=Math.hypot(nx,ny,nz)||1
      norm.setXYZ(i/3,nx/len,ny/len,nz/len)
    }
    pos.needsUpdate=norm.needsUpdate=true
  }
}

// Minimum posed Y after four-weight skinning. Evaluate in character space so
// deliberate offsets on root (e.g. a raised platform) are always preserved.
function floorLevel(meshes, skeleton, group) {
  group.updateWorldMatrix(true,true)
  const inverse=new T.Matrix4().copy(group.matrixWorld).invert()
  const rows=skeleton.bones.map((bone,i)=>new T.Matrix4().multiplyMatrices(inverse,bone.matrixWorld)
    .multiply(skeleton.boneInverses[i]).elements)
  let lowest=Infinity
  for(const mesh of meshes){
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes
    const v=position.array, j=skinIndex.array, w=skinWeight.array
    for(let i=0,k=0;i<v.length;i+=3,k+=4){
      const x=v[i],y=v[i+1],z=v[i+2]
      let h=0
      for(let n=k;n<k+4 && w[n];n++){
        const row=rows[j[n]]
        h+=w[n]*(x*row[1]+y*row[5]+z*row[9]+row[13])
      }
      if(h<lowest)lowest=h
    }
  }
  return lowest
}

export async function createModel(){
  const [rest,manifest,buffer]=await Promise.all([get('rest.json'),get('figure.json'),get('figure.bin',true)])
  const root=new T.Group(),figure=new T.Group()
  root.name='模特'
  root.add(figure)
  const entries=Object.entries(rest)
  const bones=Object.fromEntries(entries.map(([name])=>[name,new T.Bone()]))
  for(const [name,{parent,pos}] of entries){
    const bone=bones[name]
    bone.name=name
    bone.position.fromArray(pos)
    if(parent)bone.position.sub(new T.Vector3().fromArray(rest[parent].pos))
    ;(parent?bones[parent]:figure).add(bone)
  }
  root.updateMatrixWorld(true)
  const skeleton=new T.Skeleton(Object.values(bones))
  const materials=await Promise.all(manifest.parts.map(part=>material(part.name)))
  let offset=0
  function read(Type,count,dim){
    const array=new Type(buffer,offset,count*dim)
    offset+=array.byteLength
    return new T.BufferAttribute(array,dim)
  }
  const meshes=[], shapes=[]
  for(const [i,{name,count,triangles}] of manifest.parts.entries()){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',read(Float32Array,count,3))
    geometry.setAttribute('normal',read(Float32Array,count,3))
    geometry.setAttribute('uv',read(Float32Array,count,2))
    geometry.setAttribute('skinIndex',read(Uint8Array,count,4))
    geometry.setAttribute('skinWeight',read(Float32Array,count,4))
    geometry.setIndex(read(Uint32Array,triangles*3,1))
    const mesh=new T.SkinnedMesh(geometry,materials[i])
    mesh.name=name
    mesh.frustumCulled=false
    mesh.castShadow=!['brows','lashes'].includes(name)
    mesh.receiveShadow=true
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),3)
    figure.add(mesh)
    mesh.bind(skeleton,new T.Matrix4())
    meshes.push(mesh)
    if(['skin','suit'].includes(name)) shapes.push(shaper(geometry,Object.keys(rest)))
  }
  if(offset!==buffer.byteLength)throw Error('人物数据与描述文件不匹配')
  let lastBody='',lastPose=''
  function apply({pose={},height=168,bust=88,waist=65,hips=93}={}){
    const body={height,bust,waist,hips}
    const signature=JSON.stringify(body), angles=JSON.stringify(pose)
    if(lastBody===signature && lastPose===angles)return
    if(lastBody!==signature) {
      figure.scale.setScalar(height/168)
      for(const update of shapes)update(body)
    }
    for (const [key,bone] of Object.entries(bones)){
      const [x,y,z]=pose[key]||[0,0,0]
      bone.rotation.set(x*Math.PI/180,y*Math.PI/180,z*Math.PI/180,'XYZ')
    }
    figure.position.y=-floorLevel(meshes,skeleton,figure)*height/168
    // SkinnedMesh updates its inverse bind transform in updateMatrixWorld.
    root.updateMatrixWorld(true)
    lastBody=signature
    lastPose=angles
  }
  apply({pose:POSES[0].pose})
  return {root,bones,rest,apply,meshes,skeleton}
}

