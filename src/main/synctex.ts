import { gunzipSync } from 'zlib'

// SyncTeX: maps between source lines and positions on the compiled PDF. Pure Node (no electron import) so
// synctex.check.mjs can run it against real files.
//
// A .synctex.gz is a tree of boxes and leaf records, per page:
//   {N … }N        a page (sheet)
//   [tag,line:x,y:w,h,d … ]    a vertical box        (…)  a horizontal box (a typeset line, a word, …)
//   x/k/g/$ tag,line:x,y       leaves: glyph runs, kerns, glue, math — these carry the *source* position
// Positions are in scaled points from the page's top-left (y grows downward and is the baseline); h/d are the
// box's height above / depth below the baseline. A box's own line number is where TeX *finished* it (a
// paragraph says the blank line after it), so lookups use the leaves, whose lines are right.

export interface Rect { x: number; y: number; w: number; h: number } // bp (1/72 in) from the page's top-left

interface Leaf { page: number; tag: number; line: number; x: number; box: Rect } // box = its typeset line
export interface SynctexData {
  inputs: Map<number, string>      // tag → the path TeX saw
  byPage: Map<number, Leaf[]>
  leaves: Leaf[]                   // document order
}

const FIELDS = /^(\d+),(-?\d+)(?:,-?\d+)?:(-?\d+),(-?\d+)(?::(-?\d+)(?:,(-?\d+),(-?\d+))?)?$/

export function parseSynctex(raw: Buffer | string): SynctexData {
  const text = typeof raw === 'string' ? raw : (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString('utf8')
  const inputs = new Map<number, string>()
  const leaves: Leaf[] = []
  const byPage = new Map<number, Leaf[]>()
  let scale = 1 / 65781.76          // sp → bp, adjusted by Unit and Magnification below
  let unit = 1
  let mag = 1000
  let xOff = 0
  let yOff = 0
  const rescale = (): number => (scale = (unit * (mag / 1000)) / 65781.76)

  type Frame = { kind: 'h' | 'v'; lineBox: Rect | null }
  const stack: Frame[] = []
  let page = 0
  let inContent = false

  for (const line of text.split('\n')) {
    if (!line) continue
    const c = line[0]
    if (!inContent) {
      if (line.startsWith('Input:')) { const m = line.match(/^Input:(\d+):(.*)$/); if (m) inputs.set(Number(m[1]), m[2].replace(/\r$/, '')) }
      else if (line.startsWith('Magnification:')) { mag = Number(line.slice(14)) || 1000; rescale() }
      else if (line.startsWith('Unit:')) { unit = Number(line.slice(5)) || 1; rescale() }
      else if (line.startsWith('X Offset:')) xOff = Number(line.slice(9)) || 0
      else if (line.startsWith('Y Offset:')) yOff = Number(line.slice(9)) || 0
      else if (line.startsWith('Content:')) inContent = true
      continue
    }
    if (c === 'P' && line.startsWith('Postamble:')) break
    if (c === 'I' && line.startsWith('Input:')) { const m = line.match(/^Input:(\d+):(.*)$/); if (m) inputs.set(Number(m[1]), m[2].replace(/\r$/, '')); continue }
    if (c === '{') { page = Number(line.slice(1)); stack.length = 0; continue }
    if (c === '}') { page = 0; continue }
    if (c === ')' || c === ']') { stack.pop(); continue }
    if (!'([xkg$hv'.includes(c)) continue // "!" byte counts and anything unknown
    const f = line.slice(1).match(FIELDS)
    if (!f || !page) continue
    const tag = Number(f[1])
    const ln = Number(f[2])
    const x = (Number(f[3]) + xOff) * scale
    const y = (Number(f[4]) + yOff) * scale

    if (c === '(' || c === '[') {
      const w = Number(f[5] ?? 0) * scale
      const h = Number(f[6] ?? 0) * scale
      const d = Number(f[7] ?? 0) * scale
      const parent = stack[stack.length - 1]
      // a typeset line is an hbox directly inside a vbox; hboxes inside it (words, math) belong to that line
      const lineBox = c === '(' ? (parent && parent.kind === 'h' ? parent.lineBox : { x, y: y - h, w, h: h + d }) : null
      stack.push({ kind: c === '(' ? 'h' : 'v', lineBox })
    } else if ('xkg$'.includes(c)) {
      const lineBox = stack[stack.length - 1]?.lineBox
      if (lineBox && tag > 0 && ln > 0) {
        const leaf: Leaf = { page, tag, line: ln, x, box: lineBox }
        leaves.push(leaf)
        const list = byPage.get(page)
        if (list) list.push(leaf); else byPage.set(page, [leaf])
      }
    }
    // void boxes (h/v) are layout placeholders with no useful position
  }
  return { inputs, byPage, leaves }
}

// ── mapping TeX's paths back to the paper's files ─────────────────────────────

const norm = (p: string): string => p.replace(/\\/g, '/')

// "C:\…\build\owner__repo\sections\a.tex" (or "./sections/a.tex") → "sections/a.tex"; null for TeX's own
// files (article.cls, the .aux) — those aren't the paper's.
export function relativeInput(path: string, buildDir: string): string | null {
  const p = norm(path)
  const b = norm(buildDir).replace(/\/+$/, '')
  // TeX Live writes "<build folder>/./main.tex" (a "./" left over from how it was invoked); drop those
  const tidy = (rel: string): string => rel.replace(/(^|\/)\.\//g, '$1')
  if (p.toLowerCase().startsWith(`${b.toLowerCase()}/`)) return tidy(p.slice(b.length + 1))
  if (p.startsWith('./')) return tidy(p)
  // TeX records the folder as the OS reports it, which can differ from the one we passed (8.3 short names,
  // a junction, a different drive-letter case). The build folder's own name (owner__repo) is unique enough.
  const own = `/${b.slice(b.lastIndexOf('/') + 1).toLowerCase()}/`
  const at = p.toLowerCase().lastIndexOf(own)
  return at >= 0 ? tidy(p.slice(at + own.length)) : null
}

function tagOf(data: SynctexData, buildDir: string, file: string): number | null {
  const want = norm(file).toLowerCase()
  for (const [tag, path] of data.inputs) if (relativeInput(path, buildDir)?.toLowerCase() === want) return tag
  return null
}

// ── source → PDF ──────────────────────────────────────────────────────────────

// Where a source line landed: the first page it appears on and the typeset line(s) it produced. A line with
// no output of its own (blank, comment, a \begin) falls back to the nearest line that has some.
// onlyExact = true: a line with no output of its own gives null instead (the Diff view must not mark a neighbour for a changed comment).
export function forward(data: SynctexData, buildDir: string, file: string, line: number, onlyExact = false): { page: number; rects: Rect[] } | null {
  const tag = tagOf(data, buildDir, file)
  if (tag === null) return null
  const mine = data.leaves.filter((l) => l.tag === tag)
  if (!mine.length) return null
  const exact = mine.filter((l) => l.line === line)
  let target = exact
  if (!exact.length) {
    if (onlyExact) return null
    let best = Infinity
    for (const l of mine) best = Math.min(best, Math.abs(l.line - line))
    const nearest = mine.find((l) => Math.abs(l.line - line) === best)!.line
    target = mine.filter((l) => l.line === nearest)
  }
  const page = target[0].page
  const seen = new Set<string>()
  const rects: Rect[] = []
  for (const l of target) {
    if (l.page !== page) continue
    const key = `${l.box.x}|${l.box.y}|${l.box.w}|${l.box.h}`
    if (!seen.has(key)) { seen.add(key); rects.push(l.box) }
  }
  return { page, rects }
}

// ── PDF → source ──────────────────────────────────────────────────────────────

const distance = (r: Rect, x: number, y: number): number =>
  Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.y - y, 0, y - (r.y + r.h)))

// The source line under a point (bp from the page's top-left): the leaf closest horizontally within the
// typeset line that contains the point, or within the nearest line if the click was between lines.
export function reverse(data: SynctexData, buildDir: string, page: number, x: number, y: number): { file: string; line: number } | null {
  const leaves = (data.byPage.get(page) ?? []).filter((l) => relativeInput(data.inputs.get(l.tag) ?? '', buildDir) !== null)
  if (!leaves.length) return null
  let best = Infinity
  for (const l of leaves) best = Math.min(best, distance(l.box, x, y))
  if (best > 60) return null // far from any text (the margin, a blank area)
  const inLine = leaves.filter((l) => distance(l.box, x, y) === best)
  let pick = inLine[0]
  for (const l of inLine) if (Math.abs(l.x - x) < Math.abs(pick.x - x)) pick = l
  return { file: relativeInput(data.inputs.get(pick.tag) as string, buildDir) as string, line: pick.line }
}
