// Which words of a .tex file should be spell-checked. LaTeX is mostly not prose: commands, math, comments, citation keys,
// file names and package names must never be flagged. This walks the text once and returns only the human-language
// words, with their positions.

export interface SpellWord { word: string; start: number; end: number }

// Commands whose first {...} argument is code or a name, not text: skip that argument (and any [...] before it).
const SKIP_ARG = new Set([
  'cite', 'citep', 'citet', 'citeauthor', 'citeyear', 'citealp', 'citealt', 'nocite', 'parencite', 'textcite', 'autocite', 'footcite', 'fullcite',
  'ref', 'eqref', 'autoref', 'cref', 'Cref', 'pageref', 'nameref', 'vref', 'label', 'hyperref', 'hypertarget', 'hyperlink',
  'usepackage', 'RequirePackage', 'documentclass', 'LoadClass', 'input', 'include', 'subfile', 'includegraphics', 'includepdf',
  'bibliography', 'bibliographystyle', 'addbibresource', 'url', 'href', 'begin', 'end', 'newcommand', 'renewcommand', 'providecommand',
  'newenvironment', 'renewenvironment', 'def', 'let', 'pagestyle', 'thispagestyle', 'setlength', 'addtolength', 'hspace', 'vspace',
  'color', 'textcolor', 'colorbox', 'definecolor', 'geometry', 'newtheorem', 'setcounter', 'addtocounter', 'newcounter', 'DeclareMathOperator',
  'lstset', 'lstinputlisting', 'bibitem', 'cline', 'setmainfont', 'setsansfont', 'setmonofont', 'graphicspath', 'newlabel', 'index', 'glossary'
])
const SKIP_ENV = new Set([
  'equation', 'equation*', 'align', 'align*', 'alignat', 'alignat*', 'gather', 'gather*', 'multline', 'multline*', 'eqnarray', 'eqnarray*',
  'displaymath', 'math', 'split', 'flalign', 'flalign*', 'verbatim', 'verbatim*', 'lstlisting', 'minted', 'tikzpicture', 'tabularx',
  'comment', 'filecontents', 'filecontents*', 'thebibliography', 'algorithmic', 'pgfpicture', 'axis', 'forest', 'CJK', 'array'
])
// Environments whose arguments after the name are code (a column spec like {lcc}, a width): how many {…} to skip,
// after any [pos]. Commands likewise: \multicolumn{2}{lc}{text} skips two, keeping its text.
const SPEC_ENV: Record<string, number> = { tabular: 1, 'tabular*': 2, tabulary: 2, longtable: 1, 'longtable*': 1, supertabular: 1, xtabular: 1, minipage: 1, wrapfigure: 2, multicols: 1 }
const SPEC_CMD: Record<string, number> = { multicolumn: 2, multirow: 2 }
const ACCENT = /^[`'^"~=.]$/

const isLetter = (ch: string): boolean => /\p{L}/u.test(ch)

// forCount: every word, number and one-letter word counts (for the word count), not only what a dictionary should judge.
export function spellWords(text: string, forCount = false): SpellWord[] {
  const out: SpellWord[] = []
  const n = text.length
  let i = 0
  let accentEnd = -1      // where the last accent command (\" \' …) ended: the word touching it is skipped
  let lastAccentStart = -1

  // The end of the paragraph (the next blank line) from `from`. Anything still being typed — an unclosed {, $ or
  // \begin — may swallow at most its own paragraph, or one half-typed command would switch off the rest of the file.
  const paraEnd = (from: number): number => { const m = /\n[ \t]*\n/.exec(text.slice(from)); return m ? from + m.index : n }
  const lineEnd = (from: number): number => { const k = text.indexOf('\n', from); return k < 0 ? n : k }

  // index just past the {...} group starting at `at` (balanced), or `at` if there isn't one; an unclosed group ends at its line
  const skipGroup = (at: number, open = '{', close = '}'): number => {
    if (text[at] !== open) return at
    const limit = paraEnd(at)
    let depth = 0
    for (let j = at; j < limit; j++) {
      if (text[j] === '\\') { j++; continue }
      if (text[j] === open) depth++
      else if (text[j] === close && --depth === 0) return j + 1
    }
    return lineEnd(at)
  }
  const skipSpaces = (at: number): number => { while (at < n && (text[at] === ' ' || text[at] === '\t')) at++; return at }
  // past `count` {…} groups (fewer if they aren't there) and any [optional] ones before each: \begin{tabular*}{w}[t]{lcc}
  const skipArgs = (at: number, count: number): number => {
    let k = skipSpaces(at)
    for (let c = 0; c < count; c++) {
      while (text[k] === '[') k = skipSpaces(skipGroup(k, '[', ']'))
      if (text[k] !== '{') break
      k = skipSpaces(skipGroup(k))
    }
    return k
  }
  const endOfEnv = (name: string, from: number): number => {
    const close = text.indexOf(`\\end{${name}}`, from)
    return close < 0 ? paraEnd(from) : close + `\\end{${name}}`.length
  }

  while (i < n) {
    const ch = text[i]
    if (ch === '%') { while (i < n && text[i] !== '\n') i++; continue }          // comment
    if (ch === '$') {                                                              // inline or display math
      const display = text[i + 1] === '$'
      const close = text.indexOf(display ? '$$' : '$', i + (display ? 2 : 1))
      i = close < 0 || close > paraEnd(i) ? paraEnd(i) : close + (display ? 2 : 1)
      continue
    }
    if (ch === '\\') {
      const next = text[i + 1] ?? ''
      if (next === '(' || next === '[') { const close = text.indexOf(next === '(' ? '\\)' : '\\]', i + 2); i = close < 0 || close > paraEnd(i) ? paraEnd(i) : close + 2; continue }
      if (ACCENT.test(next)) {
        // \"o, \"{o} or {\"o}: skip the accent, the letter it sits on and a closing brace; the word glued to either side is half a word
        lastAccentStart = i
        let k = i + 2
        if (text[k] === '{') k++
        if (isLetter(text[k] ?? '')) k++
        if (text[k] === '}') k++
        i = k
        accentEnd = k
        continue
      }
      if (!/[a-zA-Z@]/.test(next)) { i += 2; continue }                            // \\ \& \% \{ …
      let j = i + 1
      while (j < n && /[a-zA-Z@]/.test(text[j])) j++
      const name = text.slice(i + 1, j)
      if (text[j] === '*') j++
      i = j
      if (name === 'verb') { const d = text[i]; const close = d ? text.indexOf(d, i + 1) : -1; i = close < 0 || close > lineEnd(i) ? lineEnd(i) : close + 1; continue }
      if (name === 'begin') {
        const env = text.slice(i + 1, skipGroup(i) - 1)
        if (SKIP_ENV.has(env)) { i = endOfEnv(env, i); continue }
        i = skipGroup(skipSpaces(i))                                                // \begin{itemize}: skip the name
        if (SPEC_ENV[env]) i = skipArgs(i, SPEC_ENV[env])                            // \begin{tabular}{lcc}: and the column spec
        continue
      }
      if (SPEC_CMD[name]) { i = skipArgs(i, SPEC_CMD[name]); continue }
      if (SKIP_ARG.has(name)) {
        let k = skipSpaces(i)
        while (text[k] === '[') k = skipGroup(k, '[', ']')                          // optional arguments
        const after = skipGroup(k)
        if (after > k) i = after
        continue
      }
      continue
    }
    if (isLetter(ch) || /\p{N}/u.test(ch)) {
      let j = i
      while (j < n && (isLetter(text[j]) || /\p{N}/u.test(text[j]) || text[j] === '_' || ((text[j] === "'" || text[j] === '’') && isLetter(text[j + 1] ?? '') && j > i))) j++
      const raw = text.slice(i, j)
      const touchesAccent = i === accentEnd || (accentEnd === i + 1 && text[i] === '{') || j === lastAccentStart || (text[j] === '{' && j + 1 === lastAccentStart) // Schr{\"o}dinger
      const hasDigitOrUnderscore = /[\p{N}_]/u.test(raw)
      const letters = raw.replace(/[^\p{L}]/gu, '')
      const isUrlish = /^https?$/i.test(raw) && text.slice(j, j + 3) === '://'
      if (isUrlish) { while (j < n && !/\s/.test(text[j])) j++ }
      else if (forCount ? !touchesAccent : (!hasDigitOrUnderscore && !touchesAccent && letters.length >= 2 && !(letters === letters.toUpperCase() && letters.length <= 8 && /\p{Lu}/u.test(letters)))) {
        out.push({ word: raw.replace(/’/g, "'"), start: i, end: j })
      }
      i = j
      continue
    }
    i++
  }
  // a word right before an accent command ("Schr{\"o}dinger" → "Schr", "dinger") is half a word: drop both halves
  return out.filter((w) => {
    const after = text.slice(w.end, w.end + 3)
    const before = text.slice(Math.max(0, w.start - 3), w.start)
    return !(/^\{?\\['"`^~=.]/.test(after) || /\\['"`^~=.]\w?\}?$/.test(before) || /\\['"`^~=.]\{\w\}$/.test(before))
  })
}

// Abbreviations and terms that appear in papers but are missing from an everyday English dictionary.
export const PAPER_WORDS = [
  'Eq', 'Eqs', 'Fig', 'Figs', 'Tab', 'Tabs', 'Sec', 'Secs', 'Ref', 'Refs', 'Thm', 'Lem', 'Prop', 'Cor', 'Def', 'Alg', 'App', 'Ch', 'pp', 'vol', 'vs', 'resp',
  'et', 'al', 'cf', 'ie', 'eg', 'etc', 'wrt', 'iid', 'aka', 'arXiv', 'LaTeX', 'BibTeX', 'TeX', 'GitHub', 'PDF', 'URL', 'DOI', 'bibliography',
  'dataset', 'datasets', 'hyperparameter', 'hyperparameters', 'runtime', 'multi', 'preprocessing', 'param', 'params'
]
