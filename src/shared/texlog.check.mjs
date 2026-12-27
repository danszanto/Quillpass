// Run: node --no-warnings src/shared/texlog.check.mjs   (Node 24+ strips the TS types)
// Fixtures in fixtures/texlog/ are real MiKTeX logs (pdflatex -file-line-error), user paths sanitised.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseTexLog, needsRerun, usesBibtex, usagePattern, packagePattern } from './texlog.ts'
import { findInText, DEFAULT_OPTIONS } from './search.ts'

const fixture = (n) => readFileSync(new URL(`./fixtures/texlog/${n}.log`, import.meta.url), 'utf8')
const brief = (ms) => ms.map((m) => [m.severity, m.file, m.line, m.message])

// errors in an \input'd file are attributed to that file; warnings in the main file to the main file
assert.deepEqual(brief(parseTexLog(fixture('good'))), [
  ['warning', 'good.tex', 3, "Reference `nope' on page 1 undefined"],
  ['warning', 'good.tex', 3, "Citation `missing' on page 1 undefined"],
  ['error', 'sections/intro.tex', 2, 'Undefined control sequence.'],
  ['error', 'sections/intro.tex', 3, 'Missing { inserted.'],
  ['error', 'sections/intro.tex', 3, 'Missing } inserted.']
]) // the "There were undefined references" summary is dropped as noise
assert.equal(parseTexLog(fixture('good'))[2].context, 'Text here with a bad macro: \\undefinedmacro')

// classic "! " error; the "Emergency stop" / "Fatal error" echoes are not listed as extra errors
assert.deepEqual(brief(parseTexLog(fixture('pkg'))), [
  ['error', 'pkg.tex', 3, "LaTeX Error: File `nonexistentpackagexyz.sty' not found."]
])

// a warning TeX wrapped at 79 columns keeps its line number
const [wrapped] = parseTexLog(fixture('wrapped'))
assert.equal(wrapped.line, 3)
assert.match(wrapped.message, /123456789' on page 1 undefined$/)

// package warnings are prefixed, multi-line "(pkg)" continuations are joined, and the file stack
// handles system files whose path contains spaces
const nested = [
  '(./main.tex', '(C:/Users/Test User/tex/latex/base/article.cls', 'Document Class: article', ')',
  '(sections/a.tex', "Package natbib Warning: Citation `x' on page 2 undefined on input line 7.", '', ')',
  'Package foo Warning: first part', '(foo)                second part on input line 9.', ')'
].join('\n')
assert.deepEqual(brief(parseTexLog(nested)), [
  ['warning', 'sections/a.tex', 7, "natbib: Citation `x' on page 2 undefined"],
  ['warning', 'main.tex', 9, 'foo: first part second part']
])

// a warning raised while TeX reads a generated file (main.bbl) has that file's line number: no location
const inBbl = ['(./main.tex', '(main.bbl', "Package natbib Warning: Empty `thebibliography' environment on input line 3.", ')', ')'].join('\n')
assert.deepEqual(brief(parseTexLog(inBbl)), [['warning', null, 3, "natbib: Empty `thebibliography' environment"]])

// an error inside TeX's own file is reported at the user's source line
const inPkg = ['(main.tex', 'C:/x/natbib.sty:99: Package natbib Error: Bibliography not compatible.', 'l.15 \\bibliography{x}', ')'].join('\n')
assert.deepEqual(brief(parseTexLog(inPkg)), [['error', 'main.tex', 15, 'Package natbib Error: Bibliography not compatible.']])

// an Overfull \hbox from a real log (a 100-character word with nowhere to break) is reported at its line;
// the echoed source after it is skipped
assert.deepEqual(brief(parseTexLog(fixture('overfull'))).map((r) => r.slice(0, 3)), [['warning', 'ov.tex', 5]])
assert.match(parseTexLog(fixture('overfull'))[0].message, /518 pt too wide/)
// barely-over lines and Underfull boxes are noise; unbalanced parentheses in the echoed text can't upset the
// "which file are we in" tracking for what follows
const boxes = ['(./main.tex', 'Overfull \\hbox (1.2pt too wide) in paragraph at lines 3--4', '[]\\OT1/cmr/m/n/10 a (b', '', 'Underfull \\hbox (badness 10000) in paragraph at lines 6--7',
  '[]\\OT1/cmr/m/n/10 c )) d', '', 'Overfull \\hbox (9.9pt too wide) in paragraph at lines 8--9', '[]\\OT1/cmr/m/n/10 e ((( f', '', 'LaTeX Warning: Foo on input line 12.', ')'].join('\n')
assert.deepEqual(brief(parseTexLog(boxes)), [
  ['warning', 'main.tex', 8, 'Overfull line: 10 pt too wide — the text runs past the margin (a very long word, link or formula can\'t be broken)'],
  ['warning', 'main.tex', 12, 'Foo']
])

// rerun / bibtex detection
assert.equal(needsRerun('LaTeX Warning: Label(s) may have changed. Rerun to get cross-references right.'), true)
assert.equal(needsRerun(fixture('good')), false)
assert.equal(usesBibtex('\\bibdata{refs}'), true)
assert.equal(usesBibtex('\\relax'), false)
assert.deepEqual(parseTexLog(''), [])
// an undefined citation / reference finds every place the key is still used, and nothing else
const uses = (msg, text) => findInText(text, usagePattern(msg), { ...DEFAULT_OPTIONS, regex: true, caseSensitive: true }).map((m) => m.line)
const doc = String.raw`As shown \cite{smith20}.
See \citep[p.~4]{jones, smith20}.
Also \citet*{smith2020} and smith20.
\nocite{ smith20 }
Fig. \ref{fig:a} and \autoref{fig:a}
\label{fig:a}`
assert.deepEqual(uses("Citation `smith20' on page 1 undefined", doc), [1, 2, 4], 'not a longer key, plain text or a label')
assert.deepEqual(uses("natbib: Citation `smith20' on page 1 undefined", doc), [1, 2, 4])
assert.deepEqual(uses("Reference `fig:a' on page 2 undefined", doc), [5, 5])
assert.equal(usagePattern('Undefined control sequence'), null)
assert.equal(usagePattern('There were undefined references'), null)
// a package warning with no line finds the \usepackage that loads it
{
  const pre = String.raw`\documentclass[journal]{IEEEtran}
\usepackage{amsmath,amssymb}
\usepackage[font=small]{subcaption}
\usepackage{graphicx}
% \usepackage{caption}`
  const loads = (msg) => findInText(pre, packagePattern(msg), { ...DEFAULT_OPTIONS, regex: true, caseSensitive: true }).map((m) => m.line)
  assert.deepEqual(loads('caption: Unknown document class (or package), standard defaults will be used'), [3, 5], 'subcaption is what loads caption (the commented line also matches: search is plain text)')
  assert.deepEqual(loads('amssymb: something'), [2], 'a package in a list')
  assert.equal(packagePattern('Font: Font shape undefined'), null, 'LaTeX font warnings are not a package')
  assert.equal(packagePattern('Undefined control sequence.'), null)
}
console.log('texlog.check: ok')
