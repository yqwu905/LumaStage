"""Fallback browser E2E: same production renderer, mock bridge injected by test.
Does not establish Electron IPC. Actual native IPC/HTTP transport tested separately.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat
import os,threading,http.server,functools,json,base64
os.chdir(Path(__file__).resolve().parents[1])
out=Path('.cache/agent-web');out.mkdir(parents=True,exist_ok=True)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory='dist'))
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_port}/'
mode='text';step=0;records=[]
def call(name,args,i):return dict(id=f'c{i}',type='function',function=dict(name=name,arguments=json.dumps(args)))
def answer(calls=None,content=None):
    msg=dict(role='assistant',content=content)
    if calls:msg['tool_calls']=calls
    return dict(choices=[dict(message=msg,finish_reason='tool_calls' if calls else 'stop')],usage=dict(prompt_tokens=100,completion_tokens=100,total_tokens=200))
def respond(config,body):
    global step
    step+=1
    imgs=[part['image_url']['url'] for m in body['messages'] if isinstance(m['content'],list) for part in m['content'] if part['type']=='image_url']
    assert imgs and len(body['tools'])==8
    result=[json.loads(m['content']) for m in body['messages'] if m['role']=='tool']
    (out/f'{mode}-{step}.jpg').write_bytes(base64.b64decode(imgs[-1].split(',')[1]))
    records.append(dict(mode=mode,step=step,images=len(imgs),tool_outputs=len(result)))
    print('mock request',mode,step,'images',len(imgs),'tools',len(result),flush=True)
    if mode=='text':
        if step==1:return answer([call('set_actor',dict(pose='turn',yaw=18),1),call('set_camera',dict(lens='85-18',mm=85,f=2.8,frame='half',orbit=dict(azimuth=12,elevation=8)),2),call('set_lighting',dict(operation='replace',lights=[dict(name='暖主光',shape='oct',power=110,temp=4700,p=[1.25,2.25,1.2],t=[0,1.4,0],w=105),dict(name='冷轮廓',shape='strip',power=70,temp=7600,p=[-1.1,1.9,-1],t=[0,1.4,0],w=30,h=120)]),3),call('set_studio',dict(bg='#333c4c',ambient=.07,ev=-.4),4)])
        if step==2:
            assert all(r['ok'] for r in result)
            return answer([call('set_lighting',dict(operation='upsert',lights=[dict(id='L1',power=78,temp=4900)]),5)])
        assert result[-1]['lights'][0]['power']==78
        return answer(content='闭环检查：已完成 85mm 半身、暖主光冷轮廓和回眸姿态。')
    if mode=='reference':
        assert len(imgs)>=2
        if step==1:return answer([call('estimate_reference_pose',{},1),call('set_camera',dict(lens='35-18',mm=35,frame='full'),2),call('set_lighting',dict(operation='preset',preset=5),3)])
        pose=next(o for o in result if 'visibility'in o)
        assert pose['visibility']>.5 and pose['hands']==2 and len(pose['actor']['pose'])>10,pose
        return answer(content='本机估姿完成（双手已识别），35mm 全身构图与窗光。')
    if mode=='failure':
        if step==1:return answer([call('set_camera',dict(lens='85-18',mm=85,frame='face'),1)])
        raise RuntimeError('模拟 API 503')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    p=browser.new_page(viewport={'width':1400,'height':900},device_scale_factor=1)
    p.set_default_timeout(180000)
    bad=[];p.on('pageerror',lambda e:bad.append(str(e)))
    p.expose_function('mockComplete',respond)
    p.add_init_script("window.lumaAI={complete:(cfg,body)=>window.mockComplete(cfg,body),cancel:async()=>{}}")
    p.goto(url);p.wait_for_function("document.querySelector('#sample')?.textContent.length")
    print('browser ready',browser.version,flush=True)
    def open_ai(prompt):
        p.locator('[data-act=ai]').click();p.locator('#aiPrompt').fill(prompt)
        p.locator('#aiBase').fill('http://127.0.0.1:1234/v1');p.locator('#aiModel').fill('mock')
    def execute():
        p.locator('#aiRun').click();p.wait_for_function("!document.querySelector('#aiRun').disabled")
        print('status:',p.locator('#aiStatus').inner_text(),flush=True)
    def focal():
        p.locator('[data-act="pick:cam"]').first.click()
        return p.locator('[data-field=lens]').input_value()
    open_ai('85mm 半身、冷暖光');execute()
    assert '调整完成' in p.locator('#aiStatus').inner_text(),p.locator('#aiLog').inner_text()
    p.screenshot(path=str(out/'assistant-ui.png'));p.locator('#aiClose').click()
    assert focal()=='85-18';p.locator('[data-act=undo]').click();assert focal()=='50-18'
    mode='reference';step=0
    open_ai('参考图姿势和35mm全身');p.set_input_files('#aiFile','tests/pose/Rocket-yoga-06-1200px.jpg')
    p.locator('#aiRef:not([hidden])').wait_for();execute()
    assert '调整完成' in p.locator('#aiStatus').inner_text(),p.locator('#aiLog').inner_text()
    p.screenshot(path=str(out/'reference-ui.png'));p.locator('#aiClose').click()
    assert focal()=='35-18';p.locator('[data-act="pick:actor"]').first.click()
    assert '手部 2 / 2' in p.locator('.confidence').inner_text()
    mode='failure';step=0;open_ai('测试回滚');execute()
    assert '恢复初始场景' in p.locator('#aiStatus').inner_text();p.locator('#aiClose').click();assert focal()=='35-18'
    assert not bad,bad
    a=Image.open(out/'text-1.jpg').convert('RGB');b=Image.open(out/'text-3.jpg').convert('RGB')
    mad=sum(ImageStat.Stat(ImageChops.difference(a,b)).mean)/3
    assert mad>1
    (out/'summary.json').write_text(json.dumps(dict(passed=True,records=records,pixel_mad=mad,errors=bad),indent=2))
    print('PASS',mad,flush=True);browser.close()
srv.shutdown()
