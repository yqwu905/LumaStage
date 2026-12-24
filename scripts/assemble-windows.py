#!/usr/bin/env python3
"""Assemble a *real* cooked UE Win64 backend and the existing frontend.
Runs on Linux/Windows; never builds UE or claims DXR validation.
"""
from __future__ import annotations
import argparse, hashlib, json, os, pathlib, re, shutil, stat, struct, sys, zipfile
from contextlib import contextmanager
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parents[1]
ELECTRON_SHA = "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3"
PREFIX = "LumaStage-UE5/"
MAX_BACKEND = 20 * 1024**3
def sha(p):
    with open(p,"rb") as f: return hashlib.file_digest(f,"sha256").hexdigest()
def safe_name(name):
    if not name or "\\" in name or name.startswith("/") or ":" in name or len(name)>1024:
        raise ValueError(f"Unsafe archive entry {name!r}")
    parts=name.split("/")
    for p in parts:
        if not p or p in (".","..") or p[-1] in " ." or any(ord(c)<32 or c in '<>"|?*' for c in p):
            raise ValueError(f"Unsafe archive entry {name!r}")
        if p.split(".")[0].upper() in {"CON","PRN","AUX","NUL", *(f"COM{i}" for i in range(1,10)), *(f"LPT{i}" for i in range(1,10))}:
            raise ValueError(f"Reserved Windows path {name!r}")
    return name
class Files:
    def __init__(self,path,limit=MAX_BACKEND):
        self.path=pathlib.Path(path); self.z=None; self.rows={}
        count=0;total=0
        try:
            if self.path.is_dir():
                for p in sorted(self.path.rglob("*")):
                    if p.is_symlink():raise ValueError("Symlink not accepted")
                    if p.is_file():
                        n=safe_name(p.relative_to(self.path).as_posix());size=p.stat().st_size
                        self._add(n,p,size);total+=size;count+=1
            elif self.path.is_file() and zipfile.is_zipfile(self.path):
                self.z=zipfile.ZipFile(self.path)
                for i in self.z.infolist():
                    if i.is_dir():continue
                    n=safe_name(i.filename)
                    if stat.S_ISLNK(i.external_attr>>16) or i.flag_bits&1:raise ValueError("Symlink/encrypted ZIP not accepted")
                    self._add(n,i,i.file_size);total+=i.file_size;count+=1
            else:raise ValueError("Expected directory or ZIP file")
            if total>limit or count>100000:raise ValueError("Archive limit exceeded")
            self.total=total
        except:
            self.close();raise
    def _add(self,n,row,size):
        key=n.casefold()
        if key in self.rows:raise ValueError(f"Duplicate case insensitive path: {n}")
        self.rows[key]=(n,row,size)
    def names(self):return [v[0] for v in self.rows.values()]
    def size(self,name):return self.rows[name.casefold()][2]
    @contextmanager
    def open(self,n):
        _,r,_=self.rows[n.casefold()]
        with (self.z.open(r) if self.z else open(r,"rb")) as f:yield f
    def close(self):
        if self.z:self.z.close()
    def __enter__(self):return self
    def __exit__(self,*args):self.close()
def pe_x64(files,name):
    with files.open(name) as f:
        h=f.read(64)
        if len(h)!=64 or h[:2]!=b"MZ":raise ValueError(f"Missing PE magic: {name}")
        off=struct.unpack_from("<I",h,60)[0]
        if off<64 or off>2**20:raise ValueError(f"Invalid PE offset: {name}")
        f.seek(off);header=f.read(26)
        if len(header)<26 or header[:4]!=b"PE\0\0" or struct.unpack_from("<H",header,4)[0]!=0x8664 or struct.unpack_from("<H",header,24)[0]!=0x20b:
            raise ValueError(f"Expected x64 PE32+: {name}")
def locate_backend(files):
    names=files.names();lower={n.casefold():n for n in names}
    candidates=[]
    for n in names:
        if n.split("/")[-1].casefold()!="lumastageue.exe":continue
        prefix=n[:-len("LumaStageUE.exe")]
        game=prefix+"LumaStageUE/Binaries/Win64/"
        bins=[m for m in names if m.casefold().startswith(game.casefold()) and re.fullmatch(r"lumastageue(?:-win64-(?:shipping|development))?\.exe",m.split("/")[-1],re.I)]
        pakprefix=(prefix+"LumaStageUE/Content/Paks/").casefold()
        paks=[m for m in names if m.casefold().startswith(pakprefix) and m.lower().endswith((".pak",".utoc",".ucas"))]
        if bins and paks and any(m.casefold().startswith((prefix+"Engine/").casefold()) for m in names):
            candidates.append((n,prefix,bins,paks))
    if len(candidates)!=1:raise ValueError(f"Expected one staged UE Win64 root, found {len(candidates)}")
    launch,prefix,bins,paks=candidates[0]
    for n in [launch,*bins]:pe_x64(files,n)
    if not any(n.lower().endswith(".pak") for n in paks):raise ValueError("Missing cooked .pak")
    if any(files.size(n)<=0 for n in paks):raise ValueError("Empty cooked package")
    for suffix in (".utoc",".ucas"):
        other=".ucas" if suffix==".utoc" else ".utoc"
        for n in paks:
            if n.lower().endswith(suffix) and (n[:-len(suffix)]+other).casefold() not in lower:
                raise ValueError(f"Incomplete IoStore pair: {n}")
    members=[n for n in names if n.casefold().startswith(prefix.casefold())]
    return prefix,launch,bins,members
def copy_entry(out,destination,files,src):
    with files.open(src) as fi,out.open(destination,"w",force_zip64=True) as fo:
        shutil.copyfileobj(fi,fo,1024*1024)
def verify_frontend(front):
    for n in ["dist/index.html","electron/main.cjs","electron/ue-bridge.cjs","package.json"]:
        if not (front/n).is_file():raise ValueError("Missing frontend build: "+n)
    pkg=json.loads((front/"package.json").read_text())
    if pkg.get("name")!="lumastage-ue5" or pkg.get("main")!="electron/main.cjs":raise ValueError("Wrong frontend project")
    vision=front/"dist/vision/SHA256SUMS"
    for line in vision.read_text().splitlines():
        if line.strip():
            digest,rel=line.split(maxsplit=1)
            rel=safe_name(rel.lstrip("*"))
            if sha(vision.parent/rel)!=digest:raise ValueError("Vision asset hash mismatch: "+rel)
    return pkg["version"]
def combine(backend,electron,front,outfile,receipt=None,origin=None,revision=None,engine_version=None,configuration=None):
    backend=pathlib.Path(backend);electron=pathlib.Path(electron);front=pathlib.Path(front);outfile=pathlib.Path(outfile)
    if sha(electron)!=ELECTRON_SHA:raise ValueError("Official Electron Windows runtime SHA mismatch")
    version=verify_frontend(front)
    if receipt:
        prov=json.loads(pathlib.Path(receipt).read_text(encoding="utf-8-sig"))
        if prov.get("schema")!=1 or prov.get("status")!="uat_success" or prov.get("target")!="Win64":raise ValueError("Invalid UAT receipt")
        if prov.get("runtime_dxr_verified") is not False:raise ValueError("UAT receipt cannot assert DXR verification")
        if not re.fullmatch(r"5\.(?:8|9|[1-9][0-9])\.\d+",str(prov.get("engine_version",""))):raise ValueError("Unexpected UE engine version")
        if prov.get("configuration") not in ("Development","Shipping"):raise ValueError("Invalid configuration")
        provenance_type="uat_receipt"
    else:
        if not (origin and revision and engine_version and configuration):raise ValueError("External cooked artifact requires origin, source revision, engine version, configuration")
        if configuration not in ("Development","Shipping"):raise ValueError("Invalid configuration")
        if not re.fullmatch(r"5\.(?:8|9|[1-9][0-9])\.\d+",engine_version):raise ValueError("Unexpected UE engine version")
        prov={"status":"external_cooked_artifact_metadata_supplied","target":"Win64","origin":origin,"revision":revision,"engine_version":engine_version,"configuration":configuration}
        provenance_type="external_metadata_not_independent_build_verification"
    if outfile.exists():raise ValueError("Output exists; refuse overwriting")
    outfile.parent.mkdir(parents=True,exist_ok=True);part=outfile.with_suffix(outfile.suffix+".partial")
    if part.exists():raise ValueError("Partial output already exists")
    try:
        with Files(backend) as ue, Files(electron,2*1024**3) as rt:
            prefix,launcher,bins,members=locate_backend(ue)
            pe_x64(rt,"electron.exe")
            manifest={"schema":1,"frontend_version":version,"backend_provenance":prov,"provenance_type":provenance_type,"runtime_dxr_verified":False,"release_status":"BUILD_ARTIFACT_NEEDS_WINDOWS_GPU_ACCEPTANCE","electron_sha256":ELECTRON_SHA,"backend_zip_sha256":sha(backend) if backend.is_file() else None,"backend_files":len(members),"created_utc":datetime.now(timezone.utc).isoformat()}
            written=set()
            def reserve(n):
                safe_name(n)
                if n.casefold() in written:raise ValueError("Collision: "+n)
                written.add(n.casefold());return n
            with zipfile.ZipFile(part,"x",zipfile.ZIP_DEFLATED,compresslevel=3,allowZip64=True) as z:
                for n in rt.names():
                    if n.casefold()=="resources/default_app.asar":continue
                    dest="LumaStage-UE5.exe" if n.casefold()=="electron.exe" else n
                    copy_entry(z,reserve(PREFIX+dest),rt,n)
                for n in members:copy_entry(z,reserve(PREFIX+"resources/UEBackend/"+n[len(prefix):]),ue,n)
                for folder in ("dist","electron"):
                    for p in sorted((front/folder).rglob("*")):
                        if p.is_symlink():raise ValueError("Frontend symlink")
                        if p.is_file():z.write(p,reserve(PREFIX+"resources/app/"+p.relative_to(front).as_posix()))
                z.write(front/"package.json",reserve(PREFIX+"resources/app/package.json"))
                for n in ("README-UE5.md","ACCEPTANCE.md"):
                    z.write(ROOT/n,reserve(PREFIX+n))
                for p in sorted((front/"licenses").glob("*")):
                    if p.is_file():z.write(p,reserve(PREFIX+"licenses/"+p.name))
                z.write(ROOT/"Unreal/Plugins/glTFRuntime/LICENSE",reserve(PREFIX+"licenses/glTFRuntime-MIT.txt"))
                z.writestr(reserve(PREFIX+"BUILD-PROVENANCE.json"),json.dumps(manifest,indent=2))
        with zipfile.ZipFile(part) as z:
            if z.testzip() is not None:raise ValueError("Final ZIP CRC failed")
            assert PREFIX+"LumaStage-UE5.exe" in z.namelist()
            assert PREFIX+"resources/UEBackend/LumaStageUE.exe" in z.namelist()
        part.replace(outfile)
        result={**manifest,"zip":outfile.name,"size_bytes":outfile.stat().st_size,"sha256":sha(outfile)}
        outfile.with_suffix(".json").write_text(json.dumps(result,indent=2)+"\n")
        print(json.dumps(result,indent=2))
    finally:part.unlink(missing_ok=True)
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--backend",required=True);p.add_argument("--electron",required=True);p.add_argument("--frontend",default=str(ROOT/"frontend"));p.add_argument("--out",required=True)
    p.add_argument("--receipt");p.add_argument("--origin");p.add_argument("--revision");p.add_argument("--engine-version");p.add_argument("--configuration")
    a=p.parse_args();combine(a.backend,a.electron,a.frontend,a.out,a.receipt,a.origin,a.revision,a.engine_version,a.configuration)
