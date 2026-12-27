// Run: node --no-warnings src/main/packages.check.mjs   (Node 24+ strips the TS types)
// Pure parts always run. If Quillpass's managed TinyTeX is installed (or GP_TINYTEX_BIN points at one),
// read-only live checks also run: kpsewhich lookups and a tlmgr search / `install --dry-run` — nothing
// is ever installed by this check.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureFiles, finishWindowsSelfUpdate, hasTlmgr, missingFiles, missingFromMessages, needsSelfUpdate, parseInstalled, parseSearch, pickPackages, relocateMissing, scanPackages, tlmgrReason } from './packages.ts'

const root = mkdtempSync(join(tmpdir(), 'gp-pkg-'))
const write = (rel, text) => { mkdirSync(join(root, rel, '..'), { recursive: true }); writeFileSync(join(root, rel), text) }

// ── scanPackages: documentclass, packages (options, lists, RequirePackage), bst; skips comments & own files ──
write('main.tex', [
  '\\documentclass[12pt]{acmart}',
  '% \\usepackage{commented}',
  '\\usepackage[utf8]{inputenc}',
  '\\usepackage{tikz, amsmath ,  siunitx}',
  '\\RequirePackage{lipsum}',
  '\\usepackage{styles/local}',
  '\\bibliographystyle{IEEEtran}',
  '100\\% \\usepackage{afterpercent}'
].join('\n'))
const outside = join(mkdtempSync(join(tmpdir(), 'gp-pkg-out-')), 'x.tex') // a link in the paper isn't read (security audit #33)
writeFileSync(outside, '\\usepackage{linked}')
try { symlinkSync(outside, join(root, 'link.tex')) } catch { /* symlinks not allowed here */ }
write('sections/a.tex', '\\usepackage{booktabs}\n')
write('.git/ignored.tex', '\\usepackage{ingit}\n')
assert.deepEqual(scanPackages(root).sort(), [
  'IEEEtran.bst', 'acmart.cls', 'afterpercent.sty', 'amsmath.sty', 'booktabs.sty', 'inputenc.sty', 'lipsum.sty', 'siunitx.sty', 'tikz.sty'
].sort())

// ── an out-of-date tlmgr (real output, TinyTeX on Windows, 2026-11): recognised, and the reason is the real one ──
{
  const stale = [
    '===============================================================================',
    'tlmgr itself needs to be updated.',
    'Please do this via either',
    '  tlmgr update --self',
    'or by getting the latest updater for Unix-ish systems:',
    '  https://mirror.ctan.org/systems/texlive/tlnet/update-tlmgr-latest.sh',
    'and/or Windows systems:',
    '  https://mirror.ctan.org/systems/texlive/tlnet/update-tlmgr-latest.exe',
    'Then continue with other updates as usual.',
    '===============================================================================',
    'tlmgr.pl: Terminating; please see warning above!',
    'tlmgr.pl: package repository https://tlnet.yihui.org (verified)'
  ].join('\n')
  assert.equal(needsSelfUpdate(stale), true)
  assert.equal(tlmgrReason(stale), "TinyTeX's package manager (tlmgr) needs to update itself first", 'not the separator lines the old message showed')
  assert.equal(needsSelfUpdate('[1/1, ??:??/??:??] install: subfig [5k]\nrunning mktexlsr ...\ndone running mktexlsr.'), false)
  assert.equal(tlmgrReason('tlmgr.pl: package repository https://x (verified)\ntlmgr.pl: cannot download: Connection refused'), 'cannot download: Connection refused', 'the line that says why')
  assert.match(tlmgrReason('tlmgr.pl: package repository https://x (not verified: pubkey missing)\n[1/1, ??:??/??:??] install: subfig [5k]'), /signature didn't check out/, 'an unverified repository is a failure, whatever tlmgr did next')
}

// ── Windows: the updater that `tlmgr update --self` leaves is run as tlmgr.bat would (renamed to .bat, then run) ──
if (process.platform === 'win32') {
  const tl = mkdtempSync(join(tmpdir(), 'gp-tl-'))
  const bin = join(tl, 'bin', 'windows')
  mkdirSync(bin, { recursive: true }); mkdirSync(join(tl, 'temp'))
  assert.equal(await finishWindowsSelfUpdate(bin), false, 'no updater: nothing to do')
  writeFileSync(join(tl, 'temp', 'updater-w32'), '@echo off\r\necho updated> "%~dp0marker.txt"\r\n')
  assert.equal(await finishWindowsSelfUpdate(bin), true)
  assert.equal(existsSync(join(tl, 'temp', 'updater-w32')), false, 'the updater was renamed…')
  assert.equal(existsSync(join(tl, 'temp', 'updater-w32.bat')), true, '…to .bat')
  assert.equal(readFileSync(join(tl, 'temp', 'marker.txt'), 'utf8').trim(), 'updated', 'and run')
}

// ── tlmgr search output (real format) → package for a file; docs/sources and unknown files ──
const out = [
  'tlmgr.pl: package repository https://tlnet.yihui.org (not verified: pubkey missing)',
  'pgf:', '\ttexmf-dist/tex/latex/pgf/frontendlayer/tikz.sty',
  'pgf.doc:', '\ttexmf-dist/doc/latex/pgf/frontendlayer/tikz.sty',
  'lipsum:', '\ttexmf-dist/tex/latex/lipsum/lipsum.sty'
].join('\n')
assert.deepEqual(parseSearch(out), {
  pgf: ['texmf-dist/tex/latex/pgf/frontendlayer/tikz.sty'],
  'pgf.doc': ['texmf-dist/doc/latex/pgf/frontendlayer/tikz.sty'],
  lipsum: ['texmf-dist/tex/latex/lipsum/lipsum.sty']
})
assert.deepEqual(pickPackages(parseSearch(out), ['tikz.sty', 'lipsum.sty', 'nope.sty']), { packages: ['pgf', 'lipsum'], unknown: ['nope.sty'] })

// ── reactive: only TeX-library files count as installable ──
const msg = (message) => ({ severity: 'error', message, file: null, line: null })
assert.deepEqual(missingFromMessages([
  msg("LaTeX Error: File `tikz.sty' not found."), msg("File `chapter1.tex' not found."), msg("Undefined control sequence."), msg("LaTeX Error: File `acmart.cls' not found.")
]), ['tikz.sty', 'acmart.cls'])
// a font without its metrics (TinyTeX lacks Courier's) is installable too
assert.deepEqual(missingFromMessages([
  msg('Font OT1/pcr/m/n/10=pcrr7t at 10.0pt not loadable: Metric (TFM) file not found.'), msg('Font OT1/cmr/m/n/10=cmr10 at 10.0pt not loadable: Metric (TFM) file not found')
]), ['pcrr7t.tfm', 'cmr10.tfm'])

// ── relocateMissing: TeX reports the line after the \usepackage; move the error onto the real one ──
const src = ['\\documentclass{article}', '\\usepackage{booktabs}', '\\usepackage[opt]{a, definitelynotreal123}', '', '\\title{x}', '\\begin{document}'].join('\n')
const at = (line, text = "LaTeX Error: File `definitelynotreal123.sty' not found.") => ({ severity: 'error', message: text, file: 'main.tex', line })
const read = (f) => (f === 'main.tex' ? src : null)
let [moved] = relocateMissing([at(4)], read)
assert.deepEqual([moved.line, moved.context], [3, '\\usepackage[opt]{a, definitelynotreal123}']) // TeX said 4; it's on 3
assert.equal(relocateMissing([at(3)], read)[0].line, 3)                                    // already right
assert.equal(relocateMissing([at(6, "LaTeX Error: File `other.sty' not found.")], read)[0].line, 6) // never named → unchanged
assert.equal(relocateMissing([at(4)], () => null)[0].line, 4)                              // unreadable file → unchanged
assert.equal(relocateMissing([at(4, 'Undefined control sequence.')], read)[0].line, 4)    // other errors untouched

// a catalogue whose signature doesn't verify gets its own sentence, not tlmgr's path-laden line
assert.match(tlmgrReason(['[GNUPG:] BADSIG D8F2F86057A857E42A88106A4CE1877E19438C70', 'C:/x/tlmgr.pl: signature verification error of C:/r/tlpkg/texlive.tlpdb from C:/r/tlpkg/texlive.tlpdb: cryptographic signature verification of', 'failed. Output was:'].join('\n')), /^The package repository's signature didn't check out/)

// ── live, read-only (managed TinyTeX) ──
const binDir = process.env.GP_TINYTEX_BIN ?? (process.platform === 'win32' ? 'C:\\ProgramData\\GitPaper\\tex\\TinyTeX\\bin\\windows' : '')
if (!binDir || !existsSync(binDir)) { console.log('packages.check: ok (pure parts only — no managed TinyTeX found)'); process.exit(0) }

assert.equal(hasTlmgr(binDir), true)
write('mylocal.sty', '\\ProvidesPackage{mylocal}\n') // the paper's own file lives next to main.tex and counts as found
assert.deepEqual(await missingFiles(binDir, ['booktabs.sty', 'mylocal.sty', 'definitelynotreal123.sty'], root), ['definitelynotreal123.sty'])

const status = []
const r = await ensureFiles(binDir, ['definitelynotreal123.sty', 'lipsum.sty', 'tikz.sty', 'mylocal.sty'], root, (s) => status.push(s), true /* dry run */)
if (r.error?.startsWith("Couldn't reach")) { console.log('packages.check: ok (offline — live tlmgr checks skipped)'); process.exit(0) }
assert.equal(r.error, undefined, r.error)
assert.ok(r.unknown.includes('definitelynotreal123.sty'), 'unknown file should be reported')
assert.ok(!r.unknown.includes('mylocal.sty'))
assert.equal(status[0], 'Looking up missing packages…')
// whatever is genuinely missing from this TinyTeX (tikz and lipsum at the time of writing) is found and "installed" (dry)
if (status.length > 1) assert.match(status[1], /^Installing /)
// installed-package list: `tlmgr list --only-installed` lines; base pieces are protected, extras can be removed
const listing = ['i amsmath: AMS mathematical facilities for LaTeX', 'i booktabs: Publication quality tables in LaTeX', 'i bibtex: Process bibliographies for LaTeX, etc.', 'i latex-bin.windows: Binaries', 'i ieeetran: IEEE journal/conference templates', 'i courier: Courier fonts', '', 'noise line'].join('\n')
const pk = Object.fromEntries(parseInstalled(listing).map((p) => [p.name, p.core]))
assert.deepEqual(pk, { amsmath: true, bibtex: true, booktabs: false, courier: false, ieeetran: false, 'latex-bin.windows': true })
assert.equal(parseInstalled(listing).find((p) => p.name === 'booktabs').description, 'Publication quality tables in LaTeX')
console.log('packages.check: ok', JSON.stringify({ unknown: r.unknown, status }))
