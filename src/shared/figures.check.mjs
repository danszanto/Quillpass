// Run: node --no-warnings src/shared/figures.check.mjs
import assert from 'node:assert/strict'
import { addPackage, equationsIn, tablesIn, subfigurePackage, SUBFIG_OPTIONS, hasBooktabs, isTableFile, tableGrid, figureBlock, figureFileLabel, figureGrid, figureName, figurePreviewDoc, figureSnippet, figureUsage, fileKind, hasSubfigurePackage, inputUses, isFigureFile, looksBinary, missingGraphics } from './figures.ts'
import { readFileSync } from 'node:fs'
const R = String.raw

assert.equal(figureName('My Plot (2).PNG', () => false), 'My-Plot-2.png')
assert.equal(figureName('x.png', (n) => n === 'x.png' || n === 'x-2.png'), 'x-3.png', 'never overwrites')
assert.equal(figureName('???.jpg', () => false), 'figure.jpg')
assert.equal(figureName('scan.JPEG', () => false), 'scan.jpeg')
assert.equal(figureSnippet('a.png'), '\\begin{figure}[ht]\n  \\centering\n  \\includegraphics[width=\\linewidth]{figures/a.png}\n  \\caption{}\n  \\label{fig:a}\n\\end{figure}\n')
const have = new Set(['figures/a.png', 'b.pdf'])
const miss = (t) => missingGraphics(t, (p) => have.has(p)).map((m) => m.path)
assert.deepEqual(miss('\\includegraphics{figures/a.png} \\includegraphics[width=3cm]{figures/a} \\includegraphics*{b}'), [], 'present, extension optional')
assert.deepEqual(miss('\\includegraphics{figures/nope.png}\n\\includegraphics{./c}'), ['figures/nope.png', 'c'])
assert.deepEqual(miss('% \\includegraphics{x.png}\n50\\% \\includegraphics{y.png}'), ['y.png'], 'comments skipped, escaped % is not a comment')
assert.deepEqual(miss('\\graphicspath{{img/}} \\includegraphics{z}'), [], 'graphicspath: no guessing')
assert.deepEqual(miss('\\includegraphics{\\figdir/z}'), [], 'macro paths are skipped')
const t = 'x \\includegraphics{zz.png}'
const [m] = missingGraphics(t, () => false)
assert.equal(t.slice(m.start, m.end), 'zz.png')

// how a file opens
for (const p of ['figures/a.png', 'x.JPG', 'y.jpeg', 'z.gif', 'w.webp', 'b.bmp']) assert.equal(fileKind(p), 'image', p)
assert.equal(fileKind('figures/plot.pdf'), 'pdf')
for (const p of ['a.tiff', 'fonts/x.otf', 'data.zip', 'paper.docx', 'out.dvi', 'r.mat']) assert.equal(fileKind(p), 'binary', p)
for (const p of ['main.tex', 'refs.bib', 'notes.md', 'fig.svg', 'plot.eps', 'Makefile', '.latexmkrc', 'data.csv']) assert.equal(fileKind(p), 'text', p)
assert.equal(looksBinary('\\section{A}\nText'), false)
assert.equal(looksBinary('PK\u0003\u0004\u0000\u0000junk'), true)

// the figure block for any path; the pasted-figure snippet still uses figures/
assert.equal(figureBlock('img/a/plot.png'), R`\begin{figure}[ht]` + '\n  ' + R`\centering` + '\n  ' + R`\includegraphics[width=\linewidth]{img/a/plot.png}` + '\n  ' + R`\caption{}` + '\n  ' + R`\label{fig:plot}` + '\n' + R`\end{figure}` + '\n')
assert.equal(figureSnippet('p.png'), figureBlock('figures/p.png'))
// where each figure is used (Figures panel)
{
  const imgs = ['figures/plot.png', 'figures/map.pdf', 'logo.jpg', 'figures/unused.png', 'img/x.png']
  const texts = [
    { file: 'main.tex', text: R`\begin{figure}` + '\n' + R`\includegraphics[width=\linewidth]{figures/plot.png}` + '\n' + R`\includegraphics{./logo.jpg}` + '\n% ' + R`\includegraphics{figures/unused.png}` },
    { file: 'sections/a.tex', text: 'x\n' + R`\includegraphics*[scale=.5]{figures/map}` + '\n' + R`\includegraphics{figures/plot}` + '\n' + R`\includegraphics{gone.png}` + '\n' + R`\includegraphics{\figdir/z}` }
  ]
  const r = figureUsage(texts, imgs)
  assert.deepEqual(r.uses['figures/plot.png'], [{ file: 'main.tex', line: 2 }, { file: 'sections/a.tex', line: 3 }], 'with and without its extension')
  assert.deepEqual(r.uses['figures/map.pdf'], [{ file: 'sections/a.tex', line: 2 }], 'LaTeX finds map.pdf for {figures/map}; a starred one with options counts')
  assert.deepEqual(r.uses['logo.jpg'], [{ file: 'main.tex', line: 3 }], './ is the same folder')
  assert.deepEqual(r.uses['figures/unused.png'], [], 'a commented-out include is no use')
  assert.deepEqual(r.uses['img/x.png'], [])
  assert.deepEqual(r.missing, [{ path: 'gone.png', file: 'sections/a.tex', line: 4 }], 'a missing file is reported; one built from a macro is not')
  const g = figureUsage([{ file: 'main.tex', text: R`\graphicspath{{img/}{./figures/}}` + '\n' + R`\includegraphics{x}` + '\n' + R`\includegraphics{plot.png}` }], imgs)
  assert.deepEqual([g.uses['img/x.png'], g.uses['figures/plot.png'], g.missing], [[{ file: 'main.tex', line: 2 }], [{ file: 'main.tex', line: 3 }], []], R`\graphicspath folders are searched`)
}
// each use knows the label of the (sub)figure around it
{
  const text = R`\begin{figure}
  \centering
  \begin{subfigure}{.5\linewidth}\includegraphics{a.png}\caption{A}\label{fig:a}\end{subfigure}
  \includegraphics{b.png}
  \caption{Both}\label{fig:both}
\end{figure}
\includegraphics{c.png}
\begin{figure}\includegraphics{d.png}\caption{No label}\end{figure}`
  const r = figureUsage([{ file: 'main.tex', text }], ['a.png', 'b.png', 'c.png', 'd.png'])
  assert.deepEqual([r.uses['a.png'][0].label, r.uses['b.png'][0].label, r.uses['c.png'][0].label, r.uses['d.png'][0].label], ['fig:a', 'fig:both', undefined, undefined], 'the innermost environment; none outside a figure or without a label')
}
// figure files (fixture: a real paper's figures/multifig.tex, a 2×2 subfigure grid)
{
  const multi = readFileSync(new URL('./fixtures/figures/multifig.tex', import.meta.url), 'utf8')
  assert.equal(isFigureFile(multi), true)
  assert.equal(isFigureFile(R`\documentclass{article}\begin{document}\begin{figure}x\end{figure}\end{document}`), false, 'a whole document is not a figure file')
  assert.equal(isFigureFile(R`\section{Intro} text`), false)
  assert.equal(isFigureFile(R`% \begin{figure}` + '\ntext'), false, 'a commented figure does not count')
  // a section with prose and an inline figure compiles with the paper, it is not a figure file (like a real paper's sources.tex)
  assert.equal(isFigureFile(R`\section{Sources}` + '\nSee ' + R`\ref{sec:a} and \cite{k}.` + '\n' + R`\begin{figure}[ht]\centering\includegraphics{a.png}\caption{A}\label{fig:a}\end{figure}` + '\nMore text.\n' + R`\input{figures/multifig}`), false, 'a section with an inline figure')
  assert.equal(isFigureFile('Just a sentence.\n' + R`\begin{figure*}x\end{figure*}`), false, 'any text outside the figure makes it a section')
  assert.equal(isFigureFile('% the dipole figure\n\n' + R`\begin{figure}[!t]` + '\n  x\n' + R`\end{figure}` + '\n\n'), true, 'comments and blank lines around it are fine')
  assert.equal(isFigureFile(R`\begin{figure}a\end{figure}` + '\n' + R`\begin{figure*}b\end{figure*}`), true, 'a few figures and nothing else')
  assert.equal(figureFileLabel(multi), 'fig:all', "the figure's own label, not a subfigure's")
  assert.equal(figureFileLabel(R`\begin{figure}\includegraphics{a}\caption{A}\end{figure}`), undefined)

  const texts = [
    { file: 'sections/sources.tex', text: 'x\n' + R`\input{figures/multifig}` + '\n% ' + R`\input{figures/multifig}` },
    { file: 'main.tex', text: R`\input{./figures/multifig.tex}` + '\n' + R`\input{figures/multifig2}` },
    { file: 'figures/multifig.tex', text: multi }
  ]
  assert.deepEqual(inputUses(texts, 'figures/multifig.tex'), [{ file: 'sections/sources.tex', line: 2 }, { file: 'main.tex', line: 1 }], 'with or without .tex and ./; not a commented one, not a longer name')

  const main = R`\documentclass[journal]{IEEEtran}` + '\n' + R`\usepackage{graphicx}` + '\n' + R`\usepackage{subcaption}` + '\n' + R`\begin{document}` + '\nBody\n' + R`\end{document}`
  assert.equal(figurePreviewDoc(main, 'figures/multifig.tex', multi),
    R`\documentclass[journal]{IEEEtran}` + '\n' + R`\usepackage{graphicx}` + '\n' + R`\usepackage{subcaption}` + '\n' + R`\begin{document}` + '\n' + R`\pagestyle{empty}` + '\n' + R`\input{figures/multifig}` + '\n' + R`\end{document}` + '\n', 'the paper\'s preamble, then only the figure')
  assert.ok(figurePreviewDoc(main, 'f.tex', R`\begin{figure*}x\end{figure*}`).includes(R`\onecolumn` + '\n' + R`\input{f}`), 'a figure* gets \\onecolumn')
  assert.equal(figurePreviewDoc(R`\documentclass{article}`, 'f.tex', multi), null)

  assert.equal(subfigurePackage(main), 'subcaption')
  assert.equal(subfigurePackage(R`\usepackage[font=small]{caption,subcaption}`), 'subcaption')
  assert.equal(subfigurePackage(R`\usepackage[caption=false,font=footnotesize]{subfig}`), 'subfig', "IEEEtran's recommended line")
  assert.equal(subfigurePackage(R`\usepackage{caption}` + '\n% ' + R`\usepackage{subcaption}` + '\n%  ' + R`\usepackage{subfig}`), null, 'commented lines (as in IEEE\'s bare templates) do not count')
  assert.equal(hasSubfigurePackage(main), true)
  assert.equal(addPackage(R`\documentclass{article}` + '\n' + R`\usepackage{a}` + '\n' + R`\usepackage{b}` + '\n' + R`\begin{document}`, 'subcaption'),
    R`\documentclass{article}` + '\n' + R`\usepackage{a}` + '\n' + R`\usepackage{b}` + '\n' + R`\usepackage{subcaption}` + '\n' + R`\begin{document}`, 'after the last \\usepackage')
  assert.equal(addPackage(R`\documentclass{article}` + '\n' + R`\begin{document}`, 'x'), R`\documentclass{article}` + '\n' + R`\usepackage{x}` + '\n' + R`\begin{document}`, 'or after \\documentclass')
  assert.equal(addPackage(R`\documentclass{IEEEtran}` + '\n' + R`\begin{document}`, 'subfig', SUBFIG_OPTIONS), R`\documentclass{IEEEtran}` + '\n' + R`\usepackage[caption=false,font=footnotesize]{subfig}` + '\n' + R`\begin{document}`, 'with options')

  // subfig (the default): the multifig.tex structure converted to subfig, \subfloat[\label{…}]{picture sized to the cell}
  const s = figureGrid(2, 2, { wide: false, subcaptions: true, label: 'fig:field', caption: 'Field.', pictures: ['figures/pictures/image1.png', null, 'figures/pictures/image3.png', null] })
  assert.equal((s.match(/\\subfloat\[\\label\{fig:field-[a-d]\}\]\{%/g) || []).length, 4, 'four \\subfloat with their labels in the sub-caption')
  assert.ok(s.includes(R`\includegraphics[width=0.48\linewidth]{figures/pictures/image1.png}}%`) && s.includes(R`\includegraphics[width=0.48\linewidth]{figures/pictures/image3.png}}`), 'pictures sized to the cell, the row\'s first ends in %')
  assert.ok(s.includes(R`\fbox{\parbox[c][0.29\linewidth][c]{0.45\linewidth}{\centering\small picture (b)}}`), 'a placeholder sized to its cell')
  assert.ok(!s.includes('subfigure') && (s.match(/\\hfill/g) || []).length === 2 && (s.match(/\\vspace\{1em\}/g) || []).length === 1, 'no subfigure environments; the rows as before')
  assert.equal(figureFileLabel(s), 'fig:field', "the figure's own label, not a \\subfloat's")
  assert.deepEqual(figureUsage([{ file: 'f.tex', text: s }], ['figures/pictures/image1.png', 'figures/pictures/image3.png']).uses['figures/pictures/image3.png'][0].label, 'fig:field-c', 'a picture in a \\subfloat refers to its own label')
  assert.equal(figureFileLabel(multi.replace(R`\caption{Four cases in a 2 by 2 grid.}`, R`\caption{All.}`)), 'fig:all')

  // subcaption, for a paper that loads it: the original hand-written 2×2 structure
  const g = figureGrid(2, 2, { wide: false, subcaptions: true, label: 'fig:field', caption: 'Field.', pictures: ['figures/pictures/image1.png', null, 'figures/pictures/image3.png', null], style: 'subcaption' })
  assert.equal((g.match(/\\begin\{subfigure\}\[b\]\{0\.48\\linewidth\}/g) || []).length, 4, 'four 0.48-wide subfigures')
  assert.equal((g.match(/\\hfill/g) || []).length, 2, 'one \\hfill per row')
  assert.equal((g.match(/\\vspace\{1em\}/g) || []).length, 1, 'one gap between the two rows')
  assert.ok(g.includes(R`\includegraphics[width=\linewidth]{figures/pictures/image1.png}`) && g.includes('placeholder'), 'pictures where given, placeholders elsewhere')
  assert.deepEqual([...g.matchAll(/\\label\{([^}]+)\}/g)].map((m) => m[1]), ['fig:field-a', 'fig:field-b', 'fig:field-c', 'fig:field-d', 'fig:field'])
  assert.ok(g.startsWith(R`\begin{figure}[!t]`) && g.trimEnd().endsWith(R`\end{figure}`))
  assert.equal(figureFileLabel(g), 'fig:field', 'what it writes is a figure file with its own label')
  assert.equal(isFigureFile(g), true)
  const three = figureGrid(1, 3, { wide: true, subcaptions: false, label: 'fig:x', caption: '', pictures: [] })
  assert.ok(three.startsWith(R`\begin{figure*}`) && (three.match(/\\begin\{minipage\}\[b\]\{0\.31\\linewidth\}/g) || []).length === 3 && !three.includes('subfigure'), 'across both columns, three 0.31 minipages without sub-captions')
  const one = figureGrid(1, 1, { wide: false, subcaptions: true, label: 'fig:one', caption: 'One.', pictures: ['p.png'] })
  assert.ok(!one.includes('subfigure') && one.includes(R`\includegraphics[width=\linewidth]{p.png}`), 'a single picture needs no subfigure')

  // merged cells: two pictures over one as wide as both (0.48 + 0.02 + 0.48 = 0.98), in each style
  const pics = ['a.png', 'b.png', 'c.png']
  const sf = figureGrid(2, 2, { wide: false, subcaptions: true, label: 'fig:m', caption: '', pictures: pics, spans: [[1, 1], [2]] })
  assert.equal((sf.match(/\\subfloat/g) || []).length, 3, 'three cells, not four')
  assert.ok(sf.includes(R`\includegraphics[width=0.48\linewidth]{a.png}}%`) && sf.includes(R`\includegraphics[width=0.98\linewidth]{c.png}}`) && !sf.includes(R`{c.png}}%`), 'the merged cell is 0.98 wide and ends its row without %')
  assert.deepEqual([...sf.matchAll(/\\label\{([^}]+)\}/g)].map((m) => m[1]), ['fig:m-a', 'fig:m-b', 'fig:m-c', 'fig:m'], 'letters run through the cells')
  assert.equal((sf.match(/\\hfill/g) || []).length, 1, 'one \\hfill, in the top row')
  const sc = figureGrid(2, 2, { wide: false, subcaptions: true, label: 'fig:m', caption: '', pictures: [], spans: [[1, 1], [2]], style: 'subcaption' })
  assert.ok(sc.includes(R`\begin{subfigure}[b]{0.98\linewidth}`) && (sc.match(/\{0\.48\\linewidth\}/g) || []).length === 2, 'subcaption: two 0.48 subfigures and a 0.98 one')
  assert.ok(sc.includes(R`\parbox[c][0.28\linewidth]`), "the merged placeholder keeps a single cell's height")
  const mp = figureGrid(1, 3, { wide: true, subcaptions: false, label: 'fig:m', caption: '', pictures: [], spans: [[2, 1]] })
  assert.ok(mp.includes(R`\begin{minipage}[b]{0.64\linewidth}`) && mp.includes(R`\begin{minipage}[b]{0.31\linewidth}`), 'minipages: 0.31 + 0.02 + 0.31 = 0.64, then 0.31')
  // spans that don't add up to the columns are ignored for that row
  assert.equal(figureGrid(2, 2, { wide: false, subcaptions: true, label: 'fig:m', caption: '', pictures: [], spans: [[1], [1, 1]] }), figureGrid(2, 2, { wide: false, subcaptions: true, label: 'fig:m', caption: '', pictures: [] }))
}
// tables
{
  const t = tableGrid(3, 3, { wide: false, header: true, booktabs: true, label: 'tab:res', caption: 'Results.' })
  assert.equal(t, [
    R`\begin{table}[!t]`, R`    \centering`, R`    \caption{Results.}`, R`    \label{tab:res}`, R`    \begin{tabular}{lcc}`,
    R`        \toprule`, R`        Header 1 & Header 2 & Header 3 \\`, R`        \midrule`,
    R`         &  & \\`, R`         &  & \\`,
    R`        \bottomrule`, R`    \end{tabular}`, R`\end{table}`, ''
  ].join('\n'), 'caption above, header row + two body rows, booktabs rules')
  const plain = tableGrid(2, 2, { wide: true, header: false, booktabs: false, label: 'tab:p', caption: '' })
  assert.ok(plain.startsWith(R`\begin{table*}`) && !plain.includes('Header') && (plain.match(/\\hline/g) || []).length === 2 && (plain.match(/\\\\$/gm) || []).length === 2, 'table*, no header, \\hline rules, two body rows')
  assert.equal(isTableFile(t), true)
  assert.equal(isFigureFile(t), false, 'a table file is not a figure file')
  assert.equal(isTableFile(R`\section{A} text ` + t), false, 'a section with a table compiles with the paper')
  assert.ok(figurePreviewDoc(R`\documentclass{article}\begin{document}x\end{document}`, 'tables/p.tex', plain).includes(R`\onecolumn`), 'a table* gets \\onecolumn in its preview')
  assert.equal(hasBooktabs(R`\usepackage{graphicx,booktabs}`), true)
  assert.equal(hasBooktabs(R`\usepackage{graphicx}`), false)
  // Tables tab: each table environment's line, label and caption (nested braces kept, spaces collapsed)
  assert.equal(figureFileLabel(t), 'tab:res', "a table file's label")
  const section = R`\section{Results}` + '\nText.\n' + R`\begin{table}[ht]` + '\n' + R`\caption[Short]{Error in \si{\decibel} for {all}` + '\n  ' + R`cases.}` + '\n' + R`\label{tab:err}` + '\n' + R`\end{table}` + '\n% ' + R`\begin{table}\label{tab:old}\end{table}` + '\n' + R`\begin{table*}x\end{table*}`
  assert.deepEqual(tablesIn(section), [
    { line: 3, label: 'tab:err', caption: R`Error in \si{\decibel} for {all} cases.` },
    { line: 9 }
  ], 'two tables (the commented one ignored); the second has neither caption nor label')
  assert.deepEqual(tablesIn(t), [{ line: 1, label: 'tab:res', caption: 'Results.' }])
}

// equationsIn: every display-math form, labels per line, numbered or not, subequations as one entry
{
  const R = String.raw
  const eq = (t) => equationsIn(t).map(({ line, env, labels, numbered, parts }) => ({ line, env, labels, numbered, ...(parts !== undefined ? { parts } : {}) }))
  const forms = ['equation', 'multline', 'align', 'alignat', 'flalign', 'gather', 'eqnarray', 'IEEEeqnarray', 'dmath', 'dgroup', 'displaymath']
  for (const env of forms) {
    assert.deepEqual(eq(`text\n\\begin{${env}}\n  a = b \\label{eq:x}\n\\end{${env}}\nmore`), [{ line: 2, env, labels: ['eq:x'], numbered: env !== 'displaymath' }], env)
    if (env !== 'displaymath') assert.deepEqual(eq(`\\begin{${env}*} a \\end{${env}*}`), [{ line: 1, env: env + '*', labels: [], numbered: false }], env + '*')
  }
  assert.deepEqual(eq(R`a \[ x^2 \] b $$ y $$ c \\[2pt] d`), [{ line: 1, env: R`\[`, labels: [], numbered: false }, { line: 1, env: '$$', labels: [], numbered: false }], R`\[ \] and $$, but not the \\[2pt] line break`)
  // a label on each line of an align; a nested split is part of its equation, not an entry of its own
  assert.deepEqual(eq(R`\begin{align}
  a &= b \label{eq:a} \\
  c &= d \label{eq:c}
\end{align}
\begin{equation}\begin{split} x &= y \\ &= z \end{split}\label{eq:s}\end{equation}`), [
    { line: 1, env: 'align', labels: ['eq:a', 'eq:c'], numbered: true },
    { line: 5, env: 'equation', labels: ['eq:s'], numbered: true }])
  // subequations: one entry, its parts counted
  assert.deepEqual(eq(R`\begin{subequations}\label{eq:sys}
\begin{equation} a \label{eq:sys-a} \end{equation}
\begin{equation} b \label{eq:sys-b} \end{equation}
\end{subequations}
after \begin{equation} c \end{equation}`), [
    { line: 1, env: 'subequations', labels: ['eq:sys', 'eq:sys-a', 'eq:sys-b'], numbered: true, parts: 2 },
    { line: 5, env: 'equation', labels: [], numbered: true }])
  // commented out: ignored; never closed: stops at the paragraph, so the next one is still found
  assert.deepEqual(eq('% \\begin{equation} no \\end{equation}\n\\begin{equation} half typed\n\nlater \\begin{gather} g \\end{gather}'), [
    { line: 2, env: 'equation', labels: [], numbered: true }, { line: 4, env: 'gather', labels: [], numbered: true }])
  const body = equationsIn(R`x \begin{equation} E = mc^2 \end{equation} y`)[0].body
  assert.equal(body, R`\begin{equation} E = mc^2 \end{equation}`, 'the body is the whole environment')
}
console.log('figures.check: ok')
