import assert from 'node:assert/strict'
import {initial} from '../src/state.js'
import {applyTool,TOOLS} from '../src/agent-tools.js'
import {runAgent} from '../src/agent.js'
import {createRequire} from 'node:module'
import http from 'node:http'
const require=createRequire(import.meta.url),{complete,endpointOf}=require('../electron/ai-api.cjs')
const base=initial()
let s=applyTool(base,'set_actor',{pose:'turn',yaw:25,joints:[{id:'leftIndex2',xyz:[3,4,5]}]}).state
assert.equal(base.actor.yaw,0);assert.equal(s.actor.yaw,25);assert.deepEqual(s.actor.pose.leftIndex2,[3,4,5])
s=applyTool(s,'set_camera',{lens:'85-18',mm:85,f:2,frame:'half',orbit:{azimuth:12,elevation:8}}).state
assert.equal(s.cam.mm,85);assert.equal(s.cam.f,2);assert(s.cam.p[1]>s.cam.t[1])
s=applyTool(s,'set_lighting',{operation:'replace',lights:[{name:'主光',shape:'oct',p:[1.6,2.1,1],t:[0,1.5,0],power:112,temp:4700,w:100},{name:'轮廓光',shape:'strip',p:[-1,2,-1],power:60,temp:7100,w:30,h:110}]}).state
assert.equal(s.lights.length,2);assert.equal(s.lights[0].w,s.lights[0].h)
s=applyTool(s,'set_studio',{ambient:.08,ev:-.7,bg:'#32333c'}).state
assert.equal(s.room.ev,-.7)
let rejects=0
for(const [name,args]of [['set_actor',{joints:[{id:'__proto__',xyz:[0,0,0]}]}],['set_camera',{lens:'85-18',mm:33}],['set_camera',{p:[0,1,0],t:[0,1,0]}],['set_camera',{p:[0,-1,0]}],['set_lighting',{operation:'replace',lights:[{power:-1}]}],['set_lighting',{operation:'upsert',lights:[{id:'L999',power:22}]}],['set_studio',{bg:'<script>'}],['set_actor',JSON.parse('{"__proto__":{"x":1}}')],['shell',{}]]){
 assert.throws(()=>applyTool(s,name,args));rejects++
}
assert.equal({}.x,undefined)
const call=(name,args,i)=>({id:'id'+i,type:'function',function:{name,arguments:JSON.stringify(args)}})
const answer=(calls,content=null)=>({choices:[{message:{content,tool_calls:calls},finish_reason:calls?'tool_calls':'stop'}],usage:{prompt_tokens:100,completion_tokens:50,total_tokens:150}})
const img='data:image/jpeg;base64,fixture';let step=0,rendered=0,modelState
const out=await runAgent({prompt:'摄影',reference:img,initialState:base,config:{},maxRounds:4,render:async()=>{rendered++;return img},onState:x=>modelState=x,
 estimate:async s=>({state:applyTool(s,'set_actor',{pose:'reach'}).state,result:{ok:true,hands:2}}),
 transport:async(_,b)=>{
  assert(b.messages.some(m=>Array.isArray(m.content)&&m.content.some(x=>x.type==='image_url')))
  assert.equal(b.tools.length,8)
  step++
  if(step===1)return answer([call('estimate_reference_pose',{},1),call('set_camera',{lens:'85-18',mm:85,frame:'half'},2),call('set_lighting',{operation:'upsert',lights:[{id:'L1',power:10}]},3)])
  if(step===2){assert(b.messages.some(m=>m.role==='tool'&&m.tool_call_id==='id1'));assert.equal(b.messages.at(-1).content[1].image_url.url,img);return answer([call('set_lighting',{operation:'upsert',lights:[{id:'L1',power:40}]},4),call('set_studio',{ev:99},5)])}
  return answer(undefined,'完成')
 }})
assert.equal(out.complete,true);assert.equal(out.toolCount,5);assert.equal(rendered,3);assert.equal(out.failures,1);assert.equal(modelState.cam.mm,85);assert.equal(modelState.lights[0].power,40);assert.equal(out.usage.total,450)
assert.equal(endpointOf('https://api.openai.com/v1/'),'https://api.openai.com/v1/chat/completions')
assert.equal(endpointOf('https://example.com/v1/chat/completions'),'https://example.com/v1/chat/completions')
for(const b of ['http://example.com','file:///tmp','https://user:pw@host/v1','https://example.com/v1?key=abc'])assert.throws(()=>endpointOf(b))
let reqs=0
const server=http.createServer(async(req,res)=>{
 reqs++; const data=JSON.parse(await new Promise(resolve=>{let body='';req.on('data',x=>body+=x);req.on('end',()=>resolve(body))}))
 assert.equal(req.url,'/v1/chat/completions');assert.equal(req.headers.authorization,'Bearer not-a-real-key');assert.equal(data.stream,false);assert.equal(data.max_completion_tokens,2048);assert.equal(data.model,'mock-model')
 res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(answer(undefined,'ok')))
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
try{
 const r=await complete({base:'http://127.0.0.1:'+server.address().port+'/v1',model:'mock-model',key:'not-a-real-key'},{messages:[{role:'user',content:'hello'}],tools:TOOLS})
 assert.equal(r.choices[0].message.content,'ok');assert.equal(reqs,1)
}finally{server.close()}
const c=new AbortController();c.abort()
await assert.rejects(runAgent({prompt:'stop',initialState:base,config:{},transport:()=>assert.fail('unexpected request'),render:()=>assert.fail('unexpected render'),signal:c.signal}))
console.log(JSON.stringify({passed:true,rejectedBadActions:rejects,toolCalls:out.toolCount,actualPreviewCallbacks:rendered,rounds:out.rounds,transportRequests:reqs,usage:out.usage}))
