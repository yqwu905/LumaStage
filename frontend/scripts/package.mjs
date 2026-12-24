// Build Mac app archives on macOS or Linux/x86_64. No certificate or web service required.
// Vite must already have built dist/. npm run mac performs both steps.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { tmpdir } from 'node:os'
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, mkdtempSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const input = resolve(process.env.LUMASTAGE_INPUT || root)
const output = resolve(process.env.LUMASTAGE_OUTPUT || join(root,'release'))
const cache = resolve(process.env.LUMASTAGE_CACHE || join(root,'.cache'))
const python = process.env.PYTHON || 'python3'
const electron = '45.8.2'
const targets = {
  arm64:'4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
  x64:'5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f'
}
const arches = process.env.LUMASTAGE_ARCH ? [process.env.LUMASTAGE_ARCH] : Object.keys(targets)
if (!arches.every(arch => Object.hasOwn(targets, arch))) throw new Error('LUMASTAGE_ARCH must be arm64 or x64')
const cmd = (bin,args) => execFileSync(bin,args,{cwd:root,stdio:'inherit'})
const hash = async path => {
  const sha = createHash('sha256')
  for await (const section of createReadStream(path, {highWaterMark:4*1024*1024})) sha.update(section)
  return sha.digest('hex')
}
async function cached(file,url,expected) {
  const path = join(cache,file)
  if (!existsSync(path)) {
    console.log('Fetching ' + file)
    const tmp = mkdtempSync(join(cache,'download-'))
    try {
      const temp = join(tmp,file)
      cmd('curl',['--proto','=https','--proto-redir','=https','--fail','--silent','--show-error','--location',
                  '--retry','3','--connect-timeout','20','--max-time','900','--output',temp,url])
      if (await hash(temp) !== expected) throw new Error('SHA-256 mismatch on download: ' + file)
      renameSync(temp,path)
    } finally { rmSync(tmp,{recursive:true,force:true}) }
  }
  if (await hash(path) !== expected) throw new Error('SHA-256 mismatch in cache: ' + path)
  return path
}

for (const rel of ['README.md','docs','dist/index.html','electron/main.cjs','package.json','scripts/AppIcon.icns']) {
  if (!existsSync(join(input,rel))) throw new Error('Missing build input ' + join(input,rel))
}
const version = JSON.parse(readFileSync(join(input,'package.json'),'utf8')).version
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a three-part numeric package version')
mkdirSync(cache, {recursive:true})
mkdirSync(output, {recursive:true})
let signer
if (process.platform === 'darwin') {
  signer = '/usr/bin/codesign'
} else if (process.platform === 'linux' && process.arch === 'x64') {
  const basename = 'apple-codesign-0.29.0-x86_64-unknown-linux-musl'
  const file = basename + '.tar.gz'
  const archive = await cached(file,
    'https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/0.29.0/' + file,
    'dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002')
  signer = join(cache,basename,'rcodesign')
  if (!existsSync(signer)) cmd('tar',['-xzf',archive,'-C',cache,basename+'/rcodesign'])
  if (await hash(signer) !== 'dab9a7465f96aba3c81e793775510f745b91a46b6418e89f7317b5d8fc7bcea2')
    throw new Error('Unexpected rcodesign binary')
} else throw new Error('Build on macOS or x86_64 Linux')

for (const arch of arches) {
  const file = 'electron-v' + electron + '-darwin-' + arch + '.zip'
  const archive = await cached(file,'https://github.com/electron/electron/releases/download/v'+electron+'/'+file, targets[arch])
  const temp = mkdtempSync(join(tmpdir(),'lumastage-package-'))
  try {
    console.log('Building LumaStage ' + version + ' / macOS ' + arch)
    const staging = join(temp,'payload')
    const runtime = join(temp,file)
    copyFileSync(archive,runtime)
    cmd('unzip',['-q',runtime,'-d',staging])
    const name = 'LumaStage-mac-' + arch + '.zip'
    const artifact = join(temp,name)
    cmd(python,[join(root,'scripts/verify-mac.py'),artifact,'--arch',arch,
      '--build',staging,'--input',input,'--signer',signer])
    const destination = join(output,name)
    const checksum = await hash(artifact)
    const pending = mkdtempSync(join(output,'.publish-'))
    try {
      const checked = join(pending,name)
      copyFileSync(artifact,checked)
      if (await hash(checked) !== checksum) throw new Error('Failed copy verification for ' + name)
      renameSync(checked,destination)
    } finally { rmSync(pending,{recursive:true,force:true}) }
    console.log(checksum + '  ' + destination)
  } finally { rmSync(temp,{recursive:true,force:true}) }
}
