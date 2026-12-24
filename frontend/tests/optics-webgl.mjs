// Optional release test. Requires Playwright plus Chromium. See docs/LENSES.md.
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { getLens, lenses, profile, radial, sensor, warpGLSL } from '../src/optics.js'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/lib/chromium/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
})
try {
  const page = await browser.newPage({viewport:{width:1488,height:568},deviceScaleFactor:1})
  const samples = []
  for (const lens of lenses.filter(l=>l.cal)) {
    for (const [mm] of lens.cal) {
      for (const portrait of [false,true]) {
        const dx = lens.dx || portrait
        const [w,h] = sensor(dx,portrait)
        const {abc,scale} = profile(lens, mm,'auto',null,dx)
        samples.push({mm,abc,scale,aspect:w/h})
      }
    }
  }
  const lens = getLens('14-30-4')
  const display = [profile(lens,14,'off'), profile(lens,14), profile(lens,30)].map(p=>({
    ...p, delta: ((radial(1.7,p.abc) / 1.7 - 1) * 100).toFixed(2), aspect:1.5
  }))
  const gpu = await page.evaluate(({display, samples, warpGLSL})=>{
    const canvas = document.createElement('canvas')
    canvas.width = 456
    canvas.height = 304
    const gl = canvas.getContext('webgl2',{antialias:false, preserveDrawingBuffer:true})
    if(!gl) throw new Error('WebGL 2 unavailable')
    const program = gl.createProgram()
    function compile(type, src){
      const shader = gl.createShader(type)
      gl.shaderSource(shader, src)
      gl.compileShader(shader)
      if(!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
    }
    compile(gl.VERTEX_SHADER, `#version 300 es
      out vec2 uv;
      void main() {
        uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
      }`)
    compile(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      in vec2 uv;
      out vec4 color;
      uniform vec3 coeff;
      uniform float ar, s;
      uniform bool check;
      ` + warpGLSL + `
      void main() {
        vec2 source = lensUV(uv, coeff, ar, s);
        if(check) {
          color = vec4((source - 0.5) / 1.25 + 0.5, 0.0, 1.0);
          return;
        }
        vec2 p = (source - 0.5) * vec2(18.0, 12.0);
        vec2 dist = abs(fract(p-0.5) - 0.5) / max(fwidth(p), vec2(0.000001));
        float line = 1.0 - smoothstep(0.10, 1.12, min(dist.x,dist.y));
        vec3 base = mix(vec3(0.084,0.116,0.145), vec3(0.43,0.50,0.55), line);
        vec2 focus = abs(abs(p)-vec2(8.,5.)) / fwidth(p);
        float rim = min(focus.x,focus.y);
        base = mix(base, vec3(1.0,0.72,0.39), 1.0-smoothstep(0.45,1.65,rim));
        vec2 c = abs(p)/fwidth(p);
        base = mix(base, vec3(0.31,0.85,0.78), 1.0-smoothstep(0.21,1.30,min(c.x,c.y)));
        color = vec4(base,1.0);
      }`)
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    gl.disable(gl.DITHER)
    const u = Object.fromEntries(['coeff','ar','s','check'].map(k=>[k,gl.getUniformLocation(program,k)]))
    function draw({abc,scale,aspect},test=false){
      gl.uniform3fv(u.coeff, abc)
      gl.uniform1f(u.ar, aspect)
      gl.uniform1f(u.s, scale)
      gl.uniform1i(u.check,test ? 1 : 0)
      gl.drawArrays(gl.TRIANGLES,0,3)
    }
    let worst = 0, count = 0
    const n = 17
    gl.viewport(0,0,n,n)
    const buffer = new Uint8Array(n*n*4)
    for(const p of samples) {
      draw(p,true)
      gl.readPixels(0,0,n,n,gl.RGBA,gl.UNSIGNED_BYTE,buffer)
      const [a,b,c] = p.abc
      for (let iy=0;iy<n;iy++) for (let ix=0;ix<n;ix++) {
        const x = (ix+.5)/n-.5, y = (iy+.5)/n-.5
        const d = Math.hypot(x*p.aspect,y) * 2 * p.scale / Math.min(1,p.aspect)
        // Independent CPU reference: monotone bisection, no Newton iteration.
        let lo=0, hi=1.25*d
        for(let i=0;i<35;i++){
          const r=(lo+hi)/2
          if(a*r**4+b*r**3+c*r**2+(1-a-b-c)*r < d) lo=r
          else hi=r
        }
        const q=d>0?(lo+hi)/2/d/1.25:0
        const offset=(iy*n+ix)*4
        worst=Math.max(worst,Math.abs(buffer[offset]/255-(x*q+.5)),Math.abs(buffer[offset+1]/255-(y*q+.5)))
        count++
      }
    }
    gl.viewport(0,0,canvas.width,canvas.height)
    document.body.style.cssText='margin:0;background:#0d131a;color:#e7eef3;font-family:"Noto Sans CJK SC", sans-serif'
    document.body.innerHTML='<main style="padding:26px 36px"><div style="font-size:14px;color:#65cbbb;letter-spacing:2px">LUMASTAGE　/　OPTICS LAB　 ·　WEBGL 2</div><div style="font-size:25px;font-weight:600;margin:10px 0 18px">NIKKOR Z 14–30mm f/4 S　<span style="font-weight:400;font-size:19px;color:#b3c3d0">同一理想投影网格上的径向畸变</span></div><section style="display:flex;gap:24px"></section><div style="margin-top:18px;font-size:15px;color:#b4c4d1">橙线标记同一组理想直线。百分比表示归一化半径 1.70 处的径向偏移，负值向中心收缩。此图单独检验畸变，未加入变焦引起的视角变化。</div></main>'
    const source=document.createElement('div')
    source.style.cssText='margin-top:18px;font-size:13px;color:#8699ab'
    source.textContent='校准数据  ·  Lensfun contributors, mil-nikon.xml (cc099fe1)   /   CC BY-SA 3.0    ·    https://lensfun.github.io/'
    document.querySelector('main').append(source)
    for (let i=0;i<display.length;i++){
      draw(display[i])
      const figure=document.createElement('div')
      const delta=Number(display[i].delta)
      figure.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px"><strong style="font-size:18px">'+['理想投影','14 mm　桶形','30 mm　枕形'][i]+'</strong><span style="font-family:monospace;font-size:17px;color:#fabb7f">'+(delta>0?'+':'')+display[i].delta+'%</span></div>'
      const copy=document.createElement('canvas')
      copy.width=canvas.width
      copy.height=canvas.height
      copy.getContext('2d').drawImage(canvas, 0, 0)
      figure.append(copy)
      document.querySelector('section').append(figure)
    }
    const info=gl.getExtension('WEBGL_debug_renderer_info')
    return {renderer:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),count,worst,error:gl.getError()}
  },{display,samples,warpGLSL})
  console.log(gpu)
  assert.equal(gpu.error,0)
  assert.equal(gpu.count,131*2*17*17)
  assert.ok(gpu.worst < 0.51 / 255,'GLSL result differs from bisection beyond RGBA8 quantization')
  await page.screenshot({path:'docs/optics-grid.png'})
} finally {
  await browser.close()
}
