'use strict'
// Test-only process. Always emits runtime=mock, NEVER an Unreal receipt.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const root=process.argv.find(x=>x.startsWith('-LumaBridgeDir=')).split('=').slice(1).join('=')
const crcTable=Array.from({length:256},(_,x)=>{for(let i=0;i<8;i++)x=(x&1)?0xedb88320^(x>>>1):x>>>1;return x>>>0})
function chunk(n,data){const t=Buffer.from(n),b=Buffer.concat([t,data]);let c=0xffffffff;for(const v of b)c=(c>>>8)^crcTable[(c^v)&255];const header=Buffer.alloc(4),crc=Buffer.alloc(4);header.writeUInt32BE(data.length);crc.writeUInt32BE((c^0xffffffff)>>>0);return Buffer.concat([header,b,crc])}
function png(w,h){const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;const b=Buffer.alloc((w*3+1)*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const at=y*(w*3+1)+1+x*3;b[at]=x%256;b[at+1]=y%256;b[at+2]=73}return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(b)),chunk('IEND',Buffer.alloc(0))])}
const done=new Set()
setInterval(()=>{for(const id of fs.readdirSync(path.join(root,'jobs'))){const dir=path.join(root,'jobs',id);if(done.has(id)||!fs.existsSync(path.join(dir,'ready')))continue;done.add(id);const j=JSON.parse(fs.readFileSync(path.join(dir,'request.json')))
for(const h of Object.values(j.assets))if(!fs.existsSync(path.join(root,'assets',h+'.glb')))throw Error('Missing asset')
if(process.env.MOCK_UE_HANG==='1')continue
fs.writeFileSync(path.join(dir,'render.png'),png(j.output.rawWidth,j.output.rawHeight))
fs.writeFileSync(path.join(dir,'result.json.tmp'),JSON.stringify({id,ok:true,runtime:'mock',mode:j.mode,engineVersion:'mock-1'}));fs.renameSync(path.join(dir,'result.json.tmp'),path.join(dir,'result.json'))
}},50)
