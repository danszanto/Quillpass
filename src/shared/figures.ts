// Dropped or pasted images: a LaTeX-safe file name and the figure that includes it.
export const FIGURE_DIR = 'figures'
export const IMAGE_EXT = /\.(png|jpe?g|pdf)$/i // what pdflatex can include as is

// "My Plot (2).PNG" -> "My-Plot-2.png", then "-2", "-3" … until `taken` says the name is free.
export function figureName(original: string, taken: (name: string) => boolean): string {
  const ext = (original.match(IMAGE_EXT)?.[0] ?? '.png').toLowerCase()
  const base = original.replace(IMAGE_EXT, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'figure'
  let name = base + ext
  for (let n = 2; taken(name); n++) name = `${base}-${n}${ext}`
  return name
}

// \includegraphics{…} whose file isn't in the paper: [start, end) of the path inside `text`, plus the path itself.
// LaTeX tries these extensions when none is given. A \graphicspath makes the real location unknowable, so then nothing is flagged.
const TRY_EXT = ['.png', '.jpg', '.jpeg', '.pdf']
export function missingGraphics(text: string, exists: (path: string) => boolean): { path: string; start: number; end: number }[] {
  if (/\\graphicspath/.test(text)) return []
  const code = text.replace(/(^|[^\\])%.*$/gm, (m, pre: string) => pre + ' '.repeat(m.length - pre.length)) // comments, same offsets
  const out: { path: string; start: number; end: number }[] = []
  for (const m of code.matchAll(/\\includegraphics\*?(?:\[[^\]]*\])?\{([^}]*)\}/g)) {
    const path = m[1].trim().replace(/^\.\//, '')
    if (!path || path.includes('\\')) continue // empty or built from a macro: can't tell
    const found = exists(path) || (!IMAGE_EXT.test(path) && TRY_EXT.some((e) => exists(path + e)))
    if (!found) { const start = m.index! + m[0].indexOf('{') + 1; out.push({ path, start, end: start + m[1].length }) }
  }
  return out
}

// Where each image of the paper is included, and \includegraphics that name no image of the paper (Figures panel).
// A path is tried as written and, without an extension, with LaTeX's; with \graphicspath{{dir/}…} anywhere in the paper,
// under each of those folders too. Paths built from macros (\includegraphics{\dir/x}) are skipped: they can't be resolved.
// ponytail: paths are taken as relative to the paper's top folder (where the main .tex file nearly always is).
export interface FigureUse { file: string; line: number; label?: string } // label: of the (sub)figure environment around it, if any
export function figureUsage(texts: { file: string; text: string }[], images: string[]): { uses: Record<string, FigureUse[]>; missing: (FigureUse & { path: string })[] } {
  const have = new Set(images)
  const uses: Record<string, FigureUse[]> = Object.fromEntries(images.map((p) => [p, []]))
  const missing: (FigureUse & { path: string })[] = []
  const strip = (t: string): string => t.replace(/(^|[^\\])%.*$/gm, (m, pre: string) => pre + ' '.repeat(m.length - pre.length))
  const code = texts.map((t) => ({ file: t.file, text: strip(t.text) }))
  const dirs = ['']
  for (const t of code) for (const m of t.text.matchAll(/\\graphicspath\s*\{((?:\s*\{[^}]*\})+)\s*\}/g)) {
    for (const d of m[1].matchAll(/\{([^}]*)\}/g)) dirs.push(d[1].trim().replace(/^\.\//, '').replace(/\/?$/, '/'))
  }
  for (const t of code) {
    // the figure-like environments of this file, so an include can be tied to the \label of the innermost one around it
    const spans: { start: number; end: number }[] = []
    for (const b of t.text.matchAll(/\\begin\s*\{(figure\*?|wrapfigure|SCfigure|subfigure)\}/g)) {
      const close = t.text.indexOf(`\\end{${b[1]}}`, b.index!)
      if (close > 0) spans.push({ start: b.index!, end: close })
    }
    const labelAround = (at: number): string | undefined => {
      const inner = spans.filter((s) => s.start < at && at < s.end).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0]
      if (!inner) return undefined
      // its own \label, not one of a subfigure inside it (nor one in a \subfloat's sub-caption)
      const nested = spans.filter((s) => s !== inner && s.start > inner.start && s.end < inner.end)
      const body = blankSubfloatCaptions(t.text.slice(inner.start, inner.end))
      for (const l of body.matchAll(/\\label\s*\{([^}\s]+)\}/g)) {
        const at = inner.start + l.index!
        if (!nested.some((s) => s.start < at && at < s.end)) return l[1]
      }
      return undefined
    }
    // subfig: \subfloat[sub-caption\label{fig:x-a}]{\includegraphics{…}}: the include's own label is its \subfloat's
    const subfloatLabel = (at: number): string | undefined => {
      const sf = t.text.lastIndexOf('\\subfloat', at)
      if (sf < 0 || /\\includegraphics|\\subfloat/.test(t.text.slice(sf + 9, at))) return undefined
      const head = /^\\subfloat\s*\[((?:[^[\]]|\[[^\]]*\])*)\]\s*\{/.exec(t.text.slice(sf))
      return head ? /\\label\s*\{([^}\s]+)\}/.exec(head[1])?.[1] : undefined
    }
    for (const m of t.text.matchAll(/\\includegraphics\*?(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) {
      const path = m[1].trim().replace(/^\.\//, '')
      if (!path || path.includes('\\')) continue
      const line = t.text.slice(0, m.index).split('\n').length
      const tries = dirs.flatMap((d) => (IMAGE_EXT.test(path) ? [d + path] : [d + path, ...TRY_EXT.map((e) => d + path + e)]))
      const found = tries.find((p) => have.has(p))
      const label = subfloatLabel(m.index!) ?? labelAround(m.index!)
      if (found) uses[found].push(label ? { file: t.file, line, label } : { file: t.file, line })
      else missing.push({ path, file: t.file, line })
    }
  }
  return { uses, missing }
}

export function figureSnippet(name: string): string {
  return figureBlock(`${FIGURE_DIR}/${name}`)
}

// The figure environment that includes the image at `path` (repo-relative), labelled after its file name.
export function figureBlock(path: string): string {
  const label = path.slice(path.lastIndexOf('/') + 1).replace(IMAGE_EXT, '')
  return `\\begin{figure}[ht]\n  \\centering\n  \\includegraphics[width=\\linewidth]{${path}}\n  \\caption{}\n  \\label{fig:${label}}\n\\end{figure}\n`
}

// How the editor shows a file: as text in Monaco, as a picture, as a PDF page, or not at all (binary). Decided by the
// extension; a file of an unknown kind is opened as text unless its content turns out to be binary (looksBinary).
export type FileKind = 'text' | 'image' | 'pdf' | 'binary'
const VIEWABLE = /\.(png|jpe?g|gif|webp|bmp)$/i
const BINARY = /\.(tiff?|ico|eps\.gz|gz|zip|7z|rar|tar|tgz|xz|bz2|ttf|otf|woff2?|pfb|eot|dvi|xdv|docx?|xlsx?|pptx?|odt|ods|odp|mp3|wav|ogg|flac|mp4|mov|avi|mkv|webm|exe|dll|so|dylib|bin|dat|mat|npy|npz|pkl|h5|hdf5|fig|psd|ai|sqlite|db)$/i
export function fileKind(path: string): FileKind {
  if (VIEWABLE.test(path)) return 'image'
  if (/\.pdf$/i.test(path)) return 'pdf'
  if (BINARY.test(path)) return 'binary'
  return 'text'
}
// Text read as UTF-8 that is really binary: it holds NUL characters (no text file does).
export const looksBinary = (text: string): boolean => text.slice(0, 8000).includes('\u0000')

// ── figure files ─────────────────────────────────────────────────────────────
// A *picture* is an image file; a *figure* is a .tex file holding a figure environment (its layout, subfigures,
// captions and \label), \input where it belongs. Quillpass previews such a file on its own and lists it in Figures.

const noComments = (t: string): string => t.replace(/(^|[^\\])%.*$/gm, (m, pre: string) => pre + ' '.repeat(m.length - pre.length))

// A figure file: nothing but a figure environment (or a few), comments and blank lines. A section with prose and an
// inline figure is not one: it compiles with the paper, or its \ref and \cite to the rest of the paper would be undefined.
export function isFigureFile(text: string): boolean {
  return onlyEnvironment(text, 'figure')
}
// A table file, the same way: nothing but a table environment (or a few). Previewed on its own like a figure file.
export function isTableFile(text: string): boolean {
  return onlyEnvironment(text, 'table')
}
function onlyEnvironment(text: string, env: 'figure' | 'table'): boolean {
  const t = noComments(text)
  if (!new RegExp(String.raw`\\begin\s*\{${env}\*?\}`).test(t)) return false
  const outside = t.replace(new RegExp(String.raw`\\begin\s*\{(${env}\*?)\}[\s\S]*?\\end\s*\{\1\}`, 'g'), '')
  return outside.trim() === ''
}

// The label of a figure file's outer figure (its own, not a subfigure's), for Ref.
export function figureFileLabel(text: string): string | undefined {
  const t = noComments(text)
  const outer = /\\begin\s*\{(figure\*?|table\*?)\}/.exec(t)
  if (!outer) return undefined
  const end = t.indexOf(`\\end{${outer[1]}}`, outer.index)
  const body = t.slice(outer.index, end < 0 ? t.length : end)
  // blank out every nested subfigure / minipage body and \subfloat sub-caption, then the first \label left is the figure's own
  let flat = blankSubfloatCaptions(body)
  for (let k = 0; k < 4; k++) flat = flat.replace(/\\begin\s*\{(subfigure|minipage)\}[\s\S]*?\\end\s*\{\1\}/g, (m) => ' '.repeat(m.length))
  return /\\label\s*\{([^}\s]+)\}/.exec(flat)?.[1]
}

// Every table environment in a .tex file: its line, \label and \caption text (Tables panel).
export function tablesIn(text: string): { line: number; label?: string; caption?: string }[] {
  const t = noComments(text)
  const out: { line: number; label?: string; caption?: string }[] = []
  for (const m of t.matchAll(/\\begin\s*\{(table\*?)\}([\s\S]*?)\\end\s*\{\1\}/g)) {
    const body = m[2]
    const label = /\\label\s*\{([^}\s]+)\}/.exec(body)?.[1]
    const caption = captionOf(body)
    out.push({ line: t.slice(0, m.index).split('\n').length, ...(label ? { label } : {}), ...(caption !== undefined ? { caption } : {}) })
  }
  return out
}
// Every displayed equation in a .tex file (Equations panel): each display-math form, with its line, \labels (a line of
// an align can have its own), whether it is numbered, and its source (comments blanked) to compile a thumbnail from.
// subequations is one entry whose `parts` are the equations inside; split, aligned, cases… are inside one of these, so
// they are part of it. An environment that is never closed ends at its paragraph, so a half-typed one doesn't swallow
// the rest of the file.
export interface EquationInfo { line: number; env: string; labels: string[]; numbered: boolean; body: string; parts?: number }
const DISPLAY_ENVS = ['equation', 'multline', 'align', 'alignat', 'flalign', 'gather', 'eqnarray', 'IEEEeqnarray', 'dmath', 'dgroup'].flatMap((e) => [e, e + '*']).concat('displaymath', 'subequations')
export function equationsIn(text: string): EquationInfo[] {
  const t = noComments(text)
  const out: EquationInfo[] = []
  const open = new RegExp(String.raw`\\begin\s*\{(${DISPLAY_ENVS.map((e) => e.replace('*', '\\*')).join('|')})\}|(?<!\\)\\\[|(?<!\\)\$\$`, 'g')
  const paraEnd = (from: number): number => { const m = /\n[ \t]*\n/.exec(t.slice(from)); return m ? from + m.index : t.length }
  let m: RegExpExecArray | null
  while ((m = open.exec(t))) {
    const env = m[1] ?? (m[0] === '$$' ? '$$' : '\\[')
    const closeTag = m[1] ? `\\end{${env}}` : env === '$$' ? '$$' : '\\]'
    const from = m.index + m[0].length
    const k = m[1] ? t.slice(from).search(new RegExp(String.raw`\\end\s*\{${env.replace('*', '\\*')}\}`)) : t.indexOf(closeTag, from) - from
    const close = k < 0 || from + k > paraEnd(from) ? paraEnd(from) : from + k + (m[1] ? (/^\\end\s*\{[^}]*\}/.exec(t.slice(from + k))?.[0].length ?? closeTag.length) : closeTag.length)
    const body = t.slice(m.index, close)
    const labels = [...body.matchAll(/\\label\s*\{([^}\s]+)\}/g)].map((l) => l[1])
    const numbered = !env.endsWith('*') && !['displaymath', '$$', '\\['].includes(env)
    const parts = env === 'subequations' ? equationsIn(body.slice(m[0].length)).length : undefined
    out.push({ line: t.slice(0, m.index).split('\n').length, env, labels, numbered, body, ...(parts !== undefined ? { parts } : {}) })
    open.lastIndex = close
  }
  return out
}

// The argument of the first \caption[short]{…} (braces balanced), spaces collapsed; undefined without one.
function captionOf(body: string): string | undefined {
  const m = /\\caption\s*(?:\[[^\]]*\])?\s*\{/.exec(body)
  if (!m) return undefined
  let depth = 1
  let i = m.index + m[0].length
  for (; i < body.length && depth > 0; i++) { if (body[i] === '\\') i++; else if (body[i] === '{') depth++; else if (body[i] === '}') depth-- }
  return body.slice(m.index + m[0].length, i - 1).replace(/\s+/g, ' ').trim()
}

// The [sub-caption] of every \subfloat blanked out (same length), so its \label isn't taken for the figure's.
// One level of nested [ ] inside is allowed (a \qty[…]{…} in a sub-caption).
const blankSubfloatCaptions = (text: string): string =>
  text.replace(/(\\subfloat\s*)\[((?:[^[\]]|\[[^\]]*\])*)\]/g, (_m, head: string, cap: string) => `${head}[${' '.repeat(cap.length)}]`)

// Where each .tex file brings in the figure file `path` (\input{figures/x} or \input{figures/x.tex}, or \include).
export function inputUses(texts: { file: string; text: string }[], path: string): FigureUse[] {
  const bare = path.replace(/\.tex$/i, '')
  const out: FigureUse[] = []
  for (const t of texts) {
    if (t.file === path) continue
    const code = noComments(t.text)
    for (const m of code.matchAll(/\\(?:input|include)\s*\{([^}]+)\}/g)) {
      if (m[1].trim().replace(/^\.\//, '').replace(/\.tex$/i, '') === bare) out.push({ file: t.file, line: code.slice(0, m.index).split('\n').length })
    }
  }
  return out
}

// The document that previews a figure file on its own: the paper's preamble (so class, column width and packages match),
// then just the figure. A figure* (across both columns) can't sit on a two-column page by itself, so it gets \onecolumn,
// which gives it the same full text width. Null when the main file has no \begin{document}.
export function figurePreviewDoc(mainText: string, figurePath: string, figureText: string): string | null {
  const at = mainText.search(/\\begin\s*\{document\}/)
  if (at < 0) return null
  const wide = /\\begin\s*\{(?:figure|table)\*\}/.test(noComments(figureText))
  return `${mainText.slice(0, at).trimEnd()}\n\\begin{document}\n\\pagestyle{empty}\n${wide ? '\\onecolumn\n' : ''}\\input{${figurePath.replace(/\.tex$/i, '')}}\n\\end{document}\n`
}

// The Equations tab's thumbnails: the paper's preamble (so its macros work), then each equation on a page of its own,
// in order, without equation numbers (the row says whether it is numbered; a thumbnail's own count would be wrong).
// \mbox{} makes every page exist even if its equation fails, so page i stays equation i.
export function equationThumbsDoc(mainText: string, bodies: string[]): string | null {
  const at = mainText.search(/\\begin\s*\{document\}/)
  if (at < 0) return null
  const hideNumbers = String.raw`\makeatletter\def\@eqnnum{}\@ifpackageloaded{amsmath}{\def\tagform@#1{}}{}\makeatother`
  return `${mainText.slice(0, at).trimEnd()}\n\\begin{document}\n\\pagestyle{empty}\n\\onecolumn\n${hideNumbers}\n${bodies.map((b) => `\\noindent\\mbox{}\n${b}\n\\clearpage\n`).join('')}\\end{document}\n`
}

// Which sub-figure package the preamble loads: subfig (IEEEtran's recommendation, \subfloat), subcaption (the subfigure
// environment), or neither. The two clash, so New figure writes for the one that is there and adds subfig to a paper
// with neither.
export type SubfigurePackage = 'subfig' | 'subcaption'
const loads = (mainText: string, pkg: string): boolean => new RegExp(String.raw`\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\b${pkg}\b[^}]*\}`).test(noComments(mainText))
export function subfigurePackage(mainText: string): SubfigurePackage | null {
  return loads(mainText, 'subcaption') ? 'subcaption' : loads(mainText, 'subfig') ? 'subfig' : null
}
export const hasSubfigurePackage = (mainText: string): boolean => subfigurePackage(mainText) !== null
// IEEEtran's documented way to load subfig: caption=false keeps IEEEtran's own captions (no "Unknown document class").
export const SUBFIG_OPTIONS = 'caption=false,font=footnotesize'

// \usepackage[options]{pkg} added after the preamble's last \usepackage (or after \documentclass).
export function addPackage(mainText: string, pkg: string, options?: string): string {
  const line = `\\usepackage${options ? `[${options}]` : ''}{${pkg}}`
  const code = noComments(mainText)
  const preambleEnd = code.search(/\\begin\s*\{document\}/)
  const pre = preambleEnd < 0 ? code : code.slice(0, preambleEnd)
  const uses = [...pre.matchAll(/^[ \t]*\\usepackage.*$/gm)]
  const anchor = uses.length ? uses[uses.length - 1] : /^[ \t]*\\documentclass.*$/m.exec(pre)
  if (!anchor) return `${line}\n${mainText}`
  const lineEnd = anchor.index! + anchor[0].length
  return `${mainText.slice(0, lineEnd)}\n${line}${mainText.slice(lineEnd)}`
}

// A figure of rows × columns, as written by "New figure". Each cell is a picture from the paper or a framed placeholder.
// With sub-captions each cell gets (a), (b) … and its own label: by default as subfig's \subfloat[…\label{…}]{…}
// (IEEEtran's recommendation), or as subcaption's subfigure environment for a paper that already loads subcaption.
// `spans` merges neighbouring cells of a row: spans[r] lists the widths (in columns) of row r's cells, e.g. [[1, 1], [2]]
// for two pictures over one as wide as both. A merged cell is as wide as its columns plus the gaps between them, and
// the pictures and letters run through the cells in reading order. Without it every cell spans one column.
export interface FigureGridOptions { wide: boolean; subcaptions: boolean; label: string; caption: string; pictures: (string | null)[]; style?: SubfigurePackage; spans?: number[][] }
export function figureGrid(rows: number, cols: number, o: FigureGridOptions): string {
  const spans = Array.from({ length: rows }, (_, r) => (o.spans?.[r]?.reduce((a, b) => a + b, 0) === cols ? o.spans[r] : Array<number>(cols).fill(1)))
  const n = spans.reduce((t, row) => t + row.length, 0)
  const letter = (i: number): string => String.fromCharCode(97 + i)
  const unit = (Math.floor(((0.98 - 0.02 * (cols - 1)) / cols) * 100) / 100)
  const widthOf = (span: number): string => (cols === 1 ? '' : (unit * span + 0.02 * (span - 1)).toFixed(2))
  const pic = (i: number, ind: string, span = 1): string => o.pictures[i]
    ? `${ind}\\includegraphics[width=\\linewidth]{${o.pictures[i]}}`
    : `${ind}\\fbox{\\parbox[c][${span === 1 ? '0.55' : (0.55 / span).toFixed(2)}\\linewidth][c]{0.9\\linewidth}{\\centering\\small picture ${n > 1 ? `(${letter(i)})` : ''}}} % placeholder: replace with \\includegraphics[width=\\linewidth]{…}`
  // inside \subfloat the line is the whole column, so a cell's picture (or placeholder) is sized to the cell itself;
  // a merged cell's placeholder keeps the row height of a single cell
  const cellPic = (i: number, ind: string, width: string): string => o.pictures[i]
    ? `${ind}\\includegraphics[width=${width}\\linewidth]{${o.pictures[i]}}`
    : `${ind}\\fbox{\\parbox[c][${(Number(widthOf(1)) * 0.6).toFixed(2)}\\linewidth][c]{${(Number(width) - 0.03).toFixed(2)}\\linewidth}{\\centering\\small picture (${letter(i)})}}`
  const env = o.wide ? 'figure*' : 'figure'
  const out = [`\\begin{${env}}[!t]`, '    \\centering']
  if (n === 1) out.push(pic(0, '    '))
  else {
    let i = 0
    for (let r = 0; r < rows; r++) {
      if (r > 0) out.push('', '    \\vspace{1em}', '')
      spans[r].forEach((span, c) => {
        const width = widthOf(span)
        const last = c === spans[r].length - 1
        if (c > 0) out.push('    \\hfill')
        if (o.subcaptions && o.style !== 'subcaption') {
          // subfig: the sub-caption goes in the [ ], with its \label; %-ends keep stray spaces out of the row
          out.push(`    \\subfloat[\\label{${o.label}-${letter(i)}}]{%`, `${cellPic(i, '        ', width)}}${last ? '' : '%'}`)
        } else if (o.subcaptions) {
          out.push(`    \\begin{subfigure}[b]{${width}\\linewidth}`, '        \\centering', pic(i, '        ', span),
            `        \\caption{}`, `        \\label{${o.label}-${letter(i)}}`, '    \\end{subfigure}')
        } else {
          out.push(`    \\begin{minipage}[b]{${width}\\linewidth}`, '        \\centering', pic(i, '        ', span), '    \\end{minipage}')
        }
        i++
      })
    }
  }
  out.push('', `    \\caption{${o.caption}}`, `    \\label{${o.label}}`, `\\end{${env}}`, '')
  return out.join('\n')
}

// ── tables ──────────────────────────────────────────────────────────────────

// Does the preamble load booktabs (\toprule, \midrule, \bottomrule)?
export const hasBooktabs = (mainText: string): boolean => /\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\bbooktabs\b[^}]*\}/.test(noComments(mainText))

// A table of rows × columns, as written by "New table": the caption above (the usual place for tables), a tabular with
// the first column left-aligned and the rest centred, a header row if asked (counted in `rows`), booktabs rules or \hline.
export interface TableGridOptions { wide: boolean; header: boolean; booktabs: boolean; label: string; caption: string }
export function tableGrid(rows: number, cols: number, o: TableGridOptions): string {
  const env = o.wide ? 'table*' : 'table'
  const [top, mid, bottom] = o.booktabs ? ['\\toprule', '\\midrule', '\\bottomrule'] : ['\\hline', '\\hline', '\\hline']
  const row = (cells: string[]): string => `        ${cells.join(' & ')} \\\\`
  const out = [`\\begin{${env}}[!t]`, '    \\centering', `    \\caption{${o.caption}}`, `    \\label{${o.label}}`, `    \\begin{tabular}{l${'c'.repeat(cols - 1)}}`, `        ${top}`]
  let body = rows
  if (o.header) { out.push(row(Array.from({ length: cols }, (_, c) => `Header ${c + 1}`)), `        ${mid}`); body-- }
  for (let r = 0; r < body; r++) out.push(row(Array.from({ length: cols }, () => '')))
  out.push(`        ${bottom}`, '    \\end{tabular}', `\\end{${env}}`, '')
  return out.join('\n').replace(/ {2,}\\\\$/gm, ' \\\\') // empty cells: "&  &  \\" → "&  & \\"
}
