// What the editor needs to know about LaTeX to autocomplete it: what the cursor is in the middle of typing, the
// references and citation keys defined in the paper's files, and lists of common commands, environments and packages.

export interface BibEntry { key: string; type: string; title?: string; author?: string; year?: string }

const stripComments = (text: string): string => text.replace(/(^|[^\\])%.*$/gm, '$1')

// Entries of a .bib file: citation key, type, and the title/author/year when they're easy to read.
export function parseBib(text: string): BibEntry[] {
  const out: BibEntry[] = []
  const head = /^\s*@(\w+)\s*[{(]\s*([^,\s{}]+)\s*,/gm
  const starts: { type: string; key: string; at: number; end: number }[] = []
  for (let m = head.exec(text); m; m = head.exec(text)) {
    if (/^(comment|string|preamble)$/i.test(m[1])) continue
    starts.push({ type: m[1].toLowerCase(), key: m[2], at: m.index, end: head.lastIndex })
  }
  starts.forEach((s, i) => {
    const body = text.slice(s.end, i + 1 < starts.length ? starts[i + 1].at : text.length)
    const field = (name: string): string | undefined => {
      const f = body.match(new RegExp(`(?:^|[\\s,])${name}\\s*=\\s*(?:\\{((?:[^{}]|\\{[^{}]*\\})*)\\}|"([^"]*)"|(\\w+))`, 'i'))
      const v = f?.[1] ?? f?.[2] ?? f?.[3]
      return v?.replace(/\s+/g, ' ').trim()
    }
    out.push({ key: s.key, type: s.type, title: field('title'), author: field('author'), year: field('year') })
  })
  return out
}

// \label{...} names in a .tex file (commented-out ones don't count).
export function parseLabels(text: string): string[] {
  return [...stripComments(text).matchAll(/\\label\s*\{([^}\s]+)\}/g)].map((m) => m[1])
}

export type CompletionKind = 'cite' | 'ref' | 'graphics' | 'input' | 'env' | 'package' | 'class' | 'bibstyle' | 'command'
export interface CompletionContext { kind: CompletionKind; prefix: string; start: number } // start: column index in the line where `prefix` begins

// What is being typed at the end of `before` (the line's text up to the cursor)? null when nothing is completable,
// including inside a comment. For comma-separated arguments (\cite{a,b}) the prefix is the part after the last comma.
export function completionContext(before: string): CompletionContext | null {
  if (/(^|[^\\])%/.test(before)) return null
  const arg = (re: RegExp, kind: CompletionKind): CompletionContext | null => {
    const m = before.match(re)
    if (!m) return null
    const whole = m[1]
    const cut = kind === 'cite' || kind === 'package' || kind === 'ref' ? whole.lastIndexOf(',') + 1 : 0
    const prefix = whole.slice(cut).replace(/^\s+/, '')
    return { kind, prefix, start: before.length - prefix.length }
  }
  return (
    arg(/\\(?:[a-zA-Z]*cite[a-zA-Z]*|nocite|footcite|fullcite)\*?(?:\[[^\]]*\]){0,2}\{([^}]*)$/, 'cite') ??
    arg(/\\(?:ref|eqref|autoref|cref|Cref|pageref|nameref|vref|subref|labelcref)\*?\{([^}]*)$/, 'ref') ??
    arg(/\\includegraphics\*?(?:\[[^\]]*\])?\{([^}]*)$/, 'graphics') ??
    arg(/\\(?:input|include|subfile)\{([^}]*)$/, 'input') ??
    arg(/\\(?:begin|end)\{([^}]*)$/, 'env') ??
    arg(/\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{([^}]*)$/, 'package') ??
    arg(/\\documentclass(?:\[[^\]]*\])?\{([^}]*)$/, 'class') ??
    arg(/\\bibliographystyle\{([^}]*)$/, 'bibstyle') ??
    (() => {
      const m = before.match(/\\([a-zA-Z@]*)$/)
      return m ? { kind: 'command' as const, prefix: m[1], start: before.length - m[1].length - 1 } : null
    })()
  )
}

// The innermost \begin{...} that hasn't been closed by the end of `text` (to suggest the matching \end{...}).
export function unclosedEnvironment(text: string): string | null {
  const stack: string[] = []
  for (const m of stripComments(text).matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
    if (m[1] === 'begin') stack.push(m[2])
    else { const i = stack.lastIndexOf(m[2]); if (i >= 0) stack.length = i }
  }
  return stack.length ? stack[stack.length - 1] : null
}

// What each \label names, for "Insert figure / equation reference": the innermost figure, equation-like or table
// environment around it, else a heading it follows directly; otherwise its prefix (fig:, eq:, tab:, sec:) decides.
export type LabelKind = 'figure' | 'equation' | 'table' | 'section' | 'other'
const ENV_KIND: Record<string, LabelKind> = {
  figure: 'figure', 'figure*': 'figure', wrapfigure: 'figure', subfigure: 'figure', SCfigure: 'figure',
  equation: 'equation', 'equation*': 'equation', align: 'equation', 'align*': 'equation', gather: 'equation', 'gather*': 'equation',
  multline: 'equation', 'multline*': 'equation', eqnarray: 'equation', 'eqnarray*': 'equation', flalign: 'equation', alignat: 'equation', subequations: 'equation',
  table: 'table', 'table*': 'table'
}
export function labelKinds(text: string): Record<string, LabelKind> {
  const out: Record<string, LabelKind> = {}
  const stack: string[] = []
  let afterHeading = false // a \section{…} just before, with no environment open
  for (const m of stripComments(text).matchAll(/\\(begin|end)\s*\{([^}]+)\}|\\label\s*\{([^}\s]+)\}|\\((?:sub)*section|chapter|part|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{|\n\s*\n/g)) {
    if (m[1] === 'begin') { stack.push(m[2]); afterHeading = false }
    else if (m[1] === 'end') { const i = stack.lastIndexOf(m[2]); if (i >= 0) stack.length = i }
    else if (m[4]) afterHeading = true
    else if (m[3]) {
      const env = [...stack].reverse().find((e) => ENV_KIND[e])
      const prefix = m[3].match(/^(fig|eq|eqn|tab|sec|ch)[:.-]/i)?.[1].toLowerCase()
      out[m[3]] = env ? ENV_KIND[env]
        : afterHeading && !stack.length ? 'section'
        : prefix === 'fig' ? 'figure' : prefix === 'eq' || prefix === 'eqn' ? 'equation' : prefix === 'tab' ? 'table' : prefix === 'sec' || prefix === 'ch' ? 'section' : 'other'
    } else afterHeading = false // a blank line ends "just after a heading"
  }
  return out
}

// ── equations ───────────────────────────────────────────────────────────────

// A piece of math in the source: its body is text.slice(bodyStart, bodyEnd), between the delimiters.
export interface MathSpan { start: number; end: number; bodyStart: number; bodyEnd: number; display: boolean; env?: string }

const MATH_ENVS = 'equation|align|gather|multline|eqnarray|displaymath|math|flalign|alignat'
const MATH_RE = new RegExp(String.raw`\\begin\{(${MATH_ENVS})(\*?)\}([\s\S]*?)\\end\{\1\2\}|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|(?<!\\)\$((?:\\.|[^$\\])+?)\$`, 'g')

// The math that `offset` is in (or touches), or null. Comments are skipped; offsets stay those of `text`.
export function mathAt(text: string, offset: number): MathSpan | null {
  const masked = text.replace(/(^|[^\\])(%.*)$/gm, (_, a: string, c: string) => a + ' '.repeat(c.length))
  for (const m of masked.matchAll(MATH_RE)) {
    const start = m.index!
    const end = start + m[0].length
    if (start > offset) return null
    if (offset > end) continue
    const g = [3, 4, 5, 6, 7].find((i) => m[i] !== undefined)!
    const bodyStart = start + (g === 3 ? m[0].indexOf('}') + 1 : g === 7 ? 1 : 2) // after \begin{env}, $, or $$ \[ \(
    return { start, end, bodyStart, bodyEnd: bodyStart + m[g].length, display: g !== 6 && g !== 7, env: m[1] ? m[1] + m[2] : undefined }
  }
  return null
}

// What to hand a browser math renderer (KaTeX) to preview a body: no \label, and multi-line environments as their
// inner-math equivalents so they render on their own.
export function previewMath(body: string, env?: string): string {
  let b = body.replace(/\\label\s*\{[^}]*\}|\\(nonumber|notag)\b/g, '').trim()
  const name = env?.replace('*', '')
  if (name === 'alignat') b = b.replace(/^\{\d+\}/, '')
  if (name && /^(align|flalign|alignat|eqnarray)$/.test(name)) return String.raw`\begin{aligned}${b}\end{aligned}`
  if (name && /^(gather|multline)$/.test(name)) return String.raw`\begin{gathered}${b}\end{gathered}`
  return b
}

// ── lists ───────────────────────────────────────────────────────────────────

export interface CommandInfo { name: string; snippet?: string; detail: string }

// name without the backslash; snippet in Monaco's snippet syntax ($1 = first stop, ${1:text} = placeholder)
export const COMMANDS: CommandInfo[] = [
  { name: 'section', snippet: 'section{$1}', detail: 'Section heading' },
  { name: 'subsection', snippet: 'subsection{$1}', detail: 'Subsection heading' },
  { name: 'subsubsection', snippet: 'subsubsection{$1}', detail: 'Sub-subsection heading' },
  { name: 'paragraph', snippet: 'paragraph{$1}', detail: 'Run-in heading' },
  { name: 'chapter', snippet: 'chapter{$1}', detail: 'Chapter heading' },
  { name: 'part', snippet: 'part{$1}', detail: 'Part heading' },
  { name: 'begin', snippet: 'begin{${1:environment}}\n\t$0\n\\end{${1:environment}}', detail: 'Start an environment' },
  { name: 'end', snippet: 'end{$1}', detail: 'End an environment' },
  { name: 'label', snippet: 'label{${1:key}}', detail: 'Name this place so it can be referred to' },
  { name: 'ref', snippet: 'ref{$1}', detail: 'Refer to a label (number)' },
  { name: 'eqref', snippet: 'eqref{$1}', detail: 'Refer to an equation, with parentheses' },
  { name: 'autoref', snippet: 'autoref{$1}', detail: 'Refer to a label with its type (hyperref)' },
  { name: 'cref', snippet: 'cref{$1}', detail: 'Smart reference (cleveref)' },
  { name: 'pageref', snippet: 'pageref{$1}', detail: 'Page number of a label' },
  { name: 'cite', snippet: 'cite{$1}', detail: 'Cite a reference' },
  { name: 'citep', snippet: 'citep{$1}', detail: 'Parenthetical citation (natbib)' },
  { name: 'citet', snippet: 'citet{$1}', detail: 'Textual citation (natbib)' },
  { name: 'citeauthor', snippet: 'citeauthor{$1}', detail: 'Author of a reference (natbib)' },
  { name: 'nocite', snippet: 'nocite{$1}', detail: 'List a reference without citing it' },
  { name: 'footnote', snippet: 'footnote{$1}', detail: 'Footnote' },
  { name: 'textbf', snippet: 'textbf{$1}', detail: 'Bold' },
  { name: 'textit', snippet: 'textit{$1}', detail: 'Italic' },
  { name: 'emph', snippet: 'emph{$1}', detail: 'Emphasis' },
  { name: 'underline', snippet: 'underline{$1}', detail: 'Underline' },
  { name: 'texttt', snippet: 'texttt{$1}', detail: 'Typewriter' },
  { name: 'textsc', snippet: 'textsc{$1}', detail: 'Small caps' },
  { name: 'textrm', snippet: 'textrm{$1}', detail: 'Roman text' },
  { name: 'textsf', snippet: 'textsf{$1}', detail: 'Sans-serif' },
  { name: 'mathbf', snippet: 'mathbf{$1}', detail: 'Bold math' },
  { name: 'mathrm', snippet: 'mathrm{$1}', detail: 'Upright math' },
  { name: 'mathcal', snippet: 'mathcal{$1}', detail: 'Calligraphic math' },
  { name: 'mathbb', snippet: 'mathbb{$1}', detail: 'Blackboard bold (amssymb)' },
  { name: 'text', snippet: 'text{$1}', detail: 'Text inside math (amsmath)' },
  { name: 'frac', snippet: 'frac{$1}{$2}', detail: 'Fraction' },
  { name: 'sqrt', snippet: 'sqrt{$1}', detail: 'Square root' },
  { name: 'sum', snippet: 'sum_{${1:i=1}}^{${2:n}}', detail: 'Sum' },
  { name: 'prod', snippet: 'prod_{${1:i=1}}^{${2:n}}', detail: 'Product' },
  { name: 'int', snippet: 'int_{${1:a}}^{${2:b}}', detail: 'Integral' },
  { name: 'lim', snippet: 'lim_{${1:x \\to \\infty}}', detail: 'Limit' },
  { name: 'iint', snippet: 'iint_{${1:D}}', detail: '∬  Double integral' },
  { name: 'oint', snippet: 'oint_{${1:C}}', detail: '∮  Contour integral' },
  { name: 'binom', snippet: 'binom{${1:n}}{${2:k}}', detail: 'Binomial coefficient, n choose k (amsmath)' },
  { name: 'dfrac', snippet: 'dfrac{$1}{$2}', detail: 'Full-size fraction (amsmath)' },
  { name: 'tfrac', snippet: 'tfrac{$1}{$2}', detail: 'Small fraction (amsmath)' },
  { name: 'hat', snippet: 'hat{$1}', detail: 'x̂  Hat accent, estimate' },
  { name: 'bar', snippet: 'bar{$1}', detail: 'x̄  Bar accent, mean' },
  { name: 'vec', snippet: 'vec{$1}', detail: 'Vector arrow accent' },
  { name: 'dot', snippet: 'dot{$1}', detail: 'ẋ  Dot accent, time derivative' },
  { name: 'ddot', snippet: 'ddot{$1}', detail: 'ẍ  Two dots, second derivative' },
  { name: 'tilde', snippet: 'tilde{$1}', detail: 'x̃  Tilde accent' },
  { name: 'widehat', snippet: 'widehat{$1}', detail: 'Wide hat accent' },
  { name: 'overline', snippet: 'overline{$1}', detail: 'Line over, conjugate' },
  { name: 'underbrace', snippet: 'underbrace{$1}_{$2}', detail: 'Brace under, with a note' },
  { name: 'overset', snippet: 'overset{$1}{$2}', detail: 'Put a symbol over another (amsmath)' },
  { name: 'mathit', snippet: 'mathit{$1}', detail: 'Italic math' },
  { name: 'mathsf', snippet: 'mathsf{$1}', detail: 'Sans-serif math' },
  { name: 'mathfrak', snippet: 'mathfrak{$1}', detail: 'Fraktur, gothic math (amssymb)' },
  { name: 'boldsymbol', snippet: 'boldsymbol{$1}', detail: 'Bold symbol, bold Greek (amsmath)' },
  { name: 'operatorname', snippet: 'operatorname{$1}', detail: 'Upright function name (amsmath)' },
  ...['sin', 'cos', 'tan', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'det', 'dim', 'ker', 'arg', 'deg', 'gcd']
    .map((name) => ({ name, detail: 'Function name, upright' })),
  ...[['max', 'Maximum'], ['min', 'Minimum'], ['sup', 'Supremum'], ['inf', 'Infimum']].map(([name, what]) => ({ name, snippet: `${name}_{$1}`, detail: `${what}, with a subscript` })),
  { name: 'quad', detail: 'Space in math (1 em)' }, { name: 'qquad', detail: 'Space in math (2 em)' },
  { name: 'left', detail: 'Auto-sized opening delimiter' }, { name: 'right', detail: 'Auto-sized closing delimiter' },
  { name: 'item', detail: 'List item' },
  { name: 'includegraphics', snippet: 'includegraphics[width=${1:0.8\\linewidth}]{$2}', detail: 'Insert an image (graphicx)' },
  { name: 'caption', snippet: 'caption{$1}', detail: 'Caption for a figure or table' },
  { name: 'centering', detail: 'Center the contents' },
  { name: 'hline', detail: 'Horizontal table rule' },
  { name: 'toprule', detail: 'Top table rule (booktabs)' }, { name: 'midrule', detail: 'Middle table rule (booktabs)' }, { name: 'bottomrule', detail: 'Bottom table rule (booktabs)' },
  { name: 'multicolumn', snippet: 'multicolumn{${1:2}}{${2:c}}{$3}', detail: 'Cell spanning columns' },
  { name: 'usepackage', snippet: 'usepackage{$1}', detail: 'Load a package' },
  { name: 'documentclass', snippet: 'documentclass{${1:article}}', detail: 'Document class' },
  { name: 'title', snippet: 'title{$1}', detail: 'Title' },
  { name: 'author', snippet: 'author{$1}', detail: 'Author' },
  { name: 'date', snippet: 'date{$1}', detail: 'Date' },
  { name: 'maketitle', detail: 'Print the title' },
  { name: 'tableofcontents', detail: 'Table of contents' },
  { name: 'bibliography', snippet: 'bibliography{${1:references}}', detail: 'The bibliography file(s)' },
  { name: 'bibliographystyle', snippet: 'bibliographystyle{${1:plain}}', detail: 'Bibliography style' },
  { name: 'input', snippet: 'input{$1}', detail: 'Include another file' },
  { name: 'include', snippet: 'include{$1}', detail: 'Include a chapter file (new page)' },
  { name: 'newcommand', snippet: 'newcommand{\\\\${1:name}}[${2:1}]{$3}', detail: 'Define a command' },
  { name: 'url', snippet: 'url{$1}', detail: 'A web address' },
  { name: 'href', snippet: 'href{${1:url}}{${2:text}}', detail: 'A link (hyperref)' },
  { name: 'newline', detail: 'Line break' }, { name: 'newpage', detail: 'Page break' }, { name: 'clearpage', detail: 'Flush floats and break the page' },
  { name: 'noindent', detail: 'No paragraph indent' }, { name: 'vspace', snippet: 'vspace{$1}', detail: 'Vertical space' }, { name: 'hspace', snippet: 'hspace{$1}', detail: 'Horizontal space' },
  { name: 'abstract', detail: 'abstract (use \\begin{abstract})' },
  ...symbols()
]

// Math symbols, one per line: name, what it looks like, and words to find it by. Autocomplete matches the words too,
// so typing \infinity finds \infty, \union finds \cup and \arrow every arrow.
function symbols(): CommandInfo[] {
  return String.raw`
alpha α Greek alpha
beta β Greek beta
gamma γ Greek gamma
delta δ Greek delta
epsilon ϵ Greek epsilon
varepsilon ε Greek epsilon, curly
zeta ζ Greek zeta
eta η Greek eta
theta θ Greek theta
vartheta ϑ Greek theta, curly
iota ι Greek iota
kappa κ Greek kappa
lambda λ Greek lambda
mu μ Greek mu
nu ν Greek nu
xi ξ Greek xi
pi π Greek pi
varpi ϖ Greek pi, variant
rho ρ Greek rho
varrho ϱ Greek rho, curly
sigma σ Greek sigma
varsigma ς Greek sigma, final
tau τ Greek tau
upsilon υ Greek upsilon
phi ϕ Greek phi
varphi φ Greek phi, curly
chi χ Greek chi
psi ψ Greek psi
omega ω Greek omega
Gamma Γ Greek capital Gamma
Delta Δ Greek capital Delta, difference
Theta Θ Greek capital Theta
Lambda Λ Greek capital Lambda
Xi Ξ Greek capital Xi
Pi Π Greek capital Pi
Sigma Σ Greek capital Sigma
Upsilon Υ Greek capital Upsilon
Phi Φ Greek capital Phi
Psi Ψ Greek capital Psi
Omega Ω Greek capital Omega
pm ± plus or minus
mp ∓ minus or plus
times × times, multiply, cross product
div ÷ divide
cdot · dot, multiply
ast ∗ asterisk, convolution
star ⋆ star
circ ∘ circle, compose
bullet • bullet
oplus ⊕ circled plus, direct sum, xor
otimes ⊗ circled times, tensor product
cup ∪ union
cap ∩ intersection
setminus ∖ set minus, difference
wedge ∧ wedge, logical and
vee ∨ vee, logical or
neg ¬ not, negation
leq ≤ less than or equal
geq ≥ greater than or equal
neq ≠ not equal
approx ≈ approximately equal
equiv ≡ equivalent, identical, congruent modulo
sim ∼ similar, distributed as
simeq ≃ similar or equal
cong ≅ congruent, isomorphic
propto ∝ proportional to
ll ≪ much less than
gg ≫ much greater than
prec ≺ precedes
succ ≻ succeeds
perp ⊥ perpendicular, orthogonal
parallel ∥ parallel
mid ∣ divides, such that
in ∈ element of, in
notin ∉ not an element of
ni ∋ contains as element
subset ⊂ subset
subseteq ⊆ subset or equal
supset ⊃ superset
supseteq ⊇ superset or equal
leqslant ⩽ less than or equal, slanted (amssymb)
geqslant ⩾ greater than or equal, slanted (amssymb)
to → to, tends to, arrow
rightarrow → right arrow
leftarrow ← left arrow
leftrightarrow ↔ left right arrow
Rightarrow ⇒ double right arrow, implies
Leftarrow ⇐ double left arrow, implied by
Leftrightarrow ⇔ double arrow, if and only if
implies ⟹ implies, long double arrow (amsmath)
iff ⟺ if and only if, long double arrow (amsmath)
mapsto ↦ maps to, arrow
longrightarrow ⟶ long right arrow
longmapsto ⟼ long maps to, arrow
uparrow ↑ up arrow
downarrow ↓ down arrow
hookrightarrow ↪ hook arrow, injection
coprod ∐ coproduct
iiint ∭ triple integral
bigcup ⋃ big union
bigcap ⋂ big intersection
bigoplus ⨁ big direct sum
bigotimes ⨂ big tensor product
infty ∞ infinity
partial ∂ partial derivative
nabla ∇ nabla, gradient, del
forall ∀ for all
exists ∃ there exists
nexists ∄ there does not exist (amssymb)
emptyset ∅ empty set
varnothing ∅ empty set, round (amssymb)
angle ∠ angle
triangle △ triangle
ell ℓ script l, length
hbar ℏ h bar, Planck
Re ℜ real part
Im ℑ imaginary part
aleph ℵ aleph, cardinal
prime ′ prime
ldots … dots, ellipsis, low
cdots ⋯ dots, ellipsis, centred
vdots ⋮ dots, vertical
ddots ⋱ dots, diagonal
dots … dots, ellipsis
langle ⟨ angle bracket, left
rangle ⟩ angle bracket, right
lfloor ⌊ floor, left
rfloor ⌋ floor, right
lceil ⌈ ceiling, left
rceil ⌉ ceiling, right
`.trim().split('\n').map((line) => {
    const [name, glyph, ...words] = line.split(' ')
    return { name, detail: `${glyph}  ${words.join(' ')}` }
  })
}

export const ENVIRONMENTS = [
  'document', 'abstract', 'itemize', 'enumerate', 'description', 'equation', 'equation*', 'align', 'align*', 'gather', 'gather*',
  'multline', 'split', 'cases', 'figure', 'figure*', 'table', 'table*', 'tabular', 'center', 'flushleft', 'flushright', 'quote',
  'quotation', 'verbatim', 'minipage', 'theorem', 'lemma', 'proof', 'definition', 'corollary', 'proposition', 'remark', 'example',
  'array', 'matrix', 'pmatrix', 'bmatrix', 'tikzpicture', 'subfigure', 'thebibliography', 'appendix', 'lstlisting', 'algorithm', 'algorithmic'
]

export const PACKAGES = [
  'amsmath', 'amssymb', 'amsthm', 'mathtools', 'graphicx', 'booktabs', 'hyperref', 'natbib', 'cite', 'geometry', 'inputenc', 'fontenc',
  'babel', 'xcolor', 'color', 'tikz', 'pgfplots', 'caption', 'subcaption', 'float', 'array', 'multirow', 'longtable', 'enumitem',
  'siunitx', 'url', 'listings', 'algorithm', 'algorithmic', 'algorithmicx', 'cleveref', 'microtype', 'setspace', 'fancyhdr', 'lipsum',
  'times', 'newtxtext', 'lmodern', 'csquotes', 'biblatex', 'todonotes', 'bm', 'xspace', 'verbatim', 'soul', 'ulem', 'pdfpages'
]

export const DOCUMENT_CLASSES = ['article', 'report', 'book', 'letter', 'beamer', 'IEEEtran', 'acmart', 'amsart', 'memoir', 'scrartcl', 'scrreprt', 'scrbook', 'standalone']
export const BIB_STYLES = ['plain', 'plainnat', 'unsrt', 'unsrtnat', 'alpha', 'abbrv', 'abbrvnat', 'ieeetr', 'IEEEtran', 'siam', 'apalike', 'acm', 'ACM-Reference-Format']
