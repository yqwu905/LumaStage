"""Run at project root with Python Playwright, Chromium and npm ci installed."""
import base64, math, json, os, socket, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
fixture = root / 'tests/pose/Rocket-yoga-06-1200px.jpg'
image = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else fixture
output = Path(os.environ.get('LUMASTAGE_TEST_OUTPUT', '/tmp/lumastage-pose'))
output.mkdir(exist_ok=True,parents=True)
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=sock.getsockname()[1]
origin='http://127.0.0.1:'+str(port)
process=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=root)
try:
    for _ in range(100):
        try:
            urllib.request.urlopen(origin+'/avatar/rest.json',timeout=1).close()
            break
        except OSError:
            time.sleep(.1)
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE'),
            args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        page=browser.new_page()
        external=[]
        def intercept(route):
            url=route.request.url
            if url==origin+'/pose-test':
                route.fulfill(content_type='text/html',body="""<!doctype html>
                    <meta charset="utf-8">
                    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; connect-src 'self'">
                    <input type=file><canvas id=preview></canvas>""")
            elif url.startswith(origin+'/'):
                route.continue_()
            else:
                external.append(url)
                route.abort()
        page.route('**/*',intercept)
        page.on('console',lambda msg:print(msg.type,msg.text[:350]) if msg.type in ('warning','error') else None)
        page.on('pageerror',lambda msg:print('Page error',msg))
        page.goto(origin+'/pose-test')
        page.set_input_files('input', image)
        data=page.evaluate("""async checkCrop=>{
            const {estimatePose,drawReference}=await import('/src/pose.js')
            const rest=await fetch('/avatar/rest.json').then(r=>r.json())
            const t=performance.now()
            const result=await estimatePose(document.querySelector('input').files[0],rest)
            const {confidence,uncertain,hands,handData,note,pose,preview,landmarks,worldLandmarks}=result
            const elapsed=Math.round(performance.now()-t)
            const canvas=document.querySelector('canvas')
            drawReference(canvas,result,{overlay:false})
            if(canvas.toDataURL('image/jpeg',.9)===preview) throw Error('Missing landmark overlay')
            let rejected=false
            canvas.width=256;canvas.height=256
            const blank=await new Promise(done=>canvas.toBlob(done))
            try{await estimatePose(blank,rest)}catch(e){rejected=e.message.includes('未识别')}
            if(!rejected) throw Error('A blank image must not cause a pose change')
            let cropStatus=null
            if(checkCrop) {
                canvas.width=result.photo.width
                canvas.height=Math.round(result.photo.height*.65)
                canvas.getContext('2d').drawImage(result.photo,0,0)
                const cropped=await new Promise(done=>canvas.toBlob(done))
                try {
                    const croppedResult=await estimatePose(cropped,rest)
                    cropStatus=croppedResult.uncertain
                    if (!cropStatus.some(s=>s.includes('膝')||s.includes('踝'))) throw Error('No low-confidence warning for cropped legs')
                } catch(e) {
                    if (!/未识别|可信关节太少|缺少可用于/.test(e.message)) throw e
                    cropStatus=e.message
                }
            }
            const {previewPose}=await import('/tests/pose/render.js')
            const {image,before,after}=await previewPose(result)
            return {elapsed,cropStatus,confidence,uncertain,hands,handData,note,pose,preview,landmarks,worldLandmarks,image,before,after}
        }""", image==fixture)
        (output/'model.png').write_bytes(base64.b64decode(data.pop('image').split(',')[1]))
        (output/'overlay.jpg').write_bytes(base64.b64decode(data.pop('preview').split(',')[1]))
        (output/'metrics.json').write_text(json.dumps(data,ensure_ascii=False,indent=2))
        print(json.dumps({k:v for k,v in data.items() if k not in ['landmarks','worldLandmarks','before','after','pose','handData']},ensure_ascii=False))
        assert not external,external
        assert len(data['worldLandmarks'])==len(data['landmarks'])==33
        assert all(-180<=angle<=180 for angles in data['pose'].values() for angle in angles)
        if image==fixture:
            assert data['confidence']>.75
            assert data['hands']>=1
            for side,hand in data['handData'].items():
                assert len(hand['world'])==len(hand['points'])==21
                assert all(side+key+str(k) in data['pose'] for key in ('Thumb','Index','Middle','Ring','Pinky') for k in (1,2,3))
            errors=[]
            for side,idx in [('left',0),('right',1)]:
                for segment,j in [('Arm',11),('Leg',23)]:
                    for offset,pair in [(0,['Upper'+segment,'Lower'+segment]),(2,['Lower'+segment,'Foot' if segment=='Leg' else 'Hand'])]:
                        l0,l1=[data['landmarks'][k+idx+j+offset] for k in (0,2)]
                        a,b=[data['after'][side+k] for k in pair]
                        angle2d=math.atan2((l0['y']-l1['y'])*685,(l1['x']-l0['x'])*1200)
                        projected=math.atan2(b[1]-a[1],b[0]-a[0])
                        error=abs(math.degrees(math.remainder(projected-angle2d,2*math.pi)))
                        errors.append(error)
            print('Limb angle differences from detected image keypoints, degrees', [round(e,2) for e in errors])
            assert max(errors)<23
            for side in ['left','right']:
                assert math.dist(data['before'][side+'Hand'],data['after'][side+'Hand'])>.3
                assert abs(data['after'][side+'Hand'][1]-data['after'][side+'UpperArm'][1])<.14
            assert math.dist(data['before']['rightLowerLeg'], data['after']['rightLowerLeg'])>.2
            print('Movement (m)', {k:round(math.dist(data['before'][k],data['after'][k]),3) for k in ('leftHand','rightHand','rightLowerLeg')})
            assert max(abs(v) for v in data['pose']['rightUpperLeg'])>25
            assert max(abs(v) for v in data['pose']['leftUpperArm'])>20
            assert max(abs(v) for v in data['pose']['rightUpperArm'])>20
        browser.close()
        print('PASS • local only • blank rejected • preview and metrics in',output)
finally:
    process.terminate()
    process.wait(timeout=8)

