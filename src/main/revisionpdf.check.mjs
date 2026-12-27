// Run: node --no-warnings src/main/revisionpdf.check.mjs   (Node 24+ strips the TS types)
// End-to-end: compiles an old commit and the unsaved folder with a real pdflatex (skipped if there is none).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import git from 'isomorphic-git'
import { revisionPdf, WORKING_REV } from './revisionpdf.ts'

const exe = process.platform === 'win32' ? 'pdflatex.exe' : 'pdflatex'
const binDir = (process.env.PATH ?? '').split(delimiter).find((d) => d && fs.existsSync(join(d, exe)))
if (!binDir) { console.log('revisionpdf.check: skipped (no pdflatex on PATH)'); process.exit(0) }
const tex = { binDir, distro: binDir.toLowerCase().includes('miktex') ? 'miktex' : 'texlive' }

const root = fs.mkdtempSync(join(tmpdir(), 'gp-revpdf-'))
const dir = join(root, 'repo'), cacheRoot = join(root, 'cache')
fs.mkdirSync(dir); fs.mkdirSync(cacheRoot)
const doc = (body) => `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`
const author = { name: 'a', email: 'a@x' }
await git.init({ fs, dir, defaultBranch: 'main' })
fs.writeFileSync(join(dir, 'main.tex'), doc('First version.'))
await git.add({ fs, dir, filepath: 'main.tex' })
const first = await git.commit({ fs, dir, message: 'one', author })
fs.writeFileSync(join(dir, 'main.tex'), doc('Second version.'))
await git.add({ fs, dir, filepath: 'main.tex' })
await git.commit({ fs, dir, message: 'two', author })
fs.writeFileSync(join(dir, 'main.tex'), doc('Unsaved version.')) // not committed

const opts = { repoDir: dir, cacheRoot, mainFile: 'main.tex', tex }
const old = await revisionPdf({ ...opts, rev: first })
assert.ok(old.pdf && old.pdf.subarray(0, 4).toString() === '%PDF', 'the old commit compiles to a PDF')
assert.ok(old.result?.ok, 'and reports a clean build')
assert.equal(fs.existsSync(join(cacheRoot, first, 'src')), false, 'its exported sources are not kept')

const again = await revisionPdf({ ...opts, rev: first })
assert.equal(again.result, null, 'the second ask is served from the kept PDF, with no compile')
assert.ok(again.pdf.equals(old.pdf))

for (const rev of ['../../x', 'main', first.slice(0, 10), '']) await assert.rejects(revisionPdf({ ...opts, rev }), /Not a commit/, rev)

const now = await revisionPdf({ ...opts, rev: WORKING_REV })
assert.ok(now.pdf && now.result?.ok, 'the unsaved folder compiles from the folder itself')
assert.ok(!now.pdf.equals(old.pdf), 'and differs from the old commit')
assert.equal(fs.readFileSync(join(dir, 'main.tex'), 'utf8'), doc('Unsaved version.'), 'the folder is untouched')

fs.writeFileSync(join(dir, 'main.tex'), doc('\\oops{')) // a document that does not build
const bad = await revisionPdf({ ...opts, rev: WORKING_REV })
assert.equal(bad.result?.ok, false, 'a broken document reports its errors')

fs.rmSync(root, { recursive: true, force: true })
console.log('revisionpdf.check: ok')
