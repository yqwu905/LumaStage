import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {FileRenderBridge,checkSpec} from '../electron/ue-bridge.cjs'
import {initial} from '../src/state.js'
import {ueRenderSpec} from '../src/ue-spec.js'
const spec=ueRenderSpec(initial(),{longEdge:256,mode:'lumen'}),b=await readFile('public/examples/WindowStudio.glb'),assets={avatar:b,environment:b}
const make=runtime=>new FileRenderBridge({executable:process.execPath,args:[path.resolve('tests/mock-ue-renderer.cjs')],runtime,timeout:10000})
let mock=make('mock')
const a=await mock.render(spec,assets);assert.equal(a.receipt.runtime,'mock');assert(a.bytes.byteLength>100)
const pathSpec={...spec,mode:'path'};const p=await mock.render(pathSpec,assets);assert.equal(p.receipt.mode,'path')
await assert.rejects(()=>mock.render({...spec,output:{...spec.output,rawWidth:1}},assets),/参数/)
await mock.close()
let real=make('unreal');await assert.rejects(()=>real.render(spec,assets),/回执未确认/);await real.close()
const missing=new FileRenderBridge({executable:'/absent/Unreal.exe'})
await assert.rejects(()=>missing.render(spec,assets),/尚未安装/);await missing.close()
assert.throws(()=>checkSpec({...spec,samples:0}));assert.throws(()=>checkSpec({...spec,mode:'fake'}))
process.env.MOCK_UE_HANG='1';const hung=make('mock');const task=hung.render(spec,assets); const rejected=assert.rejects(task,/取消|退出/);await new Promise(r=>setTimeout(r,350));await hung.cancel();await rejected;await hung.close();delete process.env.MOCK_UE_HANG
console.log(JSON.stringify({pass:true,realIPC:false,mockFileBridge:true,jobIsolation:true,twoModes:true,mockCannotMasqueradeAsUE:true,missingBackendRejected:true,cancelled:true,invalidSpecRejected:true}))
