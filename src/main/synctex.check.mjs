// Run: node --no-warnings src/main/synctex.check.mjs   (Node 24+ strips the TS types)
// Fixtures in fixtures/synctex/ are real MiKTeX SyncTeX output (pdflatex -synctex=1), paths sanitised.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { forward, parseSynctex, relativeInput, reverse } from './synctex.ts'

const B = 'C:\\Users\\Test User\\build\\paper' // the build folder the fixtures were "compiled" in
const fixture = (n) => readFileSync(new URL(`./fixtures/synctex/${n}.synctex`, import.meta.url), 'utf8')
const mid = (r) => [r.x + r.w / 2, r.y + r.h / 2]

// ── mapping TeX's paths back to the paper's files ──
assert.equal(relativeInput('C:\\Users\\Test User\\build\\paper\\sections\\a.tex', B), 'sections/a.tex')
assert.equal(relativeInput('c:\\users\\test user\\BUILD\\paper\\main.tex', B), 'main.tex')   // Windows paths are case-insensitive
assert.equal(relativeInput('./sections/a.tex', B), 'sections/a.tex')                         // TeX Live style
assert.equal(relativeInput('C:\\Users\\ANNLEE~1\\AppData\\Roaming\\gitpaper\\build\\paper\\sections\\a.tex', B), 'sections/a.tex') // short-name prefix: matched by the folder's own name
assert.equal(relativeInput('C:\\MiKTeX\\tex\\latex\\base\\article.cls', B), null)           // TeX's own files aren't the paper's

// ── a single file: forward, reverse, and that they agree ──
const sx = parseSynctex(fixture('sx'))
assert.deepEqual([...sx.byPage.keys()], [1])
const f3 = forward(sx, B, 'sx.tex', 3)   // \section{Alpha}
const f4 = forward(sx, B, 'sx.tex', 4)   // a paragraph that wraps onto two typeset lines
const f6 = forward(sx, B, 'sx.tex', 6)
const f9 = forward(sx, B, 'sx.tex', 9)   // an \item
assert.equal(f3.rects.length, 1)
assert.equal(f4.rects.length, 2, 'a wrapped paragraph produces one rectangle per typeset line')
// reading order: later source lines are lower on the page
assert.ok(f3.rects[0].y < f4.rects[0].y && f4.rects[0].y < f4.rects[1].y && f4.rects[1].y < f6.rects[0].y && f6.rects[0].y < f9.rects[0].y)
// everything lands inside an A4 page (595 x 842 bp) — i.e. the sp → bp scaling is right
for (const r of [...f3.rects, ...f4.rects, ...f6.rects, ...f9.rects]) {
  assert.ok(r.x > 0 && r.x + r.w < 595 && r.y > 0 && r.y + r.h < 842, JSON.stringify(r))
}
// round trip: clicking the middle of each typeset line gives back the line it came from. Line 4 is the case
// that needs the leaf records: the paragraph's *box* says line 5 (the blank line after it).
for (const [f, line] of [[f3, 3], [f4, 4], [f6, 6], [f9, 9]]) {
  for (const r of f.rects) assert.deepEqual(reverse(sx, B, f.page, ...mid(r)), { file: 'sx.tex', line })
}
// a line that produced no output (the blank line, \end{itemize}) falls back to a nearby one instead of failing
assert.ok(forward(sx, B, 'sx.tex', 5) && forward(sx, B, 'sx.tex', 8))
// clicks far from any text, unknown pages and files give nothing
assert.equal(reverse(sx, B, 1, 5, 5), null)
assert.equal(reverse(sx, B, 7, 100, 100), null)
assert.equal(forward(sx, B, 'nope.tex', 1), null)

// ── two files: \input'd content maps to its own file ──
const m = parseSynctex(fixture('multi'))
for (const [file, line] of [['main.tex', 4], ['sections/a.tex', 1], ['sections/a.tex', 2], ['main.tex', 8]]) {
  const f = forward(m, B, file, line)
  assert.deepEqual(reverse(m, B, f.page, ...mid(f.rects[0])), { file, line }, `${file}:${line}`)
}

// ── TeX Live / TinyTeX writes "<build>/./main.tex" and forward slashes: the same lookups must work ──
assert.equal(relativeInput('C:/Users/Test User/build/paper/./sections/a.tex', B), 'sections/a.tex')
assert.equal(relativeInput('c:/TinyTeX/texmf-dist/tex/latex/base/article.cls', B), null)
const tl = parseSynctex(fixture('texlive'))
for (const [file, line] of [['main.tex', 4], ['sections/a.tex', 1], ['sections/a.tex', 2], ['main.tex', 8]]) {
  const f = forward(tl, B, file, line)
  assert.ok(f, `TeX Live: no forward result for ${file}:${line}`)
  assert.deepEqual(reverse(tl, B, f.page, ...mid(f.rects[0])), { file, line }, `TeX Live ${file}:${line}`)
}
// and it agrees with MiKTeX about where things are (same document, different distribution)
assert.deepEqual(forward(tl, B, 'main.tex', 4).rects, forward(m, B, 'main.tex', 4).rects)

// ── a .synctex.gz parses to the same thing ──
const gz = parseSynctex(gzipSync(Buffer.from(fixture('sx'))))
assert.equal(gz.leaves.length, sx.leaves.length)
console.log('synctex.check: ok')
