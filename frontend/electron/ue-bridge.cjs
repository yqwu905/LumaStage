'use strict'
// No listening port, no browser permissions, no remote paths. The engine runs
// under the same user, with an isolated per-process exchange directory.
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawn}=require('node:child_process')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const MAX=256*1024*1024
function glb(input){
 const b=Buffer.from(input instanceof ArrayBuffer?new Uint8Array(input):input)
 if(b.length<20||b.length>MAX||b.readUInt32LE(0)!==0x46546c67||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('UE 模型数据无效')
 return b
}
function finiteArray(x,n,lo=-10000,hi=10000){return Array.isArray(x)&&x.length===n&&x.every(v=>Number.isFinite(v)&&v>=lo&&v<=hi)}
function checkSpec(s){
 const fail=()=>{throw Error('UE 渲染参数错误')}
 const num=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi
 if(!s||s.version!==1||!['lumen','path','forward','compatibility'].includes(s.mode)||!Number.isInteger(s.samples)||!num(s.samples,1,256))fail()
 const c=s.camera,o=s.output,r=s.room
 if(!c||!finiteArray(c.p,3,-100,100)||!finiteArray(c.t,3,-100,100)||Math.hypot(...c.p.map((v,i)=>v-c.t[i]))<.001||!num(c.roll,-360,360)||!num(c.mm,1,5000)||!num(c.aperture,.1,200)||!num(c.focusM,.001,500)||!num(c.filmbackWidth,1,100)||!num(c.filmbackHeight,1,100))fail()
 if(!o||![o.width,o.height,o.rawWidth,o.rawHeight].every(v=>Number.isInteger(v)&&num(v,100,3750))||o.overscan!==1.25||o.rawWidth!==Math.ceil(o.width*1.25)||o.rawHeight!==Math.ceil(o.height*1.25))fail()
 if(!r||!num(r.ambient,0,5)||!num(r.ev,-8,8)||!/^#[0-9a-f]{6}$/i.test(r.bg))fail()
 if(!Array.isArray(s.lights)||s.lights.length>5)fail()
 for(const l of s.lights)if(!l||!/^L[1-9][0-9]?$/.test(l.id)||!finiteArray(l.p,3,-100,100)||!finiteArray(l.t,3,-100,100)||!num(l.roll,-360,360)||!num(l.power,0,2000)||!num(l.temp,1000,16000)||!num(l.w,1,400)||!num(l.h,1,400)||!num(l.transmission,0,1)||!num(l.beam,1,89)||!['oct','rect','square','strip','umbrella','dish','bounce','bare'].includes(l.shape)||typeof l.grid!=='boolean')fail()
 return structuredClone(s)
}
async function atomic(file,data){const tmp=file+'.tmp';await fs.writeFile(tmp,data);await fs.rename(tmp,file)}
class FileRenderBridge{
 constructor({executable,args=[],timeout=300000,runtime='unreal',spawnImpl=spawn}={}){
  this.exe=executable;this.args=args;this.timeout=timeout;this.expectedRuntime=runtime;this.spawn=spawnImpl;this.child=null;this.root=null;this.current=null;this.dead=false;this.mode=null
 }
 async status(){let available=false;try{available=!!this.exe&&path.isAbsolute(this.exe)&&(await fs.stat(this.exe)).isFile()}catch{}return {available,running:!!this.child&&!this.dead}}
 async start(mode){
  if(this.child&&!this.dead&&(this.expectedRuntime!=='godot'||this.mode===mode))return
  if(this.child)await this.stopProcess()
  if(!(await this.status()).available)throw Error('渲染后端尚未安装，请先安装对应引擎版本')
  if(this.root)await fs.rm(this.root,{recursive:true,force:true})
  this.root=await fs.mkdtemp(path.join(os.tmpdir(),'LumaStageUE-'))
  await fs.mkdir(path.join(this.root,'jobs'));await fs.mkdir(path.join(this.root,'assets'))
  this.dead=false;this.mode=mode;
  const cli=this.expectedRuntime==='godot'?['--rendering-method',mode==='forward'?'forward_plus':'gl_compatibility','--resolution','400x300','--position','0,0','--','--bridge-dir='+this.root]:['-LumaBridgeDir='+this.root,'-windowed','-ResX=640','-ResY=960','-NoSplash','-NoScreenMessages','-nosound']
  const p=this.spawn(this.exe,[...this.args,...cli],{windowsHide:false,stdio:'ignore'})
  this.child=p;p.once('error',()=>{if(this.child===p)this.dead=true});p.once('exit',()=>{if(this.child===p)this.dead=true})
 }
 async putAsset(input){
  const bytes=glb(input),hash=crypto.createHash('sha256').update(bytes).digest('hex'),file=path.join(this.root,'assets',hash+'.glb')
  try{if((await fs.stat(file)).size===bytes.length)return hash}catch{}
  await atomic(file,bytes);return hash
 }
 async render(spec,assets){
  if(this.current)throw Error('UE 正在渲染')
  const s=checkSpec(spec);if(this.expectedRuntime==='godot'&&!['forward','compatibility'].includes(s.mode))throw Error('Godot 渲染模式无效');if(this.expectedRuntime==='unreal'&&!['lumen','path'].includes(s.mode))throw Error('UE 渲染模式无效');const task={cancelled:false,id:crypto.randomUUID()};this.current=task
  let job
  try{
   await this.start(s.mode);if(task.cancelled)throw Error('UE 渲染已取消')
   job=path.join(this.root,'jobs',task.id);await fs.mkdir(job)
   const avatar=await this.putAsset(assets?.avatar),environment=await this.putAsset(assets?.environment)
   await atomic(path.join(job,'request.json'),JSON.stringify({...s,id:task.id,assets:{avatar,environment}}))
   await atomic(path.join(job,'ready'),'1')
   const begin=Date.now()
   let result
   while(Date.now()-begin<this.timeout){
    if(task.cancelled)throw Error('UE 渲染已取消')
    if(this.dead)throw Error('UE 渲染进程已退出')
    try{result=JSON.parse(await fs.readFile(path.join(job,'result.json'),'utf8'));break}catch(e){if(e.code!=='ENOENT')throw Error('UE 无效回执')}
    await sleep(100)
   }
   if(!result)throw Error('UE 渲染超时')
   if(result.id!==task.id)throw Error('UE 回执任务 ID 不一致')
   if(result.ok!==true)throw Error(String(result.error||'UE 渲染失败').slice(0,500))
   if(result.runtime!==this.expectedRuntime||result.mode!==s.mode||typeof result.engineVersion!=='string')throw Error('UE 回执未确认请求的渲染模式')
   const file=path.join(job,'render.png'),info=await fs.stat(file)
   if(info.size<24||info.size>100*1024*1024)throw Error('UE 输出图片异常')
   const pixels=await fs.readFile(file)
   if(!pixels.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||pixels.readUInt32BE(16)!==s.output.rawWidth||pixels.readUInt32BE(20)!==s.output.rawHeight)throw Error('UE 实际输出分辨率与请求不一致')
   for(const f of await fs.readdir(path.join(this.root,'assets')))if(![avatar+'.glb',environment+'.glb'].includes(f))await fs.rm(path.join(this.root,'assets',f),{force:true})
   return {bytes:new Uint8Array(pixels),receipt:result}
  }catch(e){
   // An ambiguous timeout/cancel must not leave a previous renderer running.
   await this.stopProcess();throw e
  }finally{if(job)await fs.rm(job,{recursive:true,force:true}).catch(()=>{});if(this.current===task)this.current=null}
 }
 async stopProcess(){const p=this.child;this.child=null;this.dead=true;if(p&&!p.killed){p.kill();await Promise.race([new Promise(r=>p.once('exit',r)),sleep(3000)])}}
 async cancel(){if(this.current)this.current.cancelled=true;await this.stopProcess()}
 async close(){await this.cancel();if(this.root)await fs.rm(this.root,{recursive:true,force:true}).catch(()=>{});this.root=null}
}
module.exports={FileRenderBridge,checkSpec,glb}
