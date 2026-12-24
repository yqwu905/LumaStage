'use strict'
const { _electron: electron }=require('playwright')
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const dest=path.resolve(process.env.LUMA_TEST_DEST||'.cache/agent-e2e');fs.mkdirSync(dest,{recursive:true})
const call=(name,args,i)=>({id:'call_'+i,type:'function',function:{name,arguments:JSON.stringify(args)}})
const answer=(calls,content=null)=>({choices:[{message:{role:'assistant',content,...(calls?{tool_calls:calls}:{})},finish_reason:calls?'tool_calls':'stop'}],usage:{prompt_tokens:500,completion_tokens:100,total_tokens:600}})
let mode=process.env.LUMA_TEST_MODE||'text',step=0,records=[],awaiting=false
const server=http.createServer(async(req,res)=>{
 try{
  assert.equal(req.url,'/v1/chat/completions');assert.equal(req.headers.authorization,'Bearer local-test-only')
  let raw='';for await(const c of req)raw+=c
  const b=JSON.parse(raw);assert.equal(b.model,'test-vision-tools');assert.equal(b.tools.length,8);assert.equal(b.max_completion_tokens,3000)
  step++
  const images=b.messages.flatMap(m=>Array.isArray(m.content)?m.content.filter(c=>c.type==='image_url').map(c=>c.image_url.url):[])
  assert(images.length>=1)
  const preview=images.at(-1);assert(preview.startsWith('data:image/jpeg;base64,'))
  fs.writeFileSync(path.join(dest,mode+'-'+step+'.jpg'),Buffer.from(preview.split(',')[1],'base64'))
  const outputs=b.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content))
  records.push({mode,step,images:images.length,tools:outputs.map(o=>o.updated||o.ok||'other')})
  console.log('request',mode,step,'images',images.length,'tools',outputs.length)
  if(mode==='cancel'&&step===1){awaiting=true;req.on('close',()=>{awaiting=false});setTimeout(()=>{if(!res.destroyed)res.end(JSON.stringify(answer(undefined,'unexpected')))},25000).unref();return}
  let out
  if(mode==='text'){
   if(step===1)out=answer([call('set_actor',{pose:'turn',yaw:18},1),call('set_camera',{lens:'85-18',mm:85,f:2.8,frame:'half',orbit:{azimuth:12,elevation:8}},2),call('set_lighting',{operation:'replace',lights:[{name:'暖主光',shape:'oct',power:110,temp:4700,p:[1.25,2.25,1.2],t:[0,1.4,0],w:105},{name:'冷轮廓',shape:'strip',power:70,temp:7600,p:[-1.1,1.9,-1],t:[0,1.4,0],w:30,h:120}]},3),call('set_studio',{bg:'#333c4c',ambient:.07,ev:-.4},4)])
   else if(step===2){assert(outputs.every(o=>o.ok));assert.equal(outputs.find(o=>o.updated==='set_camera').cam.mm,85);out=answer([call('set_lighting',{operation:'upsert',lights:[{id:'L1',power:78,temp:4900}]},5)])}
   else {assert.equal(outputs.at(-1).lights[0].power,78);out=answer(undefined,'闭环检查：完成 85mm 半身构图、两灯冷暖搭配及回眸姿态。')}
  }else if(mode==='reference'){
   assert(images.length>=2)
   if(step===1)out=answer([call('estimate_reference_pose',{},1),call('set_camera',{lens:'35-18',mm:35,frame:'full'},2),call('set_lighting',{operation:'preset',preset:5},3)])
   else {const pose=outputs.find(o=>o.visibility!==undefined);assert(pose?.visibility>.5);assert(Object.keys(pose.actor.pose).length>10);assert.equal(pose.hands,2);out=answer(undefined,'已运行本机姿势估计，并使用 35mm 全身构图及窗光。')}
  }else if(mode==='failure'){
   if(step===1)out=answer([call('set_camera',{lens:'85-18',mm:85,frame:'face'},1)])
   else{res.writeHead(503,{'content-type':'application/json'});res.end(JSON.stringify({error:{message:'模拟供应商失败'}}));return}
  }
  res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(out))
 }catch(e){console.error(e);res.writeHead(500);res.end(JSON.stringify({error:{message:String(e.message)}}))}
})
async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const app=await electron.launch({executablePath:path.resolve('.cache/linux/electron'),args:['--ozone-platform=headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage',process.env.LUMA_APP_PATH||'.'],timeout:100000})
 try{
  console.log('Electron launched');const page=await app.firstWindow({timeout:120000});console.log('First window',page.url());page.setDefaultTimeout(180000)
  const bad=[];page.on('pageerror',e=>{bad.push(e.message);console.log('JS ERROR',e.message)})
  await page.locator('#loading').waitFor({state:'hidden'})
  await page.waitForFunction(()=>!document.querySelector('[data-act=ai]').disabled,{},{timeout:300000})
  console.log('App ready');assert.equal(page.url(),'lumastage://studio/index.html')
  assert(await page.evaluate(()=>typeof window.lumaAI?.complete==='function'))
  const open=async prompt=>{
   await page.evaluate(({prompt,base})=>{document.querySelector('[data-act=ai]').click();document.querySelector('#aiPrompt').value=prompt;document.querySelector('#aiBase').value=base;document.querySelector('#aiModel').value='test-vision-tools';document.querySelector('#aiKey').value='local-test-only'},{prompt,base:'http://127.0.0.1:'+server.address().port+'/v1'});console.log('AI dialog open',prompt)
  }
  const execute=async()=>{
   await page.evaluate(()=>document.querySelector('#aiRun').click())
   await page.waitForFunction(()=>!document.querySelector('#aiRun').disabled,{},{timeout:180000})
   console.log('status',await page.locator('#aiStatus').innerText(),'log',await page.locator('#aiLog').innerText())
  }
  const focal=async()=>page.evaluate(()=>{document.querySelector('[data-act="pick:cam"]').click();return document.querySelector('[data-field=lens]').value})
  if(mode==='reference'){
   await open('使用参考照片的姿态，35mm 全身');await page.setInputFiles('#aiFile','tests/pose/Rocket-yoga-06-1200px.jpg');await page.locator('#aiRef:not([hidden])').waitFor();await execute();assert.match(await page.locator('#aiStatus').innerText(),/调整完成/);await page.evaluate(()=>document.querySelector('#aiModal').scrollTop=0);await page.screenshot({path:path.join(dest,'reference-ui.png')});assert.deepEqual(bad,[]);fs.writeFileSync(path.join(dest,'summary.json'),JSON.stringify({passed:true,records,errors:bad,version:await app.evaluate(()=>process.versions.electron)},null,2));console.log('PASS reference photo local pose + render + actual IPC');return
  }
  await open('85mm 半身，暖主光与冷轮廓')
  await execute();assert.match(await page.locator('#aiStatus').innerText(),/调整完成/);assert.match(await page.locator('#aiOutcome').innerText(),/3 轮.*5 次工具调用.*3 张实际预览/)
  await page.screenshot({path:path.join(dest,'assistant-ui.png')})
  await page.evaluate(()=>document.querySelector('#aiClose').click());assert.equal(await focal(),'85-18')
  await page.evaluate(()=>document.querySelector('[data-act=undo]').click());assert.equal(await focal(),'50-18')
  // Ref image passes into the API request and the tool calls the real local pose model.
  mode='reference';step=0;await open('使用参考照片的姿态，35mm 全身')
  await page.setInputFiles('#aiFile','tests/pose/Rocket-yoga-06-1200px.jpg')
  await page.locator('#aiRef:not([hidden])').waitFor();await execute()
  assert.match(await page.locator('#aiStatus').innerText(),/调整完成/)
  await page.screenshot({path:path.join(dest,'reference-ui.png')});await page.evaluate(()=>document.querySelector('#aiClose').click())
  assert.equal(await focal(),'35-18')
  await page.locator('[data-act="pick:actor"]').first().click();assert.match(await page.locator('.confidence').innerText(),/手部 2 \/ 2/)
  // Failure after modifying scene rolls it back; no new undo item.
  mode='failure';step=0;await open('模拟网络错误');await execute()
  assert.match(await page.locator('#aiStatus').innerText(),/503.*恢复初始场景/);await page.evaluate(()=>document.querySelector('#aiClose').click());assert.equal(await focal(),'35-18')
  mode='cancel';step=0;await open('测试停止')
  await page.evaluate(()=>document.querySelector('#aiRun').click());for(let i=0;i<120&&!awaiting;i++)await page.waitForTimeout(500)
  assert(awaiting);await page.locator('#aiStop').click()
  await page.waitForFunction(()=>!document.querySelector('#aiRun').disabled,{},{timeout:40000})
  assert.match(await page.locator('#aiStatus').innerText(),/已停止.*恢复初始场景/);await page.evaluate(()=>document.querySelector('#aiClose').click());assert.equal(await focal(),'35-18')
  assert.deepEqual(bad,[]);fs.writeFileSync(path.join(dest,'summary.json'),JSON.stringify({passed:true,records,errors:bad,version:await app.evaluate(()=>process.versions.electron)},null,2))
  console.log('PASS: real Electron IPC + local HTTP mock, text/reference tools, undo, HTTP error and cancel rollback')
 }finally{await app.close();server.closeAllConnections();server.close()}
}
run().catch(e=>{console.error(e);server.closeAllConnections();server.close();process.exitCode=1})
