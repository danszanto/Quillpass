// Run: node --no-warnings src/main/tlverify.check.mjs   (Node 24+ strips the TS types)
// The stand-in for gpg that checks TeX Live's catalogue signature, run with a real Perl (the managed TinyTeX's, or
// `perl` on PATH; skipped if there is none) against a real signed checksum file from tlnet (fixtures/tlpdb.sha512*).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VERIFIER, verifierEnv } from './tlverify.ts'

const tlperl = 'C:\\ProgramData\\GitPaper\\tex\\TinyTeX\\tlpkg\\tlperl\\bin\\perl.exe'
const perl = process.platform === 'win32' && existsSync(tlperl) ? tlperl : 'perl'
if (spawnSync(perl, ['-e', '1']).status !== 0) { console.log('tlverify.check: skipped (no perl)'); process.exit(0) }

const dir = mkdtempSync(join(tmpdir(), 'qp-tlv-'))
const fx = (f) => join(import.meta.dirname, 'fixtures', f)
const put = (name, data) => { const f = join(dir, name); writeFileSync(f, data); return f }
const pl = put('v.pl', VERIFIER)
const run = (sig, data) => {
  const st = join(dir, 'status')
  writeFileSync(st, '')
  const r = spawnSync(perl, [pl, '--homedir', dir, '--no-secmem-warning', '--status-file', st, '--verify', sig, data])
  return { code: r.status, status: readFileSync(st, 'utf8') }
}
const sig = readFileSync(fx('tlpdb.sha512.asc'), 'utf8')
const text = readFileSync(fx('tlpdb.sha512'), 'utf8')

// tlmgr checks that "gpg" runs
assert.equal(spawnSync(perl, [pl, '--version']).status, 0)

// the genuine signature, by TeX Live's signing subkey
let r = run(fx('tlpdb.sha512.asc'), fx('tlpdb.sha512'))
assert.equal(r.code, 0, r.status)
assert.match(r.status, /^\[GNUPG:\] GOODSIG D8F2F86057A857E42A88106A4CE1877E19438C70 /m)
// a text signature: the same text with Windows line ends is the same text
assert.equal(run(fx('tlpdb.sha512.asc'), put('crlf', text.replace(/\n/g, '\r\n'))).code, 0)

// a changed checksum is refused
r = run(fx('tlpdb.sha512.asc'), put('changed', text.replace(/^./, (c) => (c === '0' ? '1' : '0'))))
assert.equal(r.code, 1); assert.match(r.status, /BADSIG/)

// a forged signature that still passes the quick 2-byte hash check must fail the RSA check itself
const b64 = sig.split(/\r?\n/).filter((l, i, a) => i > a.findIndex((x) => x.trim() === '') && !/^=|^-----/.test(l)).join('')
const packet = Buffer.from(b64, 'base64')
packet[packet.length - 1] ^= 1 // the last byte of the RSA value
const armor = (p) => `-----BEGIN PGP SIGNATURE-----\n\n${p.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END PGP SIGNATURE-----\n`
r = run(put('forged.asc', armor(packet)), fx('tlpdb.sha512'))
assert.equal(r.code, 1); assert.match(r.status, /BADSIG/)

// a signature by a key that isn't TeX Live's is a bad signature. Never NO_PUBKEY, EXPKEYSIG or REVKEYSIG: tlmgr goes on
// with those (audit #26; tlverify-tlmgr.check.mjs runs tlmgr itself on one)
const other = Buffer.from(packet)
const at = other.indexOf(Buffer.from('D8F2F86057A857E42A88106A4CE1877E19438C70', 'hex'))
assert.ok(at > 0)
other[at + 19] ^= 0xff
r = run(put('other.asc', armor(other)), fx('tlpdb.sha512'))
assert.equal(r.code, 1); assert.match(r.status, /BADSIG/)
assert.doesNotMatch(VERIFIER.replace(/^#.*$/gm, ''), /NO_PUBKEY|EXPKEYSIG|REVKEYSIG|EXPSIG/)

// garbage is refused, not crashed on into a success
assert.notEqual(run(put('junk.asc', '-----BEGIN PGP SIGNATURE-----\n\nAAAA\n-----END PGP SIGNATURE-----\n'), fx('tlpdb.sha512')).code, 0)
assert.notEqual(run(join(dir, 'missing.asc'), fx('tlpdb.sha512')).code, 0)

// verifierEnv writes the verifier into the TeX tree and points TL_GNUPG at it
const env = verifierEnv(dir, 'P')
assert.equal(readFileSync(join(dir, 'tlpkg', 'quillpass', 'qp-gpg.pl'), 'utf8'), VERIFIER)
if (process.platform === 'win32') {
  assert.deepEqual([env.TL_GNUPG, env.PATH], ['qp-gpg', `${join(dir, 'tlpkg', 'quillpass')};P`])
  assert.ok(existsSync(join(dir, 'tlpkg', 'quillpass', 'qp-gpg.bat')))
} else {
  assert.equal(env.TL_GNUPG, `perl "${join(dir, 'tlpkg', 'quillpass', 'qp-gpg.pl')}"`)
}
console.log('tlverify.check: ok')
