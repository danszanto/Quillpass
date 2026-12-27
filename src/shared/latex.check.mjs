// Run: node --no-warnings src/shared/latex.check.mjs
import assert from 'node:assert/strict'
import { completionContext, parseBib, parseLabels, unclosedEnvironment, mathAt, previewMath, labelKinds, COMMANDS } from './latex.ts'

const R = String.raw

// bib entries
const bib = R`@article{shannon1948,
  author = {Shannon, Claude E.},
  title = {A Mathematical Theory of {Communication}},
  year = 1948
}
@comment{ignored}
@book{cover2006, title = "Elements of Information Theory", author={Cover and Thomas}, year={2006}}
@string{x = "y"}
`
const entries = parseBib(bib)
assert.deepEqual(entries.map((e) => e.key), ['shannon1948', 'cover2006'])
assert.equal(entries[0].title, 'A Mathematical Theory of {Communication}')
assert.equal(entries[0].year, '1948')
assert.equal(entries[1].title, 'Elements of Information Theory')
assert.equal(entries[1].author, 'Cover and Thomas')

// labels
assert.deepEqual(parseLabels(R`\label{sec:intro} text % \label{commented}` + '\n' + R`\label{eq:one}`), ['sec:intro', 'eq:one'])

// what is being typed
const ctx = (s) => completionContext(s)
assert.deepEqual(ctx(R`see \cite{sha`), { kind: 'cite', prefix: 'sha', start: 10 })
assert.deepEqual(ctx(R`\citep[p. 3]{a,b`), { kind: 'cite', prefix: 'b', start: 15 })
assert.deepEqual(ctx(R`\cite{a, `), { kind: 'cite', prefix: '', start: 9 })
assert.equal(ctx(R`\autocite{x`).kind, 'cite')
assert.deepEqual(ctx(R`as in Eq.~\eqref{eq`), { kind: 'ref', prefix: 'eq', start: 17 })
assert.equal(ctx(R`\cref{a`).kind, 'ref')
assert.equal(ctx(R`\includegraphics[width=3cm]{fig`).kind, 'graphics')
assert.equal(ctx(R`\input{ch`).kind, 'input')
assert.deepEqual(ctx(R`\begin{it`), { kind: 'env', prefix: 'it', start: 7 })
assert.equal(ctx(R`\end{`).kind, 'env')
assert.equal(ctx(R`\usepackage[utf8]{input`).kind, 'package')
assert.equal(ctx(R`\usepackage{amsmath,gra`).prefix, 'gra')
assert.equal(ctx(R`\documentclass{art`).kind, 'class')
assert.equal(ctx(R`\bibliographystyle{pl`).kind, 'bibstyle')
assert.deepEqual(ctx(R`hello \sec`), { kind: 'command', prefix: 'sec', start: 6 })
assert.deepEqual(ctx('\\'), { kind: 'command', prefix: '', start: 0 })
assert.equal(ctx('plain text'), null)
assert.equal(ctx(R`% a comment \sec`), null, 'nothing inside a comment')
assert.equal(ctx(R`100\% \sec`).kind, 'command', 'an escaped percent is not a comment')

// closing the open environment
assert.equal(unclosedEnvironment(R`\begin{document}` + '\n' + R`\begin{itemize}` + '\n' + R`\item a`), 'itemize')
assert.equal(unclosedEnvironment(R`\begin{document}` + '\n' + R`\begin{itemize}\end{itemize}` + '\n'), 'document')
assert.equal(unclosedEnvironment(R`\begin{a}\begin{b}\end{b}\end{a}`), null)
assert.equal(unclosedEnvironment(R`% \begin{x}` + '\n'), null)

// the math around the cursor (for Modify equation)
{
  const body = (t, at) => { const s = mathAt(t, at); return s && [t.slice(s.bodyStart, s.bodyEnd), s.display, s.env] }
  const t = R`Let $x^2$ and \(y\) be. Cost \$5 and \$6.
\[ a+b \]
$$c$$ % not $here$
\begin{align*}
  e &= mc^2 \label{eq:e}
\end{align*}
\begin{equation}f\end{equation}`
  const at = (s, k = 0) => t.indexOf(s) + k
  assert.deepEqual(body(t, at('x^2')), ['x^2', false, undefined])
  assert.deepEqual(body(t, at('$x') ), ['x^2', false, undefined], 'on the opening delimiter')
  assert.deepEqual(body(t, at('y')), ['y', false, undefined])
  assert.equal(mathAt(t, at('Cost')), null, 'plain text')
  assert.equal(mathAt(t, at('$5', 1)), null, 'escaped dollars are not math')
  assert.deepEqual(body(t, at('a+b')), [' a+b ', true, undefined])
  assert.deepEqual(body(t, at('c$$')), ['c', true, undefined])
  assert.equal(mathAt(t, at('here')), null, 'a comment is not math')
  assert.deepEqual(body(t, at('mc^2')), ['\n  e &= mc^2 \\label{eq:e}\n', true, 'align*'])
  assert.deepEqual(body(t, at('f\\end')), ['f', true, 'equation'])
  const s = mathAt(t, at('mc^2'))
  assert.equal(t.slice(s.start, s.end).startsWith('\\begin{align*}') && t.slice(s.start, s.end).endsWith('\\end{align*}'), true)
}
assert.equal(previewMath(R` e &= mc^2 \label{eq:e} \nonumber`, 'align*'), R`\begin{aligned}e &= mc^2\end{aligned}`)
assert.equal(previewMath(R`{2} a &= b & c &= d`, 'alignat'), R`\begin{aligned} a &= b & c &= d\end{aligned}`)
assert.equal(previewMath('x^2'), 'x^2')

// what each label names
assert.deepEqual(labelKinds(R`\section{Intro}\label{s1}
Text.

\begin{figure}[ht]
  \begin{subfigure}{.5\linewidth}\includegraphics{a}\label{sf}\end{subfigure}
  \caption{A}\label{plot}
\end{figure}
\begin{align}
  a &= b \label{e1} \\
  c &= d \label{e2}
\end{align}
\begin{table}\caption{T}\label{t1}\end{table}
See it.\label{fig:loose} \label{eq:loose} \label{whatever}
% \label{gone}`), { s1: 'section', sf: 'figure', plot: 'figure', e1: 'equation', e2: 'equation', t1: 'table', 'fig:loose': 'figure', 'eq:loose': 'equation', whatever: 'other' })

// the lists are sane
assert.equal(new Set(COMMANDS.map((c) => c.name)).size, COMMANDS.length, 'command names are unique')
assert.equal(COMMANDS.find((c) => c.name === 'infty').detail, '∞  infinity', 'symbols: glyph, then the words to search by')
assert.ok(COMMANDS.every((c) => /^[A-Za-z]+$/.test(c.name) && c.detail), 'every entry has a plain name and a description')
console.log('latex.check: ok')
