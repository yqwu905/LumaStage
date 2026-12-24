"""Validate a packaged LumaStage ZIP. --build is used internally by package.mjs.
Requires Python 3.9+. No third party Python packages are used.
"""
import argparse
import hashlib
import json
import os
import plistlib
import posixpath
import shutil
import stat
import struct
import subprocess
import sys
import zipfile
from pathlib import Path, PurePosixPath

APP = 'LumaStage.app'
ID = 'studio.lumastage.app'
CPU = {'arm64': 0x100000C, 'x64': 0x1000007}
MAGIC64 = b'\xcf\xfa\xed\xfe'
PREFIX = APP + '/Contents/'
FRAME = 'Frameworks/Electron Framework.framework/Versions/A/'
PAYLOAD = PREFIX + 'Resources/app/'
DIST = PAYLOAD + 'dist/'

def need(condition, message):
    if not condition:
        raise ValueError(message)

def run(*cmd):
    proc = subprocess.run([str(arg) for arg in cmd], stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if proc.returncode:
        print(proc.stdout[-3500:], file=sys.stderr)
        raise RuntimeError(f'{cmd[0]} failed with status {proc.returncode} ({cmd[-1]})')

def write_info(path, changes, remove=()):
    info = plistlib.loads(path.read_bytes())
    for k in remove:
        info.pop(k, None)
    info.update(changes)
    path.write_bytes(plistlib.dumps(info))

def prepare(folder, src):
    app = folder / APP
    (folder / 'Electron.app').rename(app)
    contents = app / 'Contents'
    resources = contents / 'Resources'
    (resources / 'default_app.asar').unlink()
    (resources / 'electron.icns').unlink()
    shutil.copyfile(src / 'scripts/AppIcon.icns', resources / 'AppIcon.icns')
    package = json.loads((src / 'package.json').read_text())
    version = package['version']
    write_info(contents / 'Info.plist', {
        'CFBundleName':'LumaStage', 'CFBundleDisplayName':'LumaStage', 'CFBundleIdentifier':ID,
        'CFBundleIconFile':'AppIcon.icns', 'CFBundleShortVersionString':version,
        'CFBundleVersion':version, 'LSApplicationCategoryType':'public.app-category.photography'
    }, ['ElectronAsarIntegrity', 'NSAudioCaptureUsageDescription', 'NSBluetoothAlwaysUsageDescription',
        'NSBluetoothPeripheralUsageDescription', 'NSCameraUsageDescription','NSMicrophoneUsageDescription'])
    for path in (contents/'Frameworks').glob('Electron Helper*.app/Contents/Info.plist'):
        name = path.parents[1].stem
        role = name.removeprefix('Electron Helper').strip(' ()').lower()
        write_info(path, {'CFBundleExecutable':name,
            'CFBundleIdentifier':ID+'.helper'+('.'+role if role else '')})
    base = resources / 'app'
    (base/'electron').mkdir(parents=True)
    for part in ('main.cjs','preload.cjs','ai-api.cjs'):
        shutil.copyfile(src/'electron'/part, base/'electron'/part)
    shutil.copytree(src/'dist', base/'dist', copy_function=shutil.copyfile)
    data = {k:package[k] for k in ('name','productName','version','description','author','main') if k in package}
    (base/'package.json').write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')
    (folder/'version').rename(folder/'Electron-version.txt')
    shutil.copyfile(src/'README.md', folder/'README.md')
    shutil.copytree(src/'docs', folder/'docs', ignore=shutil.ignore_patterns('.DS_Store','*.mp4','*.mov'))
    if (src/'licenses').is_dir():
        shutil.copytree(src/'licenses', folder/'licenses', ignore=shutil.ignore_patterns('.DS_Store'))
    return app

def binaries(app):
    for item in app.rglob('*'):
        if item.is_symlink() or not item.is_file():
            continue
        with item.open('rb') as stream:
            if stream.read(4) == MAGIC64:
                yield item

def sign(app, tool):
    if sys.platform == 'darwin':
        # Sign inner code before sealing enclosing frameworks and applications.
        scopes = [p for p in app.rglob('*') if p.suffix in ('.app','.framework') and not p.is_symlink()]
        for part in [*binaries(app), *sorted(scopes,key=lambda x:-len(x.parts)), app]:
            run(tool, '--force','--sign','-','--timestamp=none',part)
        run(tool, '--verify','--deep','--strict','--verbose=2',app)
        print('Apple codesign ad hoc signature and local strict verification passed.', flush=True)
    else:
        run(tool, 'sign', '--config-file', '/dev/null', '--timestamp-url', 'none', app)
        # Ad hoc signing intentionally has no CMS certificate. rcodesign verify
        # expects CMS, so check the actual CodeDirectory pages below instead.
        print('rcodesign finished. Verifying embedded ad hoc signatures from the output ZIP.', flush=True)

def pack(folder, output):
    # ZIP Unix file types, symlinks and modes are needed by Finder's Archive Utility.
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED, compresslevel=1, strict_timestamps=False) as archive:
        for path in sorted(folder.rglob('*')):
            rel = path.relative_to(folder).as_posix()
            if path.is_symlink():
                entry = zipfile.ZipInfo(rel)
                entry.create_system = 3
                entry.external_attr = (stat.S_IFLNK | 0o777) << 16
                archive.writestr(entry, os.readlink(path).encode())
            else:
                archive.write(path, rel)

def check_directory(data, offset, length, special):
    # Apple's open xnu/osfmk/kern/cs_blobs.h. The ad hoc format authenticates
    # no identity. Check standard page hashes, not Gatekeeper or notarization.
    magic, size, count = struct.unpack_from('>III',data,offset)
    need(magic==0xfade0cc0 and size<=length and 0<count<100, 'Malformed signature')
    slots = dict(struct.unpack_from('>II',data,offset+12+i*8) for i in range(count))
    base = offset+slots[0]
    tag, length, _, flags, table, _, n_special, n_code, limit, width, method, _, log_size = struct.unpack_from(
        '>9I4B',data,base)
    need(tag==0xfade0c02 and flags & 2, 'Expected an ad hoc CodeDirectory')
    need(limit==offset and table+n_code*width<=length, 'Invalid signed extent')
    digest = {1:hashlib.sha1,2:hashlib.sha256,3:hashlib.sha256,4:hashlib.sha384}[method]
    need(width == (20 if method==3 else digest().digest_size), 'Malformed digest')
    step = 1<<log_size if log_size else limit
    need((limit+step-1)//step==n_code, 'Wrong CodeDirectory page count')
    for i in range(n_code):
        block = data[i*step:min((i+1)*step,limit)]
        pos = base+table+i*width
        need(digest(block).digest()[:width]==data[pos:pos+width], 'CodeDirectory page hash mismatch')
    for slot,resource in special.items():
        pos = base+table-slot*width
        need(slot<=n_special and digest(resource).digest()[:width]==data[pos:pos+width],
             f'CodeDirectory special slot {slot} mismatch')

def inspect_mach(header, expected, special):
    size = len(header)
    magic, cpu, _, _, ncmds, cmdsize, _, _ = struct.unpack_from('<4s7I', header)
    need(magic == MAGIC64 and cpu == CPU[expected], 'Wrong CPU type, expected '+expected)
    need(len(header) >= 32+cmdsize, 'Mach-O load commands truncated')
    offset = 32
    for _ in range(ncmds):
        kind, length = struct.unpack_from('<II',header,offset)
        if kind == 0x1d:  # LC_CODE_SIGNATURE
            start, amount = struct.unpack_from('<II',header,offset+8)
            need(start > 0 and amount > 0 and start + amount <= size, 'Invalid signature length')
            check_directory(memoryview(header), start, amount, special)
            return
        need(length>=8, 'Invalid Mach-O load command')
        offset += length
    raise ValueError('Missing LC_CODE_SIGNATURE')

def verify(archive_path, arch=None):
    with zipfile.ZipFile(archive_path) as z:
        entries = set(z.namelist())
        need(len(entries) == len(z.infolist()), 'Duplicate ZIP entry')
        need(z.testzip() is None, 'ZIP CRC failure')
        info = plistlib.loads(z.read(PREFIX + 'Info.plist'))
        need(info['CFBundleIdentifier']==ID and info['CFBundleExecutable']=='Electron','Wrong entry point')
        need('ElectronAsarIntegrity' not in info, 'Stale asar metadata')
        need(PREFIX+'Resources/default_app.asar' not in entries, 'Stale Electron sample app')
        icon = z.read(PREFIX+'Resources/'+info['CFBundleIconFile'])
        need(icon[:4]==b'icns' and struct.unpack_from('>I',icon,4)[0]==len(icon), 'Invalid app icon')
        manifest = json.loads(z.read(PAYLOAD+'package.json'))
        need(manifest['main']=='electron/main.cjs' and manifest['version']==info['CFBundleVersion'], 'Wrong app manifest')
        required = ['LICENSE','LICENSES.chromium.html','README.md','Electron-version.txt',
            PREFIX+'_CodeSignature/CodeResources',PREFIX+'MacOS/Electron',PREFIX+FRAME+'Electron Framework',
            PAYLOAD+'electron/main.cjs',PAYLOAD+'electron/preload.cjs',PAYLOAD+'electron/ai-api.cjs',DIST+'index.html',DIST+'avatar/figure.bin',DIST+'avatar/figure.json',
            DIST+'vision/pose_landmarker_full.task',DIST+'vision/hand_landmarker.task',
            DIST+'vision/wasm/vision_wasm_internal.wasm',DIST+'vision/wasm/vision_wasm_nosimd_internal.wasm',
            DIST+'licenses/Lensfun-COPYING.CC_BY-SA_3.0.txt']
        for name in required:
            need(z.getinfo(name).file_size>0, 'Missing or empty '+name)
        need(any(n.startswith('docs/') and n.endswith('.md') for n in entries), 'Documentation missing')
        need(z.read('Electron-version.txt').decode().strip()=='45.8.2', 'Wrong Electron version')
        for row in z.read(DIST+'vision/SHA256SUMS').decode().splitlines():
            if not row.strip():
                continue
            expected, name = row.split(maxsplit=1)
            need(hashlib.sha256(z.read(DIST+'vision/'+name)).hexdigest()==expected, 'Vision asset mismatch '+name)
        if arch is None:
            mach = z.read(PREFIX+'MacOS/Electron')
            arch = next(k for k,v in CPU.items() if struct.unpack_from('<I',mach,4)[0] == v)
        links, tools, signed = 0, 0, 0
        for zi in z.infolist():
            name = zi.filename
            need(not name.startswith('/') and '..' not in PurePosixPath(name).parts,'Unsafe ZIP path')
            mode = zi.external_attr >> 16
            if stat.S_ISLNK(mode):
                dest = z.read(name).decode()
                target = posixpath.normpath(posixpath.join(posixpath.dirname(name),dest))
                need(target.startswith(PREFIX) and not dest.startswith('/'), 'Unsafe symlink '+name)
                target = target.replace('/Versions/Current/','/Versions/A/')
                need(target in entries or target+'/' in entries, 'Broken symlink '+name)
                links += 1
            elif name.endswith('/_CodeSignature/CodeResources'):
                seal = plistlib.loads(z.read(name))
                need('files2' in seal, 'Missing resource seal '+name)
                if name==PREFIX+'_CodeSignature/CodeResources':
                    for resource in ['Resources/app/package.json','Resources/app/dist/index.html',
                                     'Resources/app/electron/main.cjs','Resources/app/electron/preload.cjs','Resources/app/electron/ai-api.cjs','Resources/AppIcon.icns']:
                        record = seal['files2'].get(resource, {})
                        need(record.get('hash2') == hashlib.sha256(z.read(PREFIX+resource)).digest(),
                            'Resource seal mismatch '+resource)
                signed += 1
            elif name.startswith(PREFIX) and not zi.is_dir():
                with z.open(zi) as stream:
                    if stream.read(4) == MAGIC64:
                        need(mode & 0o111, 'Lost executable permission '+name)
                        special = {}
                        if name == PREFIX+'MacOS/Electron':
                            special = {1:z.read(PREFIX+'Info.plist'),3:z.read(PREFIX+'_CodeSignature/CodeResources')}
                        inspect_mach(z.read(zi),arch,special)
                        tools += 1
        need(links>=14 and tools>=14 and signed>=9, f'Incomplete app: links {links}, Mach-O {tools}, seals {signed}')
        print(f'{archive_path.name} OK | {arch} | macOS >= {info["LSMinimumSystemVersion"]} | '
              f'{len(entries)} entries | {tools} Mach-O | {links} symlinks | {signed} seals | CRC and model hashes OK')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive',type=Path)
    parser.add_argument('--arch',choices=CPU.keys())
    parser.add_argument('--build',type=Path,help=argparse.SUPPRESS)
    parser.add_argument('--input',type=Path,help=argparse.SUPPRESS)
    parser.add_argument('--signer',type=Path,help=argparse.SUPPRESS)
    options=parser.parse_args()
    if options.build:
        bundle = prepare(options.build, options.input)
        sign(bundle, options.signer)
        pack(options.build,options.archive)
    verify(options.archive,options.arch)
