// Run: node --no-warnings src/shared/project-tools.check.mjs
// Outline, project search/replace and bibliography tools (the pure parts).
import assert from 'node:assert/strict'
import { buildOutline, cleanTitle, resolveInput, scanStructure } from './outline.ts'
import { findInText, replaceInText, buildRegex } from './search.ts'
import { appendEntries, bibliographyKind, citationUsage, extractDoi, rawEntries, recordEntry, removeEntry, suggestKey, uniqueKey, useBibtex, withKey } from './bibtools.ts'

const R = String.raw

// ── outline ──
assert.equal(cleanTitle(R`Intro to \emph{Things} \& \LaTeX~users $x$`), 'Intro to Things & LaTeX users x')
assert.equal(resolveInput('chapters/intro'), 'chapters/intro.tex')
assert.equal(resolveInput('./a.tex'), 'a.tex')
const main = [R`\documentclass{article}`, R`\begin{document}`, R`\section{One}`, R`% \section{Commented}`, R`\subsection*{One A}`, R`\include{chapters/two}`, R`\section[short]{Three \textbf{bold}}`, R`\input{missing}`].join('\n')
const two = [R`\chapter{Two}`, R`\section{Two A}`, R`\input{main}`].join('\n') // a cycle back to main
const files = { 'main.tex': main, 'chapters/two.tex': two }
const outline = await buildOutline(async (p) => files[p] ?? null, 'main.tex')
assert.deepEqual(outline.map((o) => [o.level, o.title, o.file, o.line]), [
  [2, 'One', 'main.tex', 3], [3, 'One A', 'main.tex', 5],
  [1, 'Two', 'chapters/two.tex', 1], [2, 'Two A', 'chapters/two.tex', 2],
  [2, 'Three bold', 'main.tex', 7]
], 'headings in reading order, followed into included files, cycles and missing files survived')
assert.deepEqual(scanStructure(R`\section{a}` + '\n' + R`\input{x}`).map((p) => p.kind), ['heading', 'input'])

// ── search ──
const text = 'Hello hello HELLO\r\nworld hello_world hello\nnothing'
assert.deepEqual(findInText(text, 'hello', { caseSensitive: false, wholeWord: false, regex: false }).map((m) => [m.line, m.col]), [[1, 1], [1, 7], [1, 13], [2, 7], [2, 19]])
assert.equal(findInText(text, 'hello', { caseSensitive: true, wholeWord: false, regex: false }).length, 3, 'case sensitive: hello ×1 line 1, hello_world, hello')
assert.deepEqual(findInText(text, 'hello', { caseSensitive: false, wholeWord: true, regex: false }).map((m) => [m.line, m.col]), [[1, 1], [1, 7], [1, 13], [2, 19]], 'whole word excludes hello_world')
assert.deepEqual(findInText('a1 b22 c', R`[a-z]\d+`, { caseSensitive: false, wholeWord: false, regex: true }).map((m) => m.length), [2, 3])
assert.deepEqual(findInText('x', '', { caseSensitive: false, wholeWord: false, regex: false }), [])
assert.throws(() => buildRegex('(', { caseSensitive: false, wholeWord: false, regex: true }), /Not a valid pattern/)
assert.equal(findInText('a.b', 'a.b', { caseSensitive: false, wholeWord: false, regex: false }).length, 1, 'special characters are literal when regex is off')
assert.equal(findInText('axb', 'a.b', { caseSensitive: false, wholeWord: false, regex: false }).length, 0)
// replace
assert.deepEqual(replaceInText('one two one\r\nonE', 'one', '1', { caseSensitive: false, wholeWord: false, regex: false }), { text: '1 two 1\r\n1', count: 3 })
assert.deepEqual(replaceInText('price $5', '$5', '$6', { caseSensitive: false, wholeWord: false, regex: false }), { text: 'price $6', count: 1 }, 'a literal replacement keeps $')
assert.deepEqual(replaceInText('John Smith', R`(\w+) (\w+)`, '$2, $1', { caseSensitive: false, wholeWord: false, regex: true }), { text: 'Smith, John', count: 1 })
assert.equal(replaceInText('keep', 'zzz', 'y', { caseSensitive: false, wholeWord: false, regex: false }).count, 0)

// ── bibliography ──
const pasted = R`@article{Shannon_1948,
  author = {Shannon, Claude E.},
  title = {A Mathematical Theory of Communication},
  year = {1948}
}
@comment{ignore me}
@book{cover, author={Thomas M. Cover and Joy Thomas}, title={Elements of Information Theory}, year={2006}}`
const raws = rawEntries(pasted)
assert.deepEqual(raws.map((r) => r.key), ['Shannon_1948', 'cover'])
assert.ok(raws[0].raw.endsWith('}') && !raws[0].raw.includes('@book'))
assert.equal(suggestKey(raws[0].raw), 'shannon1948mathematical')
assert.equal(suggestKey(raws[1].raw), 'cover2006elements')
assert.equal(suggestKey(R`@misc{x, title = {The Title}}`), 'ref' + 'title')
assert.ok(withKey(raws[0].raw, 'new1').startsWith('@article{new1,'))
assert.equal(uniqueKey('a', new Set(['b'])), 'a')
assert.equal(uniqueKey('a', new Set(['a'])), 'aa')
assert.equal(uniqueKey('a', new Set(['a', 'aa'])), 'ab')
assert.equal(extractDoi('10.1109/5.771073'), '10.1109/5.771073')
assert.equal(extractDoi('https://doi.org/10.1109/5.771073.'), '10.1109/5.771073')
assert.equal(extractDoi('doi: 10.1000/xyz123'), '10.1000/xyz123')
assert.equal(extractDoi('not a doi'), null)
assert.equal(extractDoi('see 10.1109/5.771073 for more'), null, 'only a lone DOI counts')
assert.equal(appendEntries('', ['@a{x,}']), '@a{x,}\n')
assert.equal(appendEntries('@b{y,}\n\n', ['@a{x,}', '@c{z,}']), '@b{y,}\n\n@a{x,}\n\n@c{z,}\n')
// a record from the internet: an entry of our own made from its fields, and nothing in it that could run (audit #65, #74, #75)
const record = R` @article{10.1_x"y(z), title={Schr{\"o}dinger \& the $\alpha$-ray in C#: {\textit{A} \'{e}tude}}, author = "M{\"u}ller, J.",url={http://x.org/#a%20b} , year=1948, month=jul, booktitle={So on \ldots} }`
const ours = '@article{ref,\n' + [R`title={Schr{\"o}dinger \& the $\alpha$-ray in C#: {\textit{A} \'{e}tude}}`, R`author={M{\"u}ller, J.}`, 'url={http://x.org/#a%20b}', 'year={1948}', 'month=jul', R`booktitle={So on \ldots{}}`].map((l) => '  ' + l).join(',\n') + '\n}'
assert.equal(recordEntry(record + '\n@preamble{"' + R`\input{x}` + '"}'), ours, 'what follows the entry is dropped')
assert.equal(recordEntry('@preamble{"' + R`\input{x}` + '"}\n' + record), ours, 'and what comes before it')
assert.equal(recordEntry(R`@book(b, title="G{\"o}del {"}s", note={(a)},)` + ' x'), '@book{ref,\n' + R`  title={G{\"o}del {"}s},` + '\n  note={(a)}\n}')
assert.equal(suggestKey(ours), 'muller1948')
for (const bad of [
  R`{Plain \typeout{x}}`, R`{\input{x}}`, R`{\csname input\endcsname}`, R`{\catcode` + '`@=0}', R`{^^5ctypeout{x}}`, R`{\@input x}`, '{\\ty\u0000peout{x}}', '{x \\}', R`{\c@page}`,
  R`"\t" # "ypeout{x}"`, R`"\" # "typeout{x}"`, R`{\} # {typeout{x}}`, R`{a @preamble{"\t" # "ypeout{x}"}}`, R`{a @ article(x, title="\t" # "y")}`, R`1, %" , note = "\" # "typeout{x}"`, '"a}b"', 'a.b', '', '{A} note={B}'
]) for (const key of ['x', 'x"y', '"', 'x%']) assert.throws(() => recordEntry(`@article{${key}, author={A}, title=${bad}, year={2020}}`), /and paste it here/, bad)
for (const none of ['@article{x, title={never closed}', '@article{x, title="never closed}', 'x']) assert.throws(() => recordEntry(none))
assert.equal(recordEntry('@misc{x, note={a\u0001\n b}}'), '@misc{ref,\n  note={a b}\n}', 'control characters become spaces')
// only ordinary types and fields (security audit #77); commands that are words only in titles; a key isn't needed
assert.equal(recordEntry(R`@IEEEtranBSTCTL{x, author={A}, CTLname_format_string={\in{}put{x}}, execute={\input{x}}}`), '@misc{ref,\n  author={A}\n}')
assert.equal(recordEntry('@article{, year={2020}}'), '@article{ref,\n  year={2020}\n}')
assert.throws(() => recordEntry(R`@article{x, author={\in{}put{x}}}`), /and paste it here/)
// the key made for it is letters and digits only, whatever the fields say, and is put in as it is
assert.equal(suggestKey(R`@misc{k, title={}, year={,note="\"#"typeout{X}"}}`), 'ref')
assert.equal(withKey('@misc{k, a={b}}', "$`$'$&$1"), "@misc{$`$'$&$1, a={b}}")

// usage
const use = citationUsage([R`See \cite{a,b} and \citep[p.~3]{a}; \nocite{*} % \cite{commented}`, R`\textcite{c}`], ['a', 'b', 'unused'])
assert.deepEqual(use.cited, { a: 2, b: 1, c: 1 })
assert.deepEqual(use.missing, ['c'])
// how a paper gets its bibliography, and making it read a .bib file
assert.equal(bibliographyKind(R`\bibliography{refs}`), 'bibtex')
assert.equal(bibliographyKind(R`\addbibresource{x.bib}`), 'bibtex')
assert.equal(bibliographyKind(R`% \bibliography{refs}` + '\n' + R`\section{x}`), 'none', 'commented out does not count')
assert.equal(bibliographyKind(R`\begin{thebibliography}{9}\bibitem{a} A\end{thebibliography}`), 'manual')
assert.equal(bibliographyKind(R`\section{x}`), 'none')
assert.equal(
  useBibtex(R`\begin{document}` + '\nText\n' + R`\end{document}` + '\n', 'references.bib'),
  R`\begin{document}` + '\nText\n' + R`\bibliographystyle{plain}` + '\n' + R`\bibliography{references}` + '\n\n' + R`\end{document}` + '\n'
)
const ieee = R`\documentclass[conference]{IEEEtran}` + '\n' + R`\begin{document}` + '\nText\n' + R`\begin{thebibliography}{1}` + '\n' + R`\bibitem{x} Someone.` + '\n' + R`\end{thebibliography}` + '\n' + R`\end{document}` + '\n'
assert.equal(useBibtex(ieee, 'references.bib'), R`\documentclass[conference]{IEEEtran}` + '\n' + R`\begin{document}` + '\nText\n' + R`\bibliographystyle{IEEEtran}` + '\n' + R`\bibliography{references}` + '\n' + R`\end{document}` + '\n', 'a hand-written list is replaced, with the IEEE style')
assert.ok(useBibtex('no end', 'a.bib').endsWith(R`\bibliography{a}` + '\n'))

// removing an entry from a .bib file
{
  const bib = `% my refs
@article{a1,
  title = {The {GPU} era},
  year = 2020
}

@book{b2, title = "Two" }

@misc(c3,
  note = {x}
)
`
  assert.equal(removeEntry(bib, 'b2'), `% my refs
@article{a1,
  title = {The {GPU} era},
  year = 2020
}

@misc(c3,
  note = {x}
)
`, 'a middle entry goes with one blank line')
  assert.equal(removeEntry(bib, 'a1'), `% my refs

@book{b2, title = "Two" }

@misc(c3,
  note = {x}
)
`, 'nested braces in a value are matched; the comment above stays')
  assert.equal(removeEntry(bib, 'c3'), `% my refs
@article{a1,
  title = {The {GPU} era},
  year = 2020
}

@book{b2, title = "Two" }

`, 'an entry in parentheses')
  assert.equal(removeEntry(bib, 'b'), null, 'only the exact key')
  assert.equal(removeEntry('@article{x, title = {never closed', 'x'), null, 'an unclosed entry is left alone')
  assert.equal(removeEntry('@article{x, a = {1}}\n', 'x'), '', 'the only entry')
}
console.log('project-tools.check: ok')
