#!/usr/bin/env python3
"""Package real Godot Windows export and pinned Electron runtime (unsigned)."""
import argparse, hashlib, json, pathlib, zipfile, struct, sys
ROOT=pathlib.Path(__file__).resolve().parents[1]
ELECTRON_SHA="995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3"
def sha(p):
    with open(p,"rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--godot-exe",required=True,type=pathlib.Path)
    p.add_argument("--electron",required=True,type=pathlib.Path)
    p.add_argument("--out",required=True,type=pathlib.Path)
    a=p.parse_args()
    if sha(a.electron)!=ELECTRON_SHA:raise ValueError("Electron SHA256 mismatch")
    with a.godot_exe.open("rb") as f:
        h=f.read(64); assert h[:2]==b"MZ";f.seek(struct.unpack_from("<I",h,60)[0]);assert f.read(6)==b"PE\0\0\x64\x86"
        f.seek(-4,2);assert f.read()==b"GDPC","Godot PCK trailer missing"
    front=ROOT/"frontend";assert (front/"dist/index.html").exists()
    prefix="LumaStage-Godot/"
    a.out.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(a.electron) as e,zipfile.ZipFile(a.out,"w",zipfile.ZIP_DEFLATED,compresslevel=3) as z:
        assert all(not n.startswith("/") and ".." not in pathlib.PurePosixPath(n).parts for n in e.namelist())
        for i in e.infolist():
            if not i.is_dir():z.writestr(prefix+("LumaStage.exe" if i.filename=="electron.exe" else i.filename),e.read(i))
        for d in ["dist","electron","licenses"]:
            for f in (front/d).rglob("*"):
                if f.is_file():z.write(f,prefix+"resources/app/"+f.relative_to(front).as_posix())
        z.write(front/"package.json",prefix+"resources/app/package.json")
        z.write(a.godot_exe,prefix+"resources/GodotBackend/LumaStageGodot.exe")
        for f in ["LICENSE.txt","COPYRIGHT.txt"]:
            z.write(ROOT/"Godot"/f,prefix+"resources/GodotBackend/"+f)
        z.write(ROOT/"README-Godot.md",prefix+"README-Godot.md")
        z.writestr(prefix+"BUILD-PROVENANCE.json",json.dumps({"godot":"4.6-stable","godot_export_sha256":sha(a.godot_exe),"electron_sha256":ELECTRON_SHA,"target":"Win64","windows_gpu_test":False,"signed":False},indent=2))
    with zipfile.ZipFile(a.out) as z:assert z.testzip() is None
    print("Windows package:", a.out.stat().st_size,sha(a.out))
if __name__=="__main__":main()
