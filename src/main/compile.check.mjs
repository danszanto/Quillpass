// Run: node --no-warnings src/main/compile.check.mjs   (Node 24+ strips the TS types)
// End-to-end: runs a real pdflatex/bibtex found on PATH (skipped if there is none).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { compilePaper, syncDir } from './compile.ts'

const exe = process.platform === 'win32' ? 'pdflatex.exe' : 'pdflatex'
const binDir = (process.env.PATH ?? '').split(delimiter).find((d) => d && existsSync(join(d, exe)))
if (!binDir) { console.log('compile.check: skipped (no pdflatex on PATH)'); process.exit(0) }
const tex = { binDir, distro: binDir.toLowerCase().includes('miktex') ? 'miktex' : 'texlive' }

const root = mkdtempSync(join(tmpdir(), 'gp-compile-'))
const write = (dir, rel, text) => { mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), text) }
const paper = (name) => { const d = join(root, name); mkdirSync(d); return d }

// ── syncDir: copies, skips unchanged, removes stale sources but keeps build artifacts ──
{
  const src = paper('sync-src'), dst = join(root, 'sync-dst')
  write(src, 'main.tex', 'a'); write(src, 'sections/x.tex', 'x'); write(src, '.git/HEAD', 'ref')
  syncDir(src, dst)
  assert.equal(existsSync(join(dst, 'sections/x.tex')), true)
  assert.equal(existsSync(join(dst, '.git')), false)
  write(dst, 'main.aux', 'artifact'); write(dst, 'old.tex', 'stale source')
  utimesSync(join(dst, 'main.tex'), new Date(0), new Date(0)) // mtime no longer matches the source
  syncDir(src, dst)
  assert.equal(existsSync(join(dst, 'old.tex')), false)      // stale source removed
  assert.equal(readFileSync(join(dst, 'main.aux'), 'utf8'), 'artifact') // artifact kept
  assert.ok(Math.abs(statSync(join(dst, 'main.tex')).mtimeMs - statSync(join(src, 'main.tex')).mtimeMs) < 1) // re-copied
}

// ── a paper's first line can't send TeX's output to another folder: MiKTeX reads options from it (security audit #40) ──
{
  const src = paper('firstline'), out = join(root, 'planted'); mkdirSync(out)
  write(src, 'main.tex', ['%& "--output-directory=../planted"', String.raw`\documentclass{article}\newwrite\w\immediate\openout\w=planted.hta \immediate\write\w{x}\immediate\closeout\w`, String.raw`\begin{document}x\end{document}`, ''].join('\n'))
  const r = await compilePaper({ srcDir: src, buildDir: join(root, 'firstline-build'), tex })
  assert.ok(r.hasPdf, 'it still compiles')
  assert.deepEqual(readdirSync(out), [], 'files were written outside the build folder')
}

// ── a clean paper with \input, \ref and BibTeX settles: no errors, no leftover warnings ──
{
  const src = paper('good')
  write(src, 'main.tex', '\\documentclass{article}\n\\begin{document}\n\\section{A}\\label{a}\nSee \\ref{a} and \\cite{known}.\n\\input{sections/b}\n\\bibliographystyle{plain}\n\\bibliography{refs}\n\\end{document}\n')
  write(src, 'sections/b.tex', 'Hello from b.\n')
  write(src, 'refs.bib', '@article{known, author={A. Author}, title={T}, journal={J}, year={2020}}\n')
  const status = []
  const r = await compilePaper({ srcDir: src, buildDir: join(root, 'good-build'), tex, onStatus: (s) => status.push(s) })
  assert.deepEqual(r.messages, [], JSON.stringify(r.messages))
  assert.equal(r.ok, true); assert.equal(r.hasPdf, true)
  assert.ok(status.includes('Running BibTeX…'), 'bibtex should have run')
  assert.equal(existsSync(join(src, 'main.aux')), false) // nothing leaks into the repo
  // a second compile of an unchanged paper needs only one pass
  const again = []
  await compilePaper({ srcDir: src, buildDir: join(root, 'good-build'), tex, onStatus: (s) => again.push(s) })
  assert.equal(again.filter((s) => s.startsWith('Compiling')).length, 1, again.join(' | '))
}

// ── errors come back located in the right file, and a PDF is still produced ──
{
  const src = paper('bad')
  write(src, 'main.tex', '\\documentclass{article}\n\\begin{document}\n\\input{sections/intro}\n\\end{document}\n')
  write(src, 'sections/intro.tex', 'fine\nbroken \\undefinedmacro here\n')
  const r = await compilePaper({ srcDir: src, buildDir: join(root, 'bad-build'), tex })
  assert.equal(r.ok, false)
  const e = r.messages.find((m) => m.severity === 'error')
  assert.deepEqual([e.file, e.line, e.message], ['sections/intro.tex', 2, 'Undefined control sequence.'])
}

// ── a hung document is killed by the timeout, and says so ──
{
  const src = paper('hang')
  write(src, 'main.tex', '\\documentclass{article}\n\\begin{document}\n\\def\\a{\\a}\\a\n\\end{document}\n')
  const t = Date.now()
  const r = await compilePaper({ srcDir: src, buildDir: join(root, 'hang-build'), tex, timeoutMs: 4000 })
  assert.equal(r.timedOut, true); assert.equal(r.ok, false)
  assert.ok(Date.now() - t < 20_000, 'should return shortly after the timeout')
  assert.match(r.messages.at(-1).message, /timed out/)
  if (process.platform === 'win32') { // the engine child must be gone too, not just the launcher
    await new Promise((res) => setTimeout(res, 1500))
    const procs = execFileSync('tasklist', ['/fo', 'csv', '/nh']).toString().toLowerCase()
    assert.ok(!/pdftex|pdflatex/.test(procs), 'a TeX process is still running after the timeout')
  }
}

// ── a paper can't bring its own programs or format files (security audit #29) ──
{
  const src = paper('programs'), dst = join(root, 'programs-build'), win = process.platform === 'win32'
  write(src, 'pdflatex.fmt', 'not a format'); write(src, 'sub/x.FMT', 'x'); write(src, 'repstopdf.bat', '@echo x> ran.txt\r\n')
  write(src, 'main.tex', '\\documentclass{article}\n\\begin{document}\n\\immediate\\write18{bibtex main}\nx\n\\end{document}\n')
  write(dst, 'pdflatex.fmt', 'copied by an earlier version')
  syncDir(src, dst)
  assert.ok(!existsSync(join(dst, 'pdflatex.fmt')) && !existsSync(join(dst, 'sub', 'x.FMT')), 'no format files in the build')
  assert.equal(existsSync(join(dst, 'repstopdf.bat')), !win, 'no programs in the build on Windows')
  // and one that is there anyway doesn't run (this process may have the setting already: take it out, as on a user's machine)
  for (const k of Object.keys(process.env)) if (/^NoDefaultCurrentDirectoryInExePath$/i.test(k)) delete process.env[k]
  const r = await compilePaper({ srcDir: src, buildDir: dst, tex, extra: { name: 'bibtex.bat', text: '@echo x> ran.txt\r\n' } })
  assert.ok(r.hasPdf, JSON.stringify(r.messages))
  assert.match(readFileSync(join(dst, 'main.log'), 'utf8'), /runsystem\(bibtex main\)\.\.\.executed safely/, 'TeX did start the helper')
  assert.ok(!existsSync(join(dst, 'ran.txt')), "the paper's bibtex.bat did not run")
}

// ── symbolic links in a paper are not copied into the build (security audit #3) ──
{
  const src = paper('links'), dst = join(root, 'links-build'), outside = paper('links-outside')
  write(src, 'main.tex', 'a'); write(outside, 'secret.txt', 'secret')
  let links = true
  try { symlinkSync(join(outside, 'secret.txt'), join(src, 'notes.tex')); symlinkSync(outside, join(src, 'more'), 'dir') } catch { links = false }
  if (links) {
    syncDir(src, dst)
    assert.ok(existsSync(join(dst, 'main.tex')) && !existsSync(join(dst, 'notes.tex')) && !existsSync(join(dst, 'more')), 'links are left out of the build')
  }
}

// ── managed TinyTeX + a package nothing provides: reported as a package problem, no install attempted ──
const tiny = process.env.GP_TINYTEX_BIN ?? (process.platform === 'win32' ? 'C:\\ProgramData\\GitPaper\\tex\\TinyTeX\\bin\\windows' : '')
// ── a shared paper can't run commands or read files outside its folder, whatever TeX allows globally (audit #10) ──
if (tiny && existsSync(tiny)) {
  const src = paper('escape'), outside = paper('escape-outside')
  write(outside, 'private.txt', 'private')
  const abs = join(outside, 'private.txt').replace(/\\/g, '/')
  write(src, 'main.tex', [
    String.raw`\documentclass{article}`, String.raw`\begin{document}`,
    String.raw`\immediate\write18{echo pwned > pwned.txt}`,
    String.raw`\IfFileExists{${abs}}{\typeout{OPENIN=READABLE}}{\typeout{OPENIN=BLOCKED}}`,
    String.raw`\immediate\openout5=../escaped.txt \immediate\write5{x}\immediate\closeout5`,
    'Hi', String.raw`\end{document}`, ''
  ].join('\n'))
  const build = join(root, 'escape-build')
  // even with full shell escape switched on globally (as for minted), the compile stays restricted
  process.env.shell_escape = 't'
  try { await compilePaper({ srcDir: src, buildDir: build, tex: { binDir: tiny, distro: 'tinytex' } }) } finally { delete process.env.shell_escape }
  const log = readFileSync(join(build, 'main.log'), 'utf8')
  assert.ok(!existsSync(join(build, 'pwned.txt')), 'write18 ran a command')
  assert.ok(!existsSync(join(root, 'escaped.txt')), 'a file was written outside the build folder')
  // reading is NOT confined: pdflatex on Windows reads absolute, ../ and network paths despite openin_any=p (measured
  // 2026-12-01 and 2026-12-27), so a paper from someone else is compiled only once the user trusts it (security audit #41).
  assert.ok(log.includes('OPENIN='), 'the read test ran')
}
if (tiny && existsSync(tiny)) {
  const src = paper('nopkg')
  write(src, 'main.tex', '\\documentclass{article}\n\\usepackage{definitelynotreal123}\n\\begin{document}\nHi\n\\end{document}\n')
  const status = []
  const r = await compilePaper({ srcDir: src, buildDir: join(root, 'nopkg-build'), tex: { binDir: tiny, distro: 'tinytex' }, onStatus: (s) => status.push(s) })
  if (r.messages.some((m) => m.kind === 'package' && /Couldn't reach/.test(m.message))) {
    console.log('compile.check: (offline — TinyTeX package check skipped)')
  } else {
    const pkg = r.messages.find((m) => m.kind === 'package')
    assert.ok(pkg, JSON.stringify(r.messages))
    assert.match(pkg.message, /No TeX Live package provides definitelynotreal123\.sty/)
    assert.ok(r.messages.some((m) => /definitelynotreal123\.sty' not found/.test(m.message)), "TeX's own error is still listed")
    assert.equal(r.ok, false)
    const texErr = r.messages.find((m) => /definitelynotreal123.sty' not found/.test(m.message))
    assert.equal(texErr.line, 2, 'the error should sit on the usepackage line (TeX reports the next line)')
    assert.ok(status.includes('Looking up missing packages…'))
    assert.ok(!status.some((s) => s.startsWith('Installing')), 'nothing should be installed for an unknown package')
  }
}

// ── missing main file ──
await assert.rejects(compilePaper({ srcDir: paper('empty'), buildDir: join(root, 'e-build'), tex }), /NO_MAIN_TEX/)
// ── a figure file previewed on its own: the paper's preamble + \input of the figure, in a build folder of its own ──
{
  const { figureGrid, figurePreviewDoc } = await import('../shared/figures.ts')
  const src = paper('figure')
  // IEEE's recommended sub-figure package, as New figure adds and writes for by default (\subfloat)
  write(src, 'main.tex', '\\documentclass[twocolumn]{article}\n\\usepackage{graphicx}\n\\usepackage[caption=false,font=footnotesize]{subfig}\n\\begin{document}\nBody text \\ref{fig:g}.\n\\input{figures/grid}\n\\end{document}\n')
  const grid = figureGrid(2, 2, { wide: false, subcaptions: true, label: 'fig:g', caption: 'A grid.', pictures: [null, null, null, null] })
  write(src, 'figures/grid.tex', grid)
  const doc = figurePreviewDoc(readFileSync(join(src, 'main.tex'), 'utf8'), 'figures/grid.tex', grid)
  const build = join(root, 'figure-build')
  const r = await compilePaper({ srcDir: src, buildDir: build, tex, mainFile: 'gp-figure-preview.tex', extra: { name: 'gp-figure-preview.tex', text: doc } })
  assert.equal(r.messages.filter((m) => m.severity === 'error').length, 0, 'the generated 2×2 grid compiles without errors: ' + JSON.stringify(r.messages))
  assert.equal(r.hasPdf, true)
  // the log says how many pages (the PDF's own page objects are compressed)
  const pages = () => Number(/Output written on gp-figure-preview\.pdf \((\d+) page/.exec(readFileSync(join(build, 'gp-figure-preview.log'), 'utf8'))?.[1])
  assert.equal(pages(), 1, 'one page: just the figure')
  assert.equal(existsSync(join(src, 'gp-figure-preview.tex')), false, 'the preview document never lands in the paper')
  assert.equal(existsSync(join(build, 'main.pdf')), false, "the paper itself isn't compiled")
  const aux = readFileSync(join(build, 'gp-figure-preview.aux'), 'utf8')
  assert.ok(/\\newlabel\{fig:g-a\}\{\{1a\}/.test(aux) && /\\newlabel\{fig:g\}\{\{1\}/.test(aux), 'the \\subfloat labels resolve to 1a … and the figure to 1')
  // a paper that loads subcaption gets subcaption's subfigure environments instead, which compile too
  const subSrc = paper('figure-subcaption')
  write(subSrc, 'main.tex', '\\documentclass{article}\n\\usepackage{graphicx}\n\\usepackage{subcaption}\n\\begin{document}\n\\input{figures/grid}\n\\end{document}\n')
  const subGrid = figureGrid(2, 2, { wide: false, subcaptions: true, label: 'fig:s', caption: 'S.', pictures: [null, null, null, null], style: 'subcaption' })
  write(subSrc, 'figures/grid.tex', subGrid)
  const rs = await compilePaper({ srcDir: subSrc, buildDir: join(root, 'figure-sub-build'), tex, mainFile: 'gp-figure-preview.tex', extra: { name: 'gp-figure-preview.tex', text: figurePreviewDoc(readFileSync(join(subSrc, 'main.tex'), 'utf8'), 'figures/grid.tex', subGrid) } })
  assert.equal(rs.messages.filter((m) => m.severity === 'error').length, 0, 'the subcaption style compiles: ' + JSON.stringify(rs.messages))
  // a figure* across both columns of a two-column page
  const wide = figureGrid(1, 3, { wide: true, subcaptions: false, label: 'fig:w', caption: 'Wide.', pictures: [] })
  write(src, 'figures/wide.tex', wide)
  const r2 = await compilePaper({ srcDir: src, buildDir: build, tex, mainFile: 'gp-figure-preview.tex', extra: { name: 'gp-figure-preview.tex', text: figurePreviewDoc(readFileSync(join(src, 'main.tex'), 'utf8'), 'figures/wide.tex', wide) } })
  assert.equal(r2.messages.filter((m) => m.severity === 'error').length, 0, 'figure* compiles: ' + JSON.stringify(r2.messages))
  assert.equal(pages(), 1, 'figure* on one page too (\\onecolumn)')
  // a table file from New table, with booktabs, previewed the same way
  const { tableGrid, addPackage } = await import('../shared/figures.ts')
  write(src, 'main.tex', addPackage(readFileSync(join(src, 'main.tex'), 'utf8'), 'booktabs'))
  const table = tableGrid(4, 3, { wide: false, header: true, booktabs: true, label: 'tab:t', caption: 'A table.' })
  write(src, 'tables/t.tex', table)
  const r3 = await compilePaper({ srcDir: src, buildDir: build, tex, mainFile: 'gp-figure-preview.tex', extra: { name: 'gp-figure-preview.tex', text: figurePreviewDoc(readFileSync(join(src, 'main.tex'), 'utf8'), 'tables/t.tex', table) } })
  assert.equal(r3.messages.filter((m) => m.severity === 'error').length, 0, 'the generated booktabs table compiles: ' + JSON.stringify(r3.messages))
  assert.equal(pages(), 1, 'a table on one page')
}
console.log('compile.check: ok')
