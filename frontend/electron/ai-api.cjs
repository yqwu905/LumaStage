'use strict'
// Narrow, user-configured Chat Completions transport; no filesystem, arbitrary
// headers, redirects, or shell access. Never writes prompts/images/keys to disk.
function endpointOf(base){
 if(typeof base!=='string'||base.length>512)throw Error('API Base URL 无效')
 const u=new URL(base.trim())
 if(u.username||u.password||u.hash||u.search)throw Error('Base URL 不得包含凭证、查询或片段')
 if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('远程 API 必须 HTTPS（仅本机测试允许 HTTP）')
 u.pathname=u.pathname.replace(/\/+$/,'')
 if(!u.pathname.endsWith('/chat/completions'))u.pathname+='/chat/completions'
 return u.href
}
async function complete(config,body,signal){
 if(!config||typeof config!=='object'||!body||typeof body!=='object')throw Error('请求无效')
 const url=endpointOf(config.base)
 const key=config.key||''
 if(typeof key!=='string'||key.length>4096||/[\r\n]/.test(key))throw Error('API Key 无效')
 if(typeof config.model!=='string'||!config.model.trim()||config.model.length>160)throw Error('请填写模型 ID')
 if(!Array.isArray(body.messages)||body.messages.length>200||!Array.isArray(body.tools)||body.tools.length>12)throw Error('请求格式无效')
 const request={model:config.model.trim(),messages:body.messages,tools:body.tools,tool_choice:'auto',stream:false}
 request[config.tokenField==='max_tokens'?'max_tokens':'max_completion_tokens']=Math.min(5000,Math.max(512,Number(config.maxTokens)||2048))
 const data=JSON.stringify(request)
 if(Buffer.byteLength(data)>10*1024*1024)throw Error('AI 请求过大')
 const headers={'Content-Type':'application/json','Accept':'application/json'}
 if(key)headers.Authorization='Bearer '+key
 let response
 try{
  response=await fetch(url,{method:'POST',headers,body:data,redirect:'error',signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(120000)])})
  const chunks=[];let size=0
  for await(const chunk of response.body){size+=chunk.length;if(size>2*1024*1024)throw Error('API 响应过大');chunks.push(chunk)}
  const raw=Buffer.concat(chunks).toString('utf8')
  let parsed
  try{parsed=JSON.parse(raw)}catch{throw Error('API 返回的不是 JSON（HTTP '+response.status+'）')}
  if(!response.ok){let detail=String(parsed?.error?.message||'').slice(0,450);if(key)detail=detail.split(key).join('[已隐藏]');throw Error('API HTTP '+response.status+(detail?'：'+detail:''))}
  if(!parsed?.choices?.[0]?.message)throw Error('API 缺少 choices[0].message')
  return parsed
 }catch(error){
  if(signal?.aborted)throw Error('已停止 AI 请求')
  if(error.name==='TimeoutError')throw Error('API 等待超时（120 秒）')
  if(error instanceof TypeError)throw Error('连接 API 失败，请检查 URL、网络和 TLS（不跟随重定向）')
  throw error
 }
}
module.exports={endpointOf,complete}
