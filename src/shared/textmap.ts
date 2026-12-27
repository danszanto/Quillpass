// Finds text that was selected on the compiled PDF inside the LaTeX source (SyncTeX only gives lines, so this
// narrows a line range down to the words). The comparison deliberately throws almost everything away: only
// letters and digits survive, lower-cased, so differences between PDF text and source — markup, comments,
// whitespace and line breaks, hyphenation, ligatures (ﬁ), typographic quotes and dashes — don't matter.

export interface Folded { s: string; map: number[] } // s: the surviving characters; map[i] = their index in the original text

const keep = (c: string): boolean => /[\p{L}\p{N}]/u.test(c) && !/\p{M}/u.test(c)

// NFKD expands ligatures (ﬁ → fi) and splits accents (é → e + ◌́, the accent is dropped).
function pushFolded(ch: string, index: number, out: Folded): void {
  for (const c of ch.normalize('NFKD')) if (keep(c)) { out.s += c.toLowerCase(); out.map.push(index) }
}

export function fold(text: string): Folded {
  const out: Folded = { s: '', map: [] }
  for (let i = 0; i < text.length; i++) pushFolded(text[i], i, out)
  return out
}

// Commands whose argument isn't typeset (or isn't text): dropped along with their name.
const SKIP_ARG = new Set(['label', 'ref', 'eqref', 'pageref', 'autoref', 'cref', 'Cref', 'cite', 'citep', 'citet', 'citealp',
  'citeauthor', 'citeyear', 'nocite', 'begin', 'end', 'usepackage', 'RequirePackage', 'documentclass', 'input', 'include',
  'includegraphics', 'bibliography', 'bibliographystyle', 'url'])

function skipBraced(text: string, at: number): number {
  let i = at
  while (text[i] === '[') { const close = text.indexOf(']', i); if (close < 0) return i; i = close + 1 } // [options]
  if (text[i] !== '{') return i
  let depth = 0
  for (; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue }
    if (text[i] === '{') depth++
    else if (text[i] === '}' && --depth === 0) return i + 1
  }
  return i
}

// Same idea for LaTeX source: skips comments, command names (so "\textbf{a} b" reads "a b"), and the
// arguments of the commands above.
export function foldSource(text: string): Folded {
  const out: Folded = { s: '', map: [] }
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '%') { while (i < text.length && text[i] !== '\n') i++; continue }
    if (ch === '\\') {
      i++
      const start = i
      while (/[A-Za-z@]/.test(text[i] ?? '')) i++
      if (i === start) { i++; continue }                    // \% \& \\ and friends
      if (SKIP_ARG.has(text.slice(start, i))) i = skipBraced(text, i)
      continue
    }
    pushFolded(ch, i, out)
    i++
  }
  return out
}

// Where `selected` (text copied off the PDF) sits in `source[window.from, window.to)`. With several matches the one
// nearest `prefer` (a source offset — roughly where on the line the click was) wins. null if it isn't there
// verbatim, e.g. the selection spans a citation or an equation.
export function locate(
  source: string, selected: string, window: { from: number; to: number }, prefer?: number
): { start: number; end: number } | null {
  const needle = fold(selected).s
  if (!needle) return null
  const hay = foldSource(source.slice(window.from, window.to))
  let best = -1
  let bestDist = Infinity
  for (let at = hay.s.indexOf(needle); at !== -1; at = hay.s.indexOf(needle, at + 1)) {
    const dist = prefer === undefined ? at : Math.abs(window.from + hay.map[at] - prefer)
    if (dist < bestDist) { best = at; bestDist = dist }
    if (prefer === undefined) break
  }
  if (best < 0) return null
  return { start: window.from + hay.map[best], end: window.from + hay.map[best + needle.length - 1] + 1 }
}
