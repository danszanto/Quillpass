// Run: node --no-warnings src/main/templates.check.mjs
// Every built-in template has the files it needs, and — when pdflatex is installed — compiles.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseRepoUrl, templateFiles } from './templates.ts'
import { equationThumbsDoc, equationsIn, subfigurePackage } from '../shared/figures.ts'

assert.deepEqual(parseRepoUrl('https://github.com/o/r'), { owner: 'o', repo: 'r' })
assert.deepEqual(parseRepoUrl('github.com/o/r.git'), { owner: 'o', repo: 'r' })
assert.deepEqual(parseRepoUrl(' o/my-repo.v2/ '), { owner: 'o', repo: 'my-repo.v2' })
assert.equal(parseRepoUrl('https://example.com/o/r'), null)
assert.equal(parseRepoUrl('just-a-word'), null)
assert.equal(templateFiles('nope', 't'), null)

const keys = ['blank', 'article', 'ieee', 'ieee-journal', 'thesis']
const hasTex = spawnSync('pdflatex', ['--version']).status === 0
for (const key of keys) {
  const files = templateFiles(key, 'My Title')
  assert.ok(files['main.tex'].includes('My Title') && files['main.tex'].includes('\\begin{document}'), `${key}: main.tex has the title`)
  assert.ok(Object.keys(files).includes('main.tex'), `${key}: has main.tex`)
  assert.match(files['notes.md'], /^- \[ \] /m, `${key}: starts with a notes.md checklist`)
  // the IEEE papers start with IEEE's recommended sub-figure package on (New figure's \subfloat panels need it)
  if (key.startsWith('ieee')) for (const [name, text] of Object.entries(files).filter(([n]) => n.endsWith('.tex'))) assert.equal(subfigurePackage(text), 'subfig', `${key}/${name}: loads subfig`)
  if (!hasTex) continue
  const dir = mkdtempSync(join(tmpdir(), `gp-tpl-${key}-`))
  for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), t) }
  // the app's pipeline: pdflatex, BibTeX, pdflatex twice; no LaTeX error and no BibTeX error or warning allowed
  const run = (cmd, args) => spawnSync(cmd, args, { cwd: dir, encoding: 'utf8', timeout: 120000 })
  for (const job of ['main', 'example']) {
    if (!files[job + '.tex']) continue
    const tex = ['-interaction=nonstopmode', job + '.tex']
    const first = run('pdflatex', tex)
    const usesBib = files[job + '.tex'].includes(String.fromCharCode(92) + 'bibliography{') && !/^%.*bibliography/m.test(files[job + '.tex']) // as the app does: BibTeX only when the paper uses it
    const outs = usesBib ? [first, run('bibtex', [job]), run('pdflatex', tex), run('pdflatex', tex)] : [first]
    const errors = outs.flatMap((o) => (o.stdout ?? '').split('\n').filter((l) => l.startsWith('!') || /error message|Warning--|Empty /.test(l)))
    assert.deepEqual(errors, [], key + '/' + job + ': LaTeX/BibTeX problems: ' + errors.join(' | '))
    assert.ok(!/undefined (references|citations)|Citation .* undefined/i.test(outs[outs.length - 1].stdout), key + '/' + job + ': undefined citations or references')
  }
  console.log(`  ${key}: compiles`)
  // the Equations tab's thumbnails: every equation of the template, one page each, through its preamble
  const eqs = Object.entries(files).filter(([n]) => n.endsWith('.tex')).flatMap(([, t]) => equationsIn(t))
  if (eqs.length) {
    writeFileSync(join(dir, 'gp-eq.tex'), equationThumbsDoc(files['main.tex'], eqs.map((e) => e.body)))
    const out = run('pdflatex', ['-interaction=nonstopmode', 'gp-eq.tex'])
    assert.match(out.stdout, new RegExp(`Output written on gp-eq\\.pdf \\(${eqs.length} pages?,`), `${key}: one thumbnail page per equation`)
  }
}
// a broken equation still gets its page, so page i stays equation i
if (hasTex) {
  const dir = mkdtempSync(join(tmpdir(), 'gp-eqthumb-'))
  const bs = String.fromCharCode(92)
  writeFileSync(join(dir, 'gp-eq.tex'), equationThumbsDoc(templateFiles('article', 'T')['main.tex'], [`${bs}begin{equation} a ${bs}end{equation}`, `${bs}begin{equation} ${bs}undefinedmacro x ${bs}end{equation}`, `${bs}[ c ${bs}]`]))
  const out = spawnSync('pdflatex', ['-interaction=nonstopmode', 'gp-eq.tex'], { cwd: dir, encoding: 'utf8', timeout: 120000 })
  assert.match(out.stdout, /Output written on gp-eq\.pdf \(3 pages,/, 'three pages even with an undefined macro in the second')
}
console.log('templates.check: ok' + (hasTex ? '' : ' (pdflatex not found: compile checks skipped)'))
