"""Original, self-contained example GLB. Geometry and procedural timber textures."""
from pathlib import Path
import io,json,struct,math
import numpy as np
from PIL import Image
rng=np.random.default_rng(42)
blob=bytearray(); views=[]; acc=[]; meshes=[]; nodes=[]; mats=[]
def view(data,target=None):
 while len(blob)%4:blob.append(0)
 i=len(views);d={'buffer':0,'byteOffset':len(blob),'byteLength':len(data)}
 if target:d['target']=target
 views.append(d);blob.extend(data);return i
def accessor(a,typ,target,component=5126):
 a=np.asarray(a,dtype='<f4' if component==5126 else '<u2');n=len(acc)
 d={'bufferView':view(a.tobytes(),target),'componentType':component,'count':len(a),'type':typ}
 if typ=='VEC3' and component==5126:d.update(min=a.min(0).tolist(),max=a.max(0).tolist())
 acc.append(d);return n
def material(name,col,rough=.8,texture=None,emissive=None):
 d={'name':name,'pbrMetallicRoughness':{'baseColorFactor':[*col,1],'metallicFactor':0,'roughnessFactor':rough}}
 if texture is not None:d['pbrMetallicRoughness']['baseColorTexture']={'index':texture}
 if emissive:d['emissiveFactor']=emissive
 mats.append(d);return len(mats)-1
# Original repeating wood grain and wall fabric-like texture, PNG embedded in BIN.
h=w=512;yy,xx=np.mgrid[:h,:w];noise=rng.normal(0,2,(h,w));grain=4*np.sin(xx*.28+3*np.sin(yy*.023))+3*np.cos(xx*.73+yy*.017)+noise
wood=np.stack([174+grain,123+grain,78+grain],-1).clip(0,255).astype('uint8')
# planks separated every 128 px
wood[:,::128]=(88,60,41);wood[:,1::128]=(111,76,48)
b=io.BytesIO();Image.fromarray(wood).save(b,format='PNG');iv=view(b.getvalue())
oak=material('Golden oak · embedded diffuse texture',[1,1,1],texture=0)
plaster=material('Warm plaster',[.73,.64,.48]);sage=material('Muted sage',[.24,.37,.30]);cream=material('Ivory upholstery',[.81,.76,.64]);dark=material('Deep walnut',[.12,.065,.035]);gold=material('Brass',[.63,.4,.13],.45)
sky=material('Window daylight',[.57,.74,.85],emissive=[.13,.18,.21]);green=material('Leaves',[.12,.33,.14]);pot=material('Terracotta',[.52,.18,.08]);ink=material('Artwork',[.13,.22,.26]);black=material('Trim',[.08,.095,.09])
# shared cube faces (counter-clockwise outside), UV.
faces=[([1,0,0],[(1,-1,-1),(1,1,-1),(1,1,1),(1,-1,1)]),([-1,0,0],[(-1,-1,1),(-1,1,1),(-1,1,-1),(-1,-1,-1)]),([0,1,0],[(-1,1,1),(1,1,1),(1,1,-1),(-1,1,-1)]),([0,-1,0],[(-1,-1,-1),(1,-1,-1),(1,-1,1),(-1,-1,1)]),([0,0,1],[(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]),([0,0,-1],[(1,-1,-1),(-1,-1,-1),(-1,1,-1),(1,1,-1)])]
p=[];n=[];uv=[];ids=[]
for normal,verts in faces:
 k=len(p);p.extend(np.array(verts)*.5);n.extend([normal]*4);uv.extend([(0,0),(1,0),(1,1),(0,1)]);ids.extend([k,k+1,k+2,k,k+2,k+3])
attrs={'POSITION':accessor(p,'VEC3',34962),'NORMAL':accessor(n,'VEC3',34962),'TEXCOORD_0':accessor(uv,'VEC2',34962)}
ind=accessor(ids,'SCALAR',34963,5123)
for i,m in enumerate(mats):meshes.append({'name':m['name'],'primitives':[{'attributes':attrs,'indices':ind,'material':i}]})
def box(name,pos,scale,mat,yaw=0,roll=0):
 qy=np.array([0,math.sin(yaw/2),0,math.cos(yaw/2)]);qz=np.array([0,0,math.sin(roll/2),math.cos(roll/2)])
 x,y,z,w=qy;X,Y,Z,W=qz
 q=[w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z]
 nodes.append({'name':name,'mesh':mat,'translation':pos,'scale':scale,'rotation':q})
# open-front living-room/studio, physically scaled 6.4m x 6.5m
for i in range(16):box('Oak floor plank '+str(i),[-3.2+(i+.5)*.4,-.055,-.1],[.398,.11,6.6],oak)
box('left wall',[-3.2,1.7,-.1],[.15,3.4,6.6],plaster)
box('rear left',[-2.5,1.7,-3.3],[1.4,3.4,.14],plaster)
box('rear right',[1.65,1.7,-3.3],[3.1,3.4,.14],sage)
box('rear below window',[-.9,.42,-3.3],[1.8,.84,.14],plaster)
box('rear above window',[-.9,2.97,-3.3],[1.8,.86,.14],plaster)
box('sky pane',[-.9,1.76,-3.43],[1.77,1.84,.045],sky)
for x in [-1.80,-.90,0.0]:box('Window vertical jamb',[x,1.76,-3.18],[.075,1.95,.14],cream)
for y in [.83,1.76,2.69]:box('Window horizontal jamb',[-.9,y,-3.18],[1.88,.075,.14],cream)
box('Oak window sill',[-.9,.81,-3.05],[2.0,.10,.37],oak)
for x in [0.3,.49,.68,.87,1.06,1.25,1.44,1.63,1.82,2.01,2.20,2.39,2.58,2.77,2.96]:box('Vertical wood slat',[x,1.69,-3.18],[.045,3.24,.07],oak)
box('Picture frame',[1.0,2.0,-3.08],[.74,.94,.08],dark);box('Print mat',[1.0,2.0,-3.03],[.65,.85,.02],cream)
box('Art dark block',[1.0,2.02,-3.01],[.33,.52,.01],ink,-.02);box('Art gold block',[1.15,1.86,-2.998],[.16,.17,.01],gold)
# chair at right behind portrait subject
box('Bench seat',[1.35,.48,-2.1],[1.18,.22,.58],cream);box('Bench back',[1.35,.88,-2.36],[1.18,.68,.14],cream)
for x in [.92,1.78]:
 for z in [-1.9,-2.28]:box('Bench leg',[x,.19,z],[.055,.4,.055],dark)
# plant and pot at left, faceted leaves
box('Plant pot',[-1.52,.22,-2.3],[.42,.44,.42],pot)
for i in range(9):
 a=i*2.399;rx=.28*math.cos(a);rz=.28*math.sin(a);h=.8+i*.075
 box('Plant stem',[-1.52+rx*.35,.4+h*.5,-2.3+rz*.35],[.025,h,.025],green,a,.12*math.sin(a))
 box('Plant leaf',[-1.52+rx,.4+h,-2.3+rz],[.32,.085,.15],green,a,.32*math.sin(a))
# thin floor rug
box('Rug',[-.15,.012,-.75],[2.5,.024,2.2],cream)
g={'asset':{'version':'2.0','generator':'LumaStage original example'},'scene':0,'scenes':[{'nodes':list(range(len(nodes)))}],'nodes':nodes,'meshes':meshes,'materials':mats,'accessors':acc,'bufferViews':views,'images':[{'bufferView':iv,'mimeType':'image/png'}],'textures':[{'source':0}],'buffers':[{'byteLength':len(blob)}]}
j=json.dumps(g,separators=(',',':')).encode();j+=b' '*((-len(j))%4);blob+=b'\0'*((-len(blob))%4)
out=struct.pack('<III',0x46546c67,2,12+8+len(j)+8+len(blob))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(blob),0x004e4942)+blob
path=Path(__file__).resolve().parents[1]/'public/examples/WindowStudio.glb';path.write_bytes(out);print(path,len(out),len(nodes),'objects')
