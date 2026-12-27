import type { TexMessage } from './types'

// Parses a pdfTeX/LaTeX .log (run with -file-line-error) into errors and warnings with locations.
// Shapes handled, all taken from real MiKTeX output:
//   path.tex:12: Undefined control sequence.          located error, followed by "l.12 <source>"
//   ! LaTeX Error: File `x.sty' not found.            classic error; line comes from the next "l.N"
//   LaTeX Warning: ... on input line 12.              warning; the file comes from the "(file" nesting

const FILE_EXT = /\.(tex|sty|cls|bbl|def|cfg|clo|fd|ltx|bib|dtx)$/i
const PROJECT_EXT = /\.(tex|sty|cls|ltx)$/i
const ABSOLUTE = /^([A-Za-z]:|\/|\\\\)/

// Repo-relative path ("./sections/a.tex" → "sections/a.tex"), or null for TeX's own files.
function projectFile(p: string): string | null {
  const path = p.replace(/\\/g, '/')
  if (ABSOLUTE.test(path) || !PROJECT_EXT.test(path)) return null
  return path.replace(/^\.\//, '')
}

// Consequences of an earlier error, or summaries of warnings already listed individually.
const NOISE = /^(==> )?(Emergency stop|Fatal error occurred|There were undefined (references|citations)|Label\(s\) may have changed|Citation\(s\) may have changed)/

export function parseTexLog(log: string): TexMessage[] {
  // TeX hard-wraps log lines at 79 characters; rejoin them (compile passes --max-print-line, but not
  // every distribution honors it).
  const raw = log.split(/\r?\n/)
  const lines: string[] = []
  for (let i = 0; i < raw.length; i++) {
    let l = raw[i]
    while (l.length === 79 && i + 1 < raw.length && raw[i + 1] !== '') l += raw[++i]
    lines.push(l)
  }
  const out: TexMessage[] = []
  const stack: (string | null)[] = [] // open "(file" entries; null = a paren that isn't a project file
  // The file TeX is reading right now. Strictly the innermost one: if that's a generated file (main.bbl)
  // or a package, the line number belongs to it, so report no file rather than the wrong one.
  const currentFile = (): string | null => stack[stack.length - 1] ?? null

  // "l.12 some source" within the next lines of an error → { line, context }
  const sourceLine = (from: number): { line: number; context: string } | null => {
    for (let j = from; j < Math.min(lines.length, from + 14); j++) {
      const m = lines[j].match(/^l\.(\d+) ?(.*)$/)
      if (m) return { line: Number(m[1]), context: m[2].trim() }
    }
    return null
  }

  let skipNext = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (skipNext) { skipNext = false; continue } // the rest of an "l.N" source line

    const located = line.match(/^(.+?):(\d+): (.+)$/)
    if (located && FILE_EXT.test(located[1])) {
      const file = projectFile(located[1])
      // An error inside TeX's own files (e.g. natbib.sty) is the user's fault at the next "l.N".
      const src = sourceLine(i + 1)
      out.push({
        severity: 'error', message: located[3].trim(),
        file: file ?? currentFile(), line: file ? Number(located[2]) : (src?.line ?? null),
        context: src?.context || undefined
      })
      continue
    }

    if (line.startsWith('! ')) {
      const src = sourceLine(i + 1)
      out.push({ severity: 'error', message: line.slice(2).trim(), file: currentFile(), line: src?.line ?? null, context: src?.context || undefined })
      continue
    }

    // "Overfull \hbox (517.7pt too wide) in paragraph at lines 5--6": a line TeX couldn't fit, e.g. a very long
    // word or URL with nowhere to break. Only report ones you could see (a few pt hardly shows). The echoed
    // source that follows is skipped, as are Underfull boxes, which are too noisy to be useful.
    if (/^(Overfull|Underfull) \\[hv]box/.test(line)) {
      const over = line.match(/^Overfull \\hbox \(([\d.]+)pt too wide\).* at lines? (\d+)/)
      if (over && Number(over[1]) >= 3) {
        out.push({
          severity: 'warning', file: currentFile(), line: Number(over[2]),
          message: `Overfull line: ${Math.round(Number(over[1]))} pt too wide — the text runs past the margin (a very long word, link or formula can't be broken)`
        })
      }
      while (i + 1 < lines.length && lines[i + 1] !== '') i++
      continue
    }

    const warn = line.match(/^(LaTeX|Package [\w-]+|Class [\w-]+)( Font)? Warning: (.*)$/)
    if (warn) {
      let text = warn[3]
      for (let j = i + 1; j < lines.length; j++) { // continuation: "(pkg)   more" or indented text
        const cont = lines[j].match(/^(?:\([\w-]+\)|\s{2,})\s*(\S.*)$/)
        if (!cont) break
        text += ' ' + cont[1]
        i = j
      }
      const source = warn[1] === 'LaTeX' ? (warn[2] ? 'Font: ' : '') : `${warn[1].split(' ')[1]}: ` // "natbib: Citation …"
      const at = text.match(/ on input line (\d+)\.?\s*$/)
      out.push({
        severity: 'warning', message: `${source}${text.replace(/ on input line \d+\.?\s*$/, '').replace(/\.$/, '')}`,
        file: currentFile(), line: at ? Number(at[1]) : null
      })
      continue
    }

    if (/^l\.\d+ /.test(line)) { skipNext = true; continue } // don't count parens in echoed source

    // file nesting: TeX prints "(file" when it opens one and ")" when it closes it
    for (const m of line.matchAll(/\(([^\s()]*)|\)/g)) {
      if (m[0] === ')') stack.pop()
      else stack.push(projectFile(m[1]))
    }
  }

  // Drop noise, except an "Emergency stop" is still worth showing if it's the only error there is.
  const isNoise = (m: TexMessage): boolean => NOISE.test(m.message.replace(/^[\w-]+: /, ''))
  const hasRealError = out.some((m) => m.severity === 'error' && !isNoise(m))
  const seen = new Set<string>()
  return out.filter((m) => {
    if (isNoise(m) && (m.severity === 'warning' || hasRealError)) return false
    const key = `${m.severity}|${m.file}|${m.line}|${m.message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// "Citation `smith20' on page 1 undefined" / "Reference `fig:a' on page 2 undefined" (natbib's too) → a project-search
// regular expression for every place that key is still cited or referenced, e.g. \citep[p.~4]{jones, smith20}.
export function usagePattern(message: string): string | null {
  const m = message.match(/\b(Citation|Reference) [`'‘]([^'’]+)['’].* undefined/)
  if (!m) return null
  const key = m[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const cmd = m[1] === 'Citation' ? '[A-Za-z]*cite[A-Za-z]*' : '[A-Za-z]*ref[A-Za-z]*'
  return `\\\\${cmd}\\*?(?:\\[[^\\]]*\\])*\\{(?:[^}]*[,\\s])?${key}\\s*[,}]`
}

// "caption: Unknown document class …" — a package's warning with no line (it comes while the package loads) → a
// project-search regular expression for the \usepackage that loads it. A name inside another counts, because packages
// load each other by name: \usepackage{subcaption} is what loads caption.
export function packagePattern(message: string): string | null {
  const m = message.match(/^([A-Za-z][\w-]*): /)
  if (!m || m[1] === 'Font') return null
  const pkg = m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return `\\\\(?:usepackage|RequirePackage)\\s*(?:\\[[^\\]]*\\])?\\s*\\{[^}]*${pkg}[^}]*\\}`
}

// The log asks for another pass (cross-references, citations, table widths).
export const needsRerun = (log: string): boolean =>
  /Rerun to get|Rerun LaTeX|Label\(s\) may have changed|Citation\(s\) may have changed/.test(log)

// The aux file has a \bibdata line, i.e. the paper uses BibTeX.
export const usesBibtex = (aux: string): boolean => /\\bibdata\{/.test(aux)
