"""Build and verify offline portable Windows x64 release from official Electron ZIP."""
import argparse, hashlib, json, pathlib, shutil, struct, tempfile, urllib.request, zipfile

ROOT=pathlib.Path(__file__).resolve().parents[1]
VERSION='45.8.2'
RUNTIME=f'electron-v{VERSION}-win32-x64.zip'
SHA='995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'
BASE=f'https://github.com/electron/electron/releases/download/v{VERSION}/'
def hashfile(path):
    with open(path,'rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest() if hasattr(hashlib,'file_digest') else hashlib.sha256(f.read()).hexdigest()
def hashentry(z,name):
    with z.open(name) as f:
        h=hashlib.sha256()
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
        return h.hexdigest()
def mach(z,name):
    with z.open(name) as f:
        b=f.read(4096)
    assert b[:2]==b'MZ',name
    off=struct.unpack_from('<I',b,0x3c)[0]
    assert b[off:off+4]==b'PE\0\0',name
    return struct.unpack_from('<H',b,off+4)[0]

def verify(archive,runtime,root):
    prefix='LumaStage/'
    app=prefix+'resources/app/'
    with zipfile.ZipFile(archive) as z, zipfile.ZipFile(runtime) as rt:
        names=z.namelist();assert len(names)==len(set(names))
        assert len(names)==len(set(n.casefold() for n in names))
        assert not z.testzip()
        assert not any('/../' in n or '\\' in n or n.startswith('/') for n in names)
        old=[i.filename for i in rt.infolist() if not i.is_dir() and i.filename!='resources/default_app.asar']
        for n in old:
            dst='LumaStage.exe' if n=='electron.exe' else n
            assert hashentry(z,prefix+dst)==hashentry(rt,n),n
        pe=[n for n in names if (n.endswith('.dll') or n.endswith('.exe'))]
        assert pe and all(mach(z,n)==0x8664 for n in pe)
        expected=[]
        for dirname in ['dist','electron']:
            for f in (root/dirname).rglob('*'):
                if f.is_file():
                    n=f.relative_to(root).as_posix();expected.append(n)
                    assert hashentry(z,app+n)==hashfile(f),n
        assert hashentry(z,app+'package.json')==hashfile(root/'package.json')
        assert hashentry(z,prefix+'README.md')==hashfile(root/'README.md')
        for dirname in ['docs','licenses']:
            for f in (root/dirname).rglob('*'):
                if f.is_file():
                    n=f.relative_to(root).as_posix()
                    assert hashentry(z,prefix+n)==hashfile(f),n
        assert json.loads(z.read(app+'package.json'))['main']=='electron/main.cjs'
        for line in z.read(app+'dist/vision/SHA256SUMS').decode().splitlines():
            if not line.strip():continue
            sha,rel=line.split(maxsplit=1)
            rel=rel.lstrip('*')
            assert hashentry(z,app+'dist/vision/'+rel)==sha,rel
        assert prefix+'LumaStage-Software-Rendering.cmd' in names
        assert prefix+'resources/default_app.asar' not in names
        assert prefix+'locales/zh-CN.pak' in names
        return dict(zip_entries=len(names),runtime_files=len(old),app_files=len(expected)+1,pe_x64=len(pe),runtime_sha256=SHA,crc='PASS',runtime_file_hashes='PASS',app_hashes='PASS',vision_hashes='PASS')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--runtime',type=pathlib.Path,default=ROOT/'.cache'/RUNTIME)
    p.add_argument('--out',type=pathlib.Path,default=ROOT/'release')
    args=p.parse_args();runtime=args.runtime.resolve()
    if not runtime.exists():
        runtime.parent.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(dir=runtime.parent) as td:
            tmp=pathlib.Path(td)/RUNTIME
            urllib.request.urlretrieve(BASE+RUNTIME,tmp)
            if hashfile(tmp)!=SHA:raise ValueError('Electron SHA-256 mismatch')
            tmp.replace(runtime)
    if hashfile(runtime)!=SHA:raise ValueError('Electron SHA-256 mismatch')
    ver=json.loads((ROOT/'package.json').read_text())['version']
    if 'ue5' in ver:raise SystemExit('UE5 edition: use repository scripts/Build-Windows.ps1; legacy Three-only packaging disabled')
    args.out.mkdir(parents=True,exist_ok=True)
    file=args.out/f'LumaStage-{ver}-win-x64.zip'
    pending=file.with_suffix('.partial')
    with tempfile.TemporaryDirectory() as td:
        payload=pathlib.Path(td)/'LumaStage'
        with zipfile.ZipFile(runtime) as z:z.extractall(payload)
        (payload/'electron.exe').rename(payload/'LumaStage.exe')
        (payload/'resources/default_app.asar').unlink()
        app=payload/'resources/app';app.mkdir()
        for n in ['electron','dist']:shutil.copytree(ROOT/n,app/n)
        shutil.copy2(ROOT/'package.json',app/'package.json')
        shutil.copy2(ROOT/'README.md',payload/'README.md')
        shutil.copytree(ROOT/'docs',payload/'docs')
        shutil.copytree(ROOT/'licenses',payload/'licenses')
        shutil.copy2(ROOT/'validation/imported-pose-sample.luma.json',payload/'Example-Pose.luma.json')
        (payload/'LumaStage-Software-Rendering.cmd').write_bytes(b'@echo off\r\nstart "" "%~dp0LumaStage.exe" --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader\r\n')
        try:
            with zipfile.ZipFile(pending,'w',zipfile.ZIP_DEFLATED,compresslevel=5,allowZip64=True) as z:
                for f in sorted(payload.rglob('*')):
                    if f.is_file():z.write(f,f.relative_to(payload.parent).as_posix())
            report=verify(pending,runtime,ROOT)
            pending.replace(file)
        finally:pending.unlink(missing_ok=True)
    report.update(file=file.name,bytes=file.stat().st_size,sha256=hashfile(file))
    (args.out/'WINDOWS-ARTIFACT-VERIFICATION.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
if __name__=='__main__':main()
