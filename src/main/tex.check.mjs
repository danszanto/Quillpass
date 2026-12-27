// Run: node --no-warnings src/main/tex.check.mjs   (Node 24+ strips the TS types)
import assert from 'node:assert/strict'
import http from 'node:http'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { managedDirs, downloadVerified, pickAsset, texStatus } from './tex.ts'

// ── asset selection ──
const names = ['TinyTeX-0-windows-v1.0.exe', 'TinyTeX-windows-v1.0.exe', 'TinyTeX-1-windows-v1.0.exe',
  'TinyTeX-1-darwin-v1.0.tar.xz', 'TinyTeX-1-linux-x86_64-v1.0.tar.xz', 'TinyTeX-1-linux-arm64-v1.0.tar.xz', 'TinyTeX-1-linuxmusl-x86_64-v1.0.tar.xz']
const assets = names.map((name) => ({ name, browser_download_url: `https://x/${name}` }))
assert.equal(pickAsset(assets, 'win32', 'x64').name, 'TinyTeX-1-windows-v1.0.exe')
assert.equal(pickAsset(assets, 'darwin', 'arm64').name, 'TinyTeX-1-darwin-v1.0.tar.xz')
assert.equal(pickAsset(assets, 'linux', 'x64').name, 'TinyTeX-1-linux-x86_64-v1.0.tar.xz')
assert.equal(pickAsset(assets, 'linux', 'arm64').name, 'TinyTeX-1-linux-arm64-v1.0.tar.xz')
assert.equal(pickAsset(assets, 'freebsd', 'x64'), undefined)

// ── install location: clean userData is used as-is, otherwise a space-free fallback ──
assert.deepEqual(managedDirs('/home/ann/.config/gitpaper', 'linux', {}, '/home/ann'), [join('/home/ann/.config/gitpaper', 'tex')])
const winUserData = 'C:\\Users\\Ann Lee\\AppData\\Roaming\\gitpaper'
assert.ok(winUserData.includes('\\Ann Lee\\'), 'test input must keep its backslashes')
for (const env of [{ ProgramData: 'C:\\ProgramData' }, {}]) { // no env var → the default
  const [own, old] = managedDirs(winUserData, 'win32', env, 'C:\\Users\\Ann Lee')
  assert.match(own, /^C:\\ProgramData[\\/]Quillpass-[0-9a-f]{8}[\\/]tex$/); assert.equal(old, join('C:\\ProgramData', 'GitPaper', 'tex'))
  assert.notEqual(own, managedDirs(winUserData.replace('Ann', 'Bob'), 'win32', env, '')[0], 'each user has a folder of their own')
}
assert.deepEqual(managedDirs('/Users/ann/Library/Application Support/gitpaper', 'darwin', {}, '/Users/ann'), [join('/Users/ann', 'Library/GitPaper', 'tex')])
assert.deepEqual(managedDirs('/home/ánn/.config/gitpaper', 'linux', {}, '/home/ánn'), [join('/home/ánn', '.gitpaper', 'tex')])

// ── detection: managed copy wins, then PATH, else nothing ──
const root = mkdtempSync(join(tmpdir(), 'gp-tex-'))
const exe = process.platform === 'win32' ? 'pdflatex.exe' : 'pdflatex'
const fakeBin = (dir) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, exe), '') }
const managed = join(root, 'managed'), sys = join(root, 'MiKTeX', 'bin')
assert.deepEqual(texStatus(managed, ''), { found: false, source: null, distro: null, binDir: null })
fakeBin(sys)
let st = texStatus(managed, sys)
assert.equal(st.source, 'system'); assert.equal(st.distro, 'miktex'); assert.equal(st.binDir, sys)
fakeBin(join(managed, '.TinyTeX', 'bin', 'x86_64-linux'))
st = texStatus(managed, sys)
assert.equal(st.source, 'managed'); assert.equal(st.distro, 'tinytex')

// ── download: progress, checksum accept/reject (local server, no internet) ──
const body = Buffer.alloc(300_000, 'tex')
const sha = createHash('sha256').update(body).digest('hex')
const server = http.createServer((_, res) => { res.setHeader('content-length', body.length); res.end(body) })
await new Promise((r) => server.listen(0, r))
const url = `http://127.0.0.1:${server.address().port}/f`
const dest = join(root, 'dl.bin')
let last = null
await downloadVerified(url, dest, sha, (f) => { last = f })
assert.equal(last, 1); assert.deepEqual(readFileSync(dest), body)
await assert.rejects(downloadVerified(url, dest, 'deadbeef', () => {}), /CHECKSUM_MISMATCH/)
assert.equal(existsSync(dest), false) // a file that fails verification is deleted, never kept
server.close()
console.log('tex.check: ok')
