// Run: node --no-warnings src/main/diffmarks.check.mjs   (Node 24+ strips the TS types)
// changedLines is pure; the rest builds real commits with pdflatex and looks for the changed lines on the pages (skipped without TeX).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import git from 'isomorphic-git'
import { changedLines, diffMarks } from './diffmarks.ts'
import { revisionPdf } from './revisionpdf.ts'

assert.deepEqual(changedLines('a\nb\nc', 'a\nB\nc'), { older: [2], newer: [2] })
assert.deepEqual(changedLines('a\nb', 'a\nb\nc\nd'), { older: [], newer: [3, 4] })
assert.deepEqual(changedLines('a\nb\nc', 'a\nc'), { older: [2], newer: [] })
assert.deepEqual(changedLines('same', 'same'), { older: [], newer: [] })

const exe = process.platform === 'win32' ? 'pdflatex.exe' : 'pdflatex'
const binDir = (process.env.PATH ?? '').split(delimiter).find((d) => d && fs.existsSync(join(d, exe)))
if (!binDir) { console.log('diffmarks.check: pure part ok, TeX part skipped (no pdflatex on PATH)'); process.exit(0) }
const tex = { binDir, distro: binDir.toLowerCase().includes('miktex') ? 'miktex' : 'texlive' }

const root = fs.mkdtempSync(join(tmpdir(), 'gp-marks-'))
const dir = join(root, 'repo'), cacheRoot = join(root, 'cache')
fs.mkdirSync(dir); fs.mkdirSync(cacheRoot)
const author = { name: 'a', email: 'a@x' }
const doc = (mid, note = 'a comment') => `\\documentclass{article}\n\\begin{document}\n\\section{One}\nKept paragraph that never changes at all.\n\n${mid}\n\n% ${note}\nLast paragraph, also kept.\n\\end{document}\n`
const commit = async (text, message) => {
  fs.writeFileSync(join(dir, 'main.tex'), text)
  await git.add({ fs, dir, filepath: 'main.tex' })
  return git.commit({ fs, dir, message, author })
}
await git.init({ fs, dir, defaultBranch: 'main' })
const first = await commit(doc('The quick brown fox.'), 'one')
const second = await commit(doc('The quick red fox.', 'another comment'), 'two')
const opts = { repoDir: dir, cacheRoot, mainFile: 'main.tex', tex }
for (const rev of [first, second]) assert.ok((await revisionPdf({ ...opts, rev })).result?.ok, 'builds')

const m = await diffMarks({ ...opts, from: first, to: second })
assert.equal(m.older.length, 1, 'one typeset line changed on the older side (the comment change typesets to nothing)')
assert.equal(m.newer.length, 1)
assert.equal(m.older[0].page, 1)
assert.ok(m.older[0].rect.w > 50 && m.older[0].rect.h > 5, 'the mark is a real box')

fs.writeFileSync(join(dir, 'main.tex'), doc('The quick red fox.\n\nA brand new paragraph.', 'another comment'))
assert.ok((await revisionPdf({ ...opts, rev: 'working' })).result?.ok)
const w = await diffMarks({ ...opts, from: second, to: 'working' })
assert.equal(w.older.length, 0, 'nothing was removed since the last save')
assert.equal(w.newer.length, 1, 'the new paragraph is marked on the newer side')
const far = await diffMarks({ ...opts, from: first, to: 'working' })
assert.ok(far.older.length === 1 && far.newer.length >= 1, 'an older point against the unsaved folder works too')

fs.rmSync(root, { recursive: true, force: true })
console.log('diffmarks.check: ok')
