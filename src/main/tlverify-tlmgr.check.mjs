// Run: node --no-warnings src/main/tlverify-tlmgr.check.mjs   (Node 24+ strips the TS types)
// What tlmgr itself does with a package repository signed by a key that isn't TeX Live's (security audit #26). A tiny
// local repository, and `install --dry-run`: nothing is downloaded or installed. Skipped without the managed TinyTeX.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { VERIFIER } from './tlverify.ts'

const win = process.platform === 'win32'
const binDir = process.env.GP_TINYTEX_BIN ?? (win ? 'C:\\ProgramData\\GitPaper\\tex\\TinyTeX\\bin\\windows' : '')
const root = dirname(dirname(binDir || '.'))
const tlmgrPl = join(root, 'texmf-dist', 'scripts', 'texlive', 'tlmgr.pl')
if (!binDir || !existsSync(tlmgrPl)) { console.log('tlverify-tlmgr.check: skipped (no managed TinyTeX)'); process.exit(0) }
const perl = win ? join(root, 'tlpkg', 'tlperl', 'bin', 'perl.exe') : 'perl'

const dir = mkdtempSync(join(tmpdir(), 'qp-repo-'))
const pkg = join(dir, 'tlpkg')
mkdirSync(pkg); mkdirSync(join(dir, 'archive'))
const release = readFileSync(join(root, 'tlpkg', 'texlive.tlpdb'), 'utf8').match(/^depend release\/(\d{4})/m)[1]
const db = `name 00texlive.config
category TLCore
revision 1
depend minrelease/2016
depend release/${release}
depend container_format/xz
depend container_split_doc_files/1
depend container_split_src_files/1

name qp-foreign
category Package
revision 1
shortdesc A package from a repository TeX Live did not sign
containersize 100
containerchecksum ${'0'.repeat(128)}
runfiles size=1
 texmf-dist/tex/latex/qp-foreign/qp-foreign.sty

`
writeFileSync(join(pkg, 'texlive.tlpdb'), db)
writeFileSync(join(pkg, 'texlive.tlpdb.sha512'), `${createHash('sha512').update(db).digest('hex')}  texlive.tlpdb\n`)
// TeX Live's real signature with another issuer in it: what a signature by someone else's key looks like to a verifier
const [head, body] = readFileSync(join(import.meta.dirname, 'fixtures', 'tlpdb.sha512.asc'), 'utf8').replace(/\r/g, '').split('\n\n')
const packet = Buffer.from(body.split('\n').filter((l) => !/^=|^-----/.test(l)).join(''), 'base64')
packet[packet.indexOf(Buffer.from('D8F2F86057A857E42A88106A4CE1877E19438C70', 'hex')) + 19] ^= 0xff
writeFileSync(join(pkg, 'texlive.tlpdb.sha512.asc'), `${head}\n\n${packet.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END PGP SIGNATURE-----\n`)

function tlmgr(name, verifier) {
  const d = join(dir, name)
  mkdirSync(d)
  writeFileSync(join(d, 'v.pl'), verifier)
  if (win) writeFileSync(join(d, `${name}.bat`), `@"${perl}" "%~dp0v.pl" %*\r\n@exit /b %ERRORLEVEL%\r\n`)
  else chmodSync(join(d, 'v.pl'), 0o755)
  const env = {
    ...process.env, TL_GNUPG: win ? name : `perl "${join(d, 'v.pl')}"`,
    ...(win ? { PERL5LIB: join(root, 'tlpkg', 'tlperl', 'lib') } : {}),
    PATH: [d, ...(win ? [dirname(perl)] : []), binDir, process.env.PATH].join(delimiter)
  }
  const r = spawnSync(perl, [tlmgrPl, '--verify-repo=all', '--repository', dir, 'install', '--dry-run', 'qp-foreign'], { env, encoding: 'utf8', timeout: 120_000 })
  return { code: r.status, output: r.stdout + r.stderr }
}

// the control: with an honest NO_PUBKEY tlmgr would go on, which is why the verifier never says it
const naive = tlmgr('qpnaive', VERIFIER.replace(/BADSIG (?=".*not a TeX Live key)/, 'NO_PUBKEY '))
assert.match(naive.output, /not verified: pubkey missing[^]*install: qp-foreign/, naive.output)
// ours: tlmgr refuses the repository
const ours = tlmgr('qpours', VERIFIER)
assert.notEqual(ours.code, 0, ours.output)
assert.doesNotMatch(ours.output, /install: qp-foreign/, ours.output)
assert.match(ours.output, /signature/i, ours.output)
console.log('tlverify-tlmgr.check: ok')
if (process.env.SHOW) console.log(naive.output, '\n---\n', ours.output)
