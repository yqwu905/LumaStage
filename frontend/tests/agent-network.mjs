import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import http from 'node:http'
const {complete}=createRequire(import.meta.url)('../electron/ai-api.cjs')
let reached=0,receivedDelay
const delayStart=new Promise(resolve=>receivedDelay=resolve)
const server=http.createServer(async (req,res)=>{
 let raw='';for await(const c of req)raw+=c
 assert.equal(req.headers.authorization,'Bearer mock-secret')
 assert(!raw.includes('mock-secret'));const body=JSON.parse(raw)
 if(req.url.startsWith('/ok')){assert.equal(body.max_tokens,1500);assert(!('max_completion_tokens'in body));res.end(JSON.stringify({choices:[{message:{content:'ok'}}]}))}
 else if(req.url.startsWith('/error')){res.writeHead(503);res.end(JSON.stringify({error:{message:'provider mock-secret failed'}}))}
 else if(req.url.startsWith('/redirect')){res.writeHead(302,{location:'/leak/chat/completions'});res.end()}
 else if(req.url.startsWith('/leak')){reached++;res.end('{}')}
 else if(req.url.startsWith('/delay')){receivedDelay();const t=setTimeout(()=>res.end('{}'),10000);res.on('close',()=>clearTimeout(t))}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const base='http://127.0.0.1:'+server.address().port
const body={messages:[{role:'user',content:'No secrets in message body'}],tools:[]}
const cfg=route=>({base:base+'/'+route,model:'mock',key:'mock-secret',tokenField:'max_tokens',maxTokens:1500})
try{
 assert.equal((await complete(cfg('ok'),body)).choices[0].message.content,'ok')
 await assert.rejects(complete(cfg('error'),body),e=>e.message.includes('503')&&!e.message.includes('mock-secret'))
 await assert.rejects(complete(cfg('redirect'),body));assert.equal(reached,0)
 const stop=new AbortController(),promise=complete(cfg('delay'),body,stop.signal)
 await delayStart;stop.abort();await assert.rejects(promise,/已停止/)
 console.log('PASS alternate token field, key isolation/redaction, HTTP error, redirect refusal, in-flight cancellation')
}finally{server.closeAllConnections();server.close()}
