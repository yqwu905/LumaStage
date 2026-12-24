"""Run against an unmodified Vite production build, with Playwright and Pillow."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image,ImageChops,ImageStat
import os, threading,http.server,functools,json,io,base64,time
os.chdir(Path(__file__).resolve().parents[1])
dest=Path('.cache/workflow')
dest.mkdir(parents=True,exist_ok=True)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory='dist'))
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_port}/'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 p=browser.new_page(viewport={'width':1150,'height':724},device_scale_factor=1)
 p.set_default_timeout(200000)
 bad=[];seen=[]
 p.on('pageerror',lambda e:bad.append(str(e)))
 p.on('console',lambda m:print('console',m.type,m.text[:280],flush=True) if m.type in ('error','warning') else None)
 def network(r):
  if r.request.url.startswith(url):return r.continue_()
  if r.request.url.startswith(('blob:','data:')):return r.continue_()
  seen.append(r.request.url)
  r.abort()
 p.route('**/*',network)
 p.goto(url)
 p.wait_for_function("document.getElementById('sample')?.textContent.length")
 print('initialized',browser.version,flush=True)
 p.evaluate("""()=>{
 window.act=x=>{const b=document.querySelector('[data-act="'+x+'"]');if(!b)throw Error(x);b.click()}
 window.set=(key,n)=>{let el=document.querySelector('input[type=number][data-field="'+key+'"],select[data-field="'+key+'"]');if(!el)throw Error(key)
 el.value=n;if(el.tagName==='INPUT')el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}
 window.shot=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
 const can=document.getElementById('gl'),fr=document.getElementById('frame').getBoundingClientRect(),root=can.getBoundingClientRect()
 const pop=document.createElement('canvas');pop.width=Math.round(fr.width);pop.height=Math.round(fr.height)
 const g=pop.getContext('2d');g.drawImage(can,Math.round(root.left-fr.left),Math.round(root.top-fr.top))
 resolve(pop.toDataURL())
 })))
 act('pick:room');set('quality',1);act('pick:L1')
 }""")
 def expose(name,js=''):
  data=p.evaluate('async()=>{'+js+';return await shot()}')
  blob=base64.b64decode(data.split(',')[1]);(dest/(name+'.png')).write_bytes(blob)
  im=Image.open(io.BytesIO(blob)).convert('RGB')
  print(name,im.size,ImageStat.Stat(im).mean,flush=True)
  return im
 def diff(a,b):
  return round(sum(ImageStat.Stat(ImageChops.difference(a,b)).mean)/3,4)
 base=expose('base')
 changes={}
 for k,js in [('power',"set('power',12)"),('temperature',"act('undo');set('temp',2500)"),('size',"act('undo');set('w',25)"),('position',"act('undo');set('p.0',.08)")]:
  changes[k]=diff(base,expose(k,js))
 print('MAD',changes,flush=True)
 assert min(changes.values())>0.02
 p.evaluate("()=>{act('undo');act('pick:actor');act('pose:wave');set('joint','leftIndex2');set('joint.1',33);act('person:body');set('height',173);set('waist',70);act('add');act('new:stool');set('p.0',-.6);act('pick:cam');set('lens','14-30-4');set('mm',14);act('orientation:landscape')}")
 first=expose('wide')
 changes['distortion']=diff(first,expose('ideal',"act('warp:off')"))
 changes['zoom']=diff(first,expose('zoom',"act('warp:auto');set('mm',30)"))
 print(changes,flush=True)
 assert changes['zoom']>1 and changes['distortion']>.01
 with p.expect_download() as dl:p.locator('[data-act=save]').click()
 scene=dest/'scene.json';dl.value.save_as(scene)
 content=json.loads(scene.read_text())
 assert content['actor']['height']==173 and content['actor']['pose']['leftIndex2'][1]==33
 assert content['props'][0]['type']=='stool' and content['cam']['mm']==30
 p.evaluate("act('reset')");p.set_input_files('#sceneFile',scene)
 p.wait_for_function("document.querySelector('[data-field=lens]')?.value==='14-30-4'")
 assert p.locator('[data-field=mm]').first.input_value()=='30'
 p.set_input_files('#lensFile','docs/lens-example.json')
 p.wait_for_function("document.querySelector('[data-field=lens]')?.value==='custom'")
 print('scene+custom lens OK',flush=True)
 p.evaluate("()=>{act('reset');act('pick:actor');act('person:pose')}")
 p.set_input_files('#picture','tests/pose/Rocket-yoga-06-1200px.jpg')
 p.wait_for_function("!!document.querySelector('.confidence')||document.querySelector('#toast')?.textContent")
 assert p.locator('#reference').count(),p.locator('#toast').inner_text()
 print('pose',p.locator('.confidence').inner_text(),flush=True)
 pose=expose('pose')
 p.wait_for_timeout(5000)
 p.screenshot(path=str(dest/'interface-pose.png'))
 with p.expect_download() as dl:p.locator('[data-act=save]').click()
 imported=dest/'imported.json';dl.value.save_as(imported)
 data=json.loads(imported.read_text())
 assert len(data['actor']['pose'])>10 and imported.stat().st_size<50000
 print('Pose changed, joints',len(data['actor']['pose']),flush=True)
 if os.getenv('TEST_PNG','1')=='1':
  p.locator('[data-act=export]').click()
  p.select_option('#output','8-1200')
  with p.expect_download(timeout=500000) as dl:p.locator('[data-act=render]').click()
  img=dest/'export.png'
  dl.value.save_as(img)
  assert max(Image.open(img).size)==1200
  print('PNG export',img.stat().st_size,flush=True)
 assert not bad and not seen,(bad,seen)
 (dest/'summary.json').write_text(json.dumps({'browser':browser.version,'meanAbsolute8bitDifferences':changes,'consoleExceptions':bad,'externalRequests':seen},indent=2))
 print('PASS all',flush=True)
 browser.close()

