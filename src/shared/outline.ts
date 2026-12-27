// The structure of a LaTeX paper: its headings in reading order, following \input / \include into other files so a
// thesis shows all its chapters. Used by the Outline panel.

export interface OutlineItem { level: number; title: string; file: string; line: number }

const LEVELS: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4 }

// Blank out % comments but keep every character position (and so every line number) the same.
function maskComments(text: string): string {
  return text.replace(/(^|[^\\])%[^\n]*/g, (m, pre: string) => pre + ' '.repeat(m.length - pre.length))
}

const lineOf = (text: string, index: number): number => {
  let n = 1
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++
  return n
}

// the {...} argument starting at `at` (balanced, at most ~300 characters), without the braces
function braced(text: string, at: number): string | null {
  if (text[at] !== '{') return null
  let depth = 0
  for (let j = at; j < Math.min(text.length, at + 300); j++) {
    if (text[j] === '\\') { j++; continue }
    if (text[j] === '{') depth++
    else if (text[j] === '}' && --depth === 0) return text.slice(at + 1, j)
  }
  return null
}

export function cleanTitle(raw: string): string {
  return raw
    .replace(/\\(?:LaTeX|TeX)\b/g, (m) => m.slice(1))
    .replace(/\\([&%$#_])/g, '$1')
    .replace(/\\[a-zA-Z]+\*?/g, '')
    .replace(/[{}$]/g, '')
    .replace(/~/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export type Piece =
  | { kind: 'heading'; level: number; title: string; line: number }
  | { kind: 'input'; path: string; line: number }

// Headings and file inclusions of one file, in order.
export function scanStructure(text: string): Piece[] {
  const t = maskComments(text)
  const out: { at: number; piece: Piece }[] = []
  const heading = /\\(part|chapter|section|subsection|subsubsection)\*?\s*(?:\[[^\]]*\])?\s*(?=\{)/g
  for (let m = heading.exec(t); m; m = heading.exec(t)) {
    const arg = braced(t, heading.lastIndex)
    if (arg !== null) out.push({ at: m.index, piece: { kind: 'heading', level: LEVELS[m[1]], title: cleanTitle(arg) || '(untitled)', line: lineOf(t, m.index) } })
  }
  const input = /\\(?:input|include|subfile)\s*\{([^}]+)\}/g
  for (let m = input.exec(t); m; m = input.exec(t)) out.push({ at: m.index, piece: { kind: 'input', path: m[1].trim(), line: lineOf(t, m.index) } })
  return out.sort((a, b) => a.at - b.at).map((x) => x.piece)
}

// \input{chapters/intro} → chapters/intro.tex
export const resolveInput = (path: string): string => (/\.[A-Za-z0-9]+$/.test(path) ? path : `${path}.tex`).replace(/^\.\//, '')

// The whole paper's outline, starting at `root` and following inclusions (each file once per path, to the depth of 8).
export async function buildOutline(read: (path: string) => Promise<string | null>, root: string): Promise<OutlineItem[]> {
  const items: OutlineItem[] = []
  const walk = async (file: string, chain: string[]): Promise<void> => {
    if (chain.includes(file) || chain.length > 8) return
    const text = await read(file)
    if (text === null) return
    for (const p of scanStructure(text)) {
      if (p.kind === 'heading') items.push({ level: p.level, title: p.title, file, line: p.line })
      else await walk(resolveInput(p.path), [...chain, file])
    }
  }
  await walk(root, [])
  return items
}
