"""Rebuild offline skinned assets.  See docs/AVATAR.md for sources.
Usage: python scripts/build-avatar.py /path/to/mpfb.zip /path/to/system.zip
"""
from pathlib import Path
import sys, io, json, gzip, re, zipfile
import numpy as np
from scipy.spatial import ConvexHull
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'public' / 'avatar'
OUT.mkdir(exist_ok=True,parents=True)
mp,system = [zipfile.ZipFile(n) for n in sys.argv[1:3]]
prefix = mp.namelist()[0].split('/')[0] + '/'
(OUT.parent.parent / 'licenses' / 'MPFB-ASSETS.md').write_bytes(mp.read(prefix+'LICENSE.ASSETS.md'))

def data(path):
    return mp.read(prefix+'src/mpfb/data/'+path)

def obj(src):
    v,uv,groups=[],[],{}
    g='body'
    for line in src.decode().splitlines():
        s=line.strip().split()
        if not s: continue
        if s[0]=='v':v.append(s[1:4])
        if s[0]=='vt':uv.append(s[1:3])
        if s[0]=='g':g=s[1]
        if s[0]=='f':groups.setdefault(g,[]).append([t.split('/')[:2] for t in s[1:]])
    return np.array(v,float),np.array(uv,float),{k:np.array(f,int)-1 for k,f in groups.items()}

base,uv,groups=obj(data('3dobjs/base.obj'))
def target(name,amount):
    d=gzip.decompress(data('targets/'+name+'.target.gz'))
    if not d.strip():return
    t=np.loadtxt(io.BytesIO(d),ndmin=2)
    base[t[:,0].astype(int)] += amount*t[:,1:4]
target('macrodetails/asian-female-young',.58)
target('macrodetails/caucasian-female-young',.42)
target('macrodetails/proportions/female-young-averagemuscle-averageweight-idealproportions',.45)
target('breast/female-young-averagemuscle-averageweight-averagecup-maxfirmness',.24)
target('macrodetails/universal-female-young-averagemuscle-minweight',.16)
for side in 'lr':
    target('eyes/'+side+'-eye-scale-incr',.1)
    target('eyes/'+side+'-eye-height2-decr',.08)
    target('eyes/'+side+'-eye-height3-decr',.09)
target('eyebrows/eyebrows-trans-up',.17)
target('eyebrows/eyebrows-angle-up',.31)
target('mouth/mouth-angles-up',.67)
target('mouth/mouth-scale-horiz-incr',.08)
target('mouth/mouth-upperlip-volume-incr',.07)
target('head/head-oval',.08)
target('head/head-round',.19)
target('chin/chin-width-decr',.09)
target('chin/chin-height-decr',.08)

# Assemble the Mixamo-compatible MPFB skeleton in a neutral, world-aligned basis.
body=groups['body']
body_ids=np.unique(body[:,:,0])
ground=base[body_ids,1].min()
unit=1.68/(base[body_ids,1].max()-ground)
def world(v):return (v-[0,ground,0])*unit
rig=json.loads(data('rigs/standard/rig.mixamo.json'))['bones']
skin=json.loads(data('rigs/standard/weights.mixamo.json'))['weights']
def point(p):
    ids=p['vertex_indices'] if 'vertex_indices' in p else np.unique(groups[p['cube_name']][:,:,0])
    return world(base[ids].mean(0)).round(7).tolist()
def rename(src):
    if not src:return None
    key=src.split(':')[-1]
    for side in ['Left','Right']:
        if key.startswith(side):
            k=key[len(side):]
            name={'Arm':'UpperArm','ForeArm':'LowerArm','UpLeg':'UpperLeg','Leg':'LowerLeg','ToeBase':'Toe'}.get(k,k)
            if name.startswith('Hand') and name!='Hand':name=name[4:]
            return side.lower()+name
    return dict(Head='head',Hips='hips',Spine='spine',Spine1='spine',Spine2='chest',Neck='neck')[key]
rest={}
for k,b in rig.items():
    name=rename(k)
    if name=='spine' and name in rest:continue
    head=rig['mixamorig:Spine'] if name=='spine' else b
    tail=rig['mixamorig:Spine1'] if name=='spine' else b
    rest[name]={'parent':rename(head['parent']),'pos':point(head['head']),'end':point(tail['tail'])}
(OUT/'rest.json').write_text(json.dumps(rest,indent=2)+'\n')
weights=np.zeros((len(base),len(rest)))
for k,values in skin.items():
    column=list(rest).index(rename(k))
    for i,w in values:weights[i,column]+=w
assert weights[body_ids].sum(1).min()>0
print('body',len(body_ids),ground,unit)
print('joints',len(rest))

def proxy(name):
    p=next(k for k in system.namelist() if k.endswith('/'+name+'.mhclo'))
    src=system.read(p).decode()
    scale=[]
    for j,axis in enumerate('xyz'):
        a,b,d=re.search(axis+r'_scale\s+(\d+)\s+(\d+)\s+([\d.]+)',src).groups()
        scale.append(abs(base[int(a),j]-base[int(b),j])/float(d))
    rows=[]
    for line in src.split('delete_verts')[0].splitlines():
        v=line.split()
        if not v or not v[0].isdigit():continue
        if len(v)==1:v=v+[0,0,1,0,0,0,0,0]
        rows.append(v)
    rows=np.array(rows,float)
    ids=rows[:,:3].astype(int)
    w=rows[:,3:6,None]
    pos=(base[ids]*w).sum(1)+rows[:,6:9]*scale
    bone=(weights[ids]*w).sum(1).clip(min=0)
    assert bone.sum(1).min()>0, (p,np.where(bone.sum(1)==0))
    hidden=set()
    if 'delete_verts' in src:
        for a,b in re.findall(r'(\d+)(?:\s*-\s*(\d+))?',src.split('delete_verts')[1]):
            hidden.update(range(int(a),int(b or a)+1))
    verts,uvs,faces=obj(system.read(p[:-6]+'.obj'))
    assert len(verts)==len(pos), (len(verts),len(pos))
    return (world(pos),bone,uvs,np.concatenate(list(faces.values()))), hidden

# Cross sections for girth deformation. Convex hull approximates a measuring tape.
def section(y):
    segs=world(base)[body[:,:,0]]
    start,end=segs,np.roll(segs,-1,axis=1)
    crossed=(start[:,:,1]<y)!=(end[:,:,1]<y)
    a,b=start[crossed],end[crossed]
    points=a+(b-a)*((y-a[:,1])/(b[:,1]-a[:,1]))[:,None]
    points=points[np.abs(points[:,0])<(.163 if y>1.1 else .22)][:,[0,2]]
    return ConvexHull(points).area,points[:,1].mean()
for y in (.825,1.075,1.225):print(round(y,3),np.round(section(y),3))


# Subdivide positions and weights simultaneously. Share vertex normals across UV seams.
def refine(values,faces,smooth=True):
    ids=np.unique(faces)
    n=len(values)
    edge_list=np.sort(np.stack([faces,np.roll(faces,-1,axis=1)],axis=-1).reshape(-1,2),axis=1)
    edges,index,counts=np.unique(edge_list,axis=0,return_inverse=True,return_counts=True)
    mid=(values[edges[:,0]]+values[edges[:,1]])/2
    centers=values[faces].mean(1)
    corners=values.copy()
    adjusted=mid.copy()
    if smooth:
        both=counts==2
        adj=np.zeros_like(mid)
        np.add.at(adj,index.reshape(-1),centers.repeat(4,axis=0))
        adjusted[both]=.5*mid[both]+.25*adj[both]
        facesum=np.zeros_like(values)
        midsum=np.zeros_like(values)
        np.add.at(facesum,faces.ravel(),centers.repeat(4,axis=0))
        np.add.at(midsum,edges.ravel(),mid.repeat(2,axis=0))
        degree=np.maximum(np.bincount(edges.ravel(),minlength=n),1)[:,None]
        corners[ids]=(values+(facesum+2*midsum-3*degree*values)/degree**2)[ids]
        boundary=edges[~both].ravel()
        if boundary.size:
            corners[boundary]=values[boundary]
    edge_ids=n+index.reshape(faces.shape)
    center_ids=(n+len(edges)+np.arange(len(faces)))[:,None].repeat(4,axis=1)
    sub=np.stack((faces,edge_ids,center_ids,np.roll(edge_ids,1,axis=1)),axis=-1).reshape(-1,4)
    return np.concatenate((corners,adjusted,centers)),sub

manifest={'parts':[]}
blobs=[]
layers={
    'suit':'female_sportsuit01',
    'shoes':'shoes05',
    'eyes':'high-poly',
    'brows':'eyebrow004',
    'lashes':'eyelashes01',
    'hair':'ponytail01'
}
pieces={}
masked=set()
for key,item in layers.items():
    pieces[key],hide=proxy(item)
    masked.update(hide)
    if key=='shoes':
        v=pieces[key][0]
        # Keep the cuff under the leggings rather than letting it cross the fabric.
        radius=np.clip((v[:,1]-.085)/.035,0,1)*.24
        v[:,0]=v[:,0]*(1-radius)+np.sign(v[:,0])*.168*radius
        v[:,2]=v[:,2]*(1-radius)+.026*radius
    elif key=='suit':
        # Leave clearance over the top's front and across the waistband.
        v=pieces[key][0]
        v[:,2]+=np.clip((v[:,2]-.09)/.06,0,1)*np.clip((v[:,1]-1.14)/.07,0,1)*.0038
        waist=np.clip((v[:,1]-.84)/.073,0,1)*np.clip((1.01-v[:,1])/.04,0,1)
        v[:,0]*=1+.029*waist
        v[:,2]=.035+(v[:,2]-.035)*(1+.035*waist)
    print(key,len(pieces[key][0]),len(hide))
# Retain boundary quads as overlap under the garment.
skin_v=world(base)
# Tuck the hidden lower edge of the torso slightly under the waistband during hip flexion.
tuck=.085*np.clip((.962-skin_v[:,1])/.065,0,1)*np.clip((skin_v[:,1]-.80)/.065,0,1)*np.clip((.25-np.abs(skin_v[:,0]))/.06,0,1)
skin_v[:,0]*=1-tuck
skin_v[:,2]=.035+(skin_v[:,2]-.035)*(1-tuck)
pieces['skin']=(skin_v,weights,uv,body[~np.isin(body[:,:,0],list(masked)).all(1)])
def add(array,dtype):
    blob=np.ascontiguousarray(array,dtype=dtype).tobytes()
    assert len(blob)%4==0
    blobs.append(blob)
def encode(name,piece):
    v,w,tex,faces=piece
    f,t=faces[:,:,0],faces[:,:,1]
    if name in ('skin','suit','shoes','eyes','brows','lashes'):
        a,f=refine(np.concatenate((v,w),axis=1),f)
        v,w=a[:,:3],a[:,3:]
        tex,t=refine(tex,t,False)
    # Area-weighted quad normals.
    normals=np.zeros_like(v)
    n=np.cross(v[f[:,2]]-v[f[:,0]],v[f[:,3]]-v[f[:,1]])
    np.add.at(normals,f.ravel(),n.repeat(4,axis=0))
    normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-12)
    combos,ids=np.unique(np.stack((f,t),axis=2).reshape(-1,2),axis=0,return_inverse=True)
    idx=ids.reshape(-1,4)[:,[0,1,2,0,2,3]].ravel()
    i,j=combos.T
    w=w[i].clip(min=0)
    primary=w.argsort(axis=1)[:,-4:][:,::-1]
    values=np.take_along_axis(w,primary,axis=1)
    values/=values.sum(axis=1,keepdims=True)
    assert np.isfinite(values).all()
    print(name,len(i),len(idx)//3,'triangles','min y',v[i,1].min())
    manifest['parts'].append(dict(name=name,count=len(i),triangles=len(idx)//3))
    add(v[i],'<f4')
    add(normals[i],'<f4')
    add(tex[j],'<f4')
    add(primary,'u1')
    add(values,'<f4')
    add(idx,'<u4')
for name,piece in pieces.items():encode(name,piece)
(OUT/'figure.bin').write_bytes(b''.join(blobs))
(OUT/'figure.json').write_text(json.dumps(manifest,indent=2)+'\n')


# Encode the original CC0 texture maps for Chromium.
textures={
    'skin':'skins/young_asian_female/young_lightskinned_female_diffuse3.png',
    'suit':'clothes/female_sportsuit01/female_sportsuit01_diffuse.png',
    'normal':'clothes/female_sportsuit01/female_sportsuit01_normal.png',
    'shoes':'clothes/shoes05/shoes05_diffuse.png',
    'eyes':'eyes/materials/brown_eye.png',
    'brows':'eyebrows/eyebrow004/eyebrow004.png',
    'lashes':'eyelashes/eyelashes01/eyelashes01.png',
    'hair':'hair/ponytail01/ponytail01_diffuse.png',
}
for name,path in textures.items():
    if '--geometry-only' in sys.argv:break
    img=Image.open(io.BytesIO(system.read(path)))
    image_bytes=io.BytesIO()
    img.save(image_bytes,format='WEBP',quality=94,method=5,lossless=name in ('normal','lashes','brows'))
    (OUT/(name+'.webp')).write_bytes(image_bytes.getvalue())

