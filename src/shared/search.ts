// Find and replace inside text, line by line. The same code serves the project search (main process) and its checks.

export interface SearchOptions { caseSensitive: boolean; wholeWord: boolean; regex: boolean }
export interface TextMatch { line: number; col: number; length: number; text: string } // line/col are 1-based; text = the line

export const DEFAULT_OPTIONS: SearchOptions = { caseSensitive: false, wholeWord: false, regex: false }

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Throws a readable Error when a regular expression doesn't compile.
export function buildRegex(query: string, o: SearchOptions): RegExp {
  let src = o.regex ? query : escapeRe(query)
  if (o.wholeWord) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`
  try { return new RegExp(src, `g${o.caseSensitive ? '' : 'i'}u`) } catch (e) { throw new Error(`Not a valid pattern: ${(e as Error).message.replace(/^Invalid regular expression: /, '')}`) }
}

export function findInText(text: string, query: string, o: SearchOptions, limit = 1000): TextMatch[] {
  if (!query) return []
  const re = buildRegex(query, o)
  const out: TextMatch[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length && out.length < limit; i++) {
    const line = lines[i].replace(/\r$/, '')
    re.lastIndex = 0
    for (let m = re.exec(line); m && out.length < limit; m = re.exec(line)) {
      if (m[0] === '') { re.lastIndex++; continue }
      out.push({ line: i + 1, col: m.index + 1, length: m[0].length, text: line.length > 240 ? line.slice(0, 240) : line })
    }
  }
  return out
}

// With a regular expression the replacement may use $1, $2 …; otherwise it is inserted exactly as typed.
export function replaceInText(text: string, query: string, replacement: string, o: SearchOptions): { text: string; count: number } {
  if (!query) return { text, count: 0 }
  const re = buildRegex(query, o)
  let count = 0
  const lines = text.split('\n').map((raw) => {
    const cr = raw.endsWith('\r')
    const line = cr ? raw.slice(0, -1) : raw
    const next = line.replace(re, (...args) => {
      const m = args[0] as string
      if (m === '') return m
      count++
      if (!o.regex) return replacement
      const groups = args.slice(1, -2).filter((a) => typeof a === 'string' || a === undefined) as (string | undefined)[]
      return replacement.replace(/\$(\d+|&|\$)/g, (_, g: string) => (g === '$' ? '$' : g === '&' ? m : groups[Number(g) - 1] ?? ''))
    })
    return cr ? `${next}\r` : next
  })
  return { text: lines.join('\n'), count }
}
