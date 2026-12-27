// Whole-project tools for the side panels: search and replace across a paper's text files, and adding references
// (from a DOI or pasted BibTeX) to its .bib file.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { join, relative } from 'path'
import { isReservedDir } from '../shared/names.ts'
import { inPaper } from './inpaper.ts'
import { findInText, replaceInText } from '../shared/search.ts'
import type { SearchOptions } from '../shared/search.ts'
import { appendEntries, citationUsage, extractDoi, rawEntries, recordEntry, removeEntry, suggestKey, uniqueKey, withKey } from '../shared/bibtools.ts'
import { parseBib } from '../shared/latex.ts'
import type { FiguresInfo, ReferencesInfo, RefInfo, SearchResult, TableInfo, EquationEntry } from '../shared/tools.ts'
import { IMAGE_EXT, figureFileLabel, figureUsage, inputUses, isFigureFile, isTableFile, tablesIn, equationsIn } from '../shared/figures.ts'
import { todosIn } from '../shared/todos.ts'
import type { TodoItem } from '../shared/todos.ts'

const TEXT_FILE = /\.(tex|bib|sty|cls|bst|txt|md|cfg|def|bbx|cbx|lbx|tikz)$/i
const MAX_BYTES = 1_000_000

// Every text file of the paper (never .git or the comment data), as repo-relative paths with forward slashes.
// `match` / `maxBytes` pick other files the same way (the Figures panel lists images with them).
export function textFiles(root: string, match: RegExp = TEXT_FILE, maxBytes = MAX_BYTES): string[] {
  const out: string[] = []
  const walk = (dir: string, depth: number): void => {
    if (depth > 8 || out.length > 2000) return
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const name = e.name
      // symbolic links are never followed (a co-author could point one anywhere; see inpaper.ts)
      if (e.isSymbolicLink() || name === '.git' || name === 'node_modules' || (dir === root && isReservedDir(name))) continue
      const abs = join(dir, name)
      const st = statSync(abs)
      if (st.isDirectory()) walk(abs, depth + 1)
      else if (match.test(name) && st.size <= maxBytes) out.push(relative(root, abs).replace(/\\/g, '/'))
    }
  }
  walk(root, 0)
  return out.sort((a, b) => a.localeCompare(b))
}

export function searchProject(root: string, query: string, options: SearchOptions): SearchResult {
  const files: SearchResult['files'] = []
  let total = 0
  let truncated = false
  for (const file of textFiles(root)) {
    const matches = findInText(readFileSync(join(root, file), 'utf8'), query, options, 1000)
    if (!matches.length) continue
    files.push({ file, matches })
    total += matches.length
    if (total >= 2000) { truncated = true; break }
  }
  return { files, total, truncated }
}

export function replaceProject(root: string, query: string, replacement: string, options: SearchOptions): { files: number; replacements: number } {
  let files = 0
  let replacements = 0
  for (const file of textFiles(root)) {
    const abs = join(root, file)
    const before = readFileSync(abs, 'utf8')
    const { text, count } = replaceInText(before, query, replacement, options)
    if (!count) continue
    writeFileSync(abs, text, 'utf8')
    files++
    replacements += count
  }
  return { files, replacements }
}

// ── references ────────────────────────────────────────────────────────────────

// BibTeX for a DOI from doi.org, which redirects a request for application/x-bibtex to the agency that has the record
// (Crossref, DataCite …). Always over https, whatever a redirect says (security audit #65).
async function fetchBibtex(doi: string): Promise<string> {
  let res: Response
  try {
    const signal = AbortSignal.timeout(15_000)
    let url = new URL(`https://doi.org/${doi.split('/').map(encodeURIComponent).join('/')}`)
    for (let hops = 0; ; hops++) {
      res = await fetch(url, { headers: { Accept: 'application/x-bibtex; charset=utf-8' }, redirect: 'manual', signal })
      const to = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
      if (!to || hops === 8) break
      url = new URL(to, url)
      url.protocol = 'https:'
    }
  } catch {
    throw new Error("Couldn't reach doi.org — check your internet connection")
  }
  if (res.status === 404) throw new Error(`No record found for DOI ${doi}`)
  if (!res.ok) throw new Error(`doi.org answered ${res.status}`)
  const text = (await res.text()).trim()
  if (!text.startsWith('@')) throw new Error(`doi.org returned no BibTeX for ${doi}`)
  return text
}

// Adds the entries to the paper's .bib file (references.bib, or the first .bib, or a new references.bib). Keys that are
// already in use are made unique; entries fetched by DOI get a readable key (shannon1948mathematical).
export async function addReferences(root: string, input: string): Promise<{ file: string; keys: string[] }> {
  const doi = extractDoi(input)
  let text = input.trim()
  if (!text) throw new Error('Paste a DOI or some BibTeX')
  if (doi) text = recordEntry(await fetchBibtex(doi))
  const entries = rawEntries(text)
  if (!entries.length) throw new Error(doi ? 'That DOI returned something that is not BibTeX' : "That doesn't look like BibTeX — it should start with @article{…, @book{…, etc.")

  const bibs = textFiles(root).filter((f) => /\.bib$/i.test(f))
  const target = bibs.find((f) => f.toLowerCase() === 'references.bib') ?? bibs[0] ?? 'references.bib'
  const abs = inPaper(root, target)
  const existing = existsSync(abs) ? readFileSync(abs, 'utf8') : ''
  const taken = new Set<string>(bibs.flatMap((f) => parseBib(readFileSync(join(root, f), 'utf8')).map((e) => e.key)))
  const keys: string[] = []
  const out = entries.map((e) => {
    const wanted = doi ? suggestKey(e.raw) : e.key
    const key = uniqueKey(wanted, taken)
    taken.add(key)
    keys.push(key)
    return key === e.key ? e.raw : withKey(e.raw, key)
  })
  writeFileSync(abs, appendEntries(existing, out), 'utf8')
  return { file: target, keys }
}

// Deletes the entry `key` from the .bib file `file` (repo-relative, already validated).
export function removeReference(root: string, file: string, key: string): void {
  if (!/\.bib$/i.test(file)) throw new Error('Not a .bib file')
  const abs = inPaper(root, file)
  const next = removeEntry(readFileSync(abs, 'utf8'), key)
  if (next === null) throw new Error(`${key} is not in ${file} any more`)
  writeFileSync(abs, next, 'utf8')
}

// Every image the paper could include, its size, and where the .tex files include it.
export function projectFigures(root: string): FiguresInfo {
  const images = textFiles(root, IMAGE_EXT, Infinity)
  const tex = textFiles(root).filter((f) => /\.tex$/i.test(f)).map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }))
  const { uses, missing } = figureUsage(tex, images)
  const files = tex.filter((t) => isFigureFile(t.text)).map((t) => ({ path: t.file, mtime: statSync(join(root, t.file)).mtimeMs, label: figureFileLabel(t.text), inputs: inputUses(tex, t.file) }))
  return { files, figures: images.map((path) => { const st = statSync(join(root, path)); return { path, size: st.size, mtime: st.mtimeMs, uses: uses[path] } }), missing }
}

// Every table: table files (with where they are \input) first, then the tables written inline in a section.
export function projectTables(root: string): TableInfo[] {
  const tex = textFiles(root).filter((f) => /\.tex$/i.test(f)).map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }))
  const own = tex.filter((t) => isTableFile(t.text))
  const mtime = (f: string): number => statSync(join(root, f)).mtimeMs
  return [
    ...own.map((t) => ({ path: t.file, own: true, mtime: mtime(t.file), inputs: inputUses(tex, t.file), ...tablesIn(t.text)[0] })),
    ...tex.filter((t) => !own.includes(t)).flatMap((t) => tablesIn(t.text).map((x) => ({ path: t.file, own: false, mtime: 0, inputs: [], ...x })))
  ]
}

// What is left to do (To-dos panel): notes.md's unchecked items first, then each .tex file's TODO comments.
export function projectTodos(root: string): (TodoItem & { path: string })[] {
  const files = textFiles(root)
  return [...files.filter((f) => f.toLowerCase() === 'notes.md'), ...files.filter((f) => /\.tex$/i.test(f))]
    .flatMap((path) => todosIn(readFileSync(join(root, path), 'utf8'), path.endsWith('.md') ? 'md' : 'tex').map((t) => ({ path, ...t })))
}

// Every displayed equation of every .tex file, file by file (Equations panel).
export function projectEquations(root: string): EquationEntry[] {
  return textFiles(root).filter((f) => /\.tex$/i.test(f)).flatMap((path) => equationsIn(readFileSync(join(root, path), 'utf8')).map((e) => ({ path, ...e })))
}

// Every entry of every .bib file with where it is, how often the paper cites it, and which cited keys aren't defined.
export function projectReferences(root: string): ReferencesInfo {
  const files = textFiles(root)
  const entries: RefInfo[] = []
  for (const file of files.filter((f) => /\.bib$/i.test(f))) {
    const text = readFileSync(join(root, file), 'utf8')
    const lines = text.split('\n')
    for (const e of parseBib(text)) {
      const at = lines.findIndex((l) => l.trimStart().startsWith('@') && (l.includes(`{${e.key},`) || l.includes(`(${e.key},`) || l.includes(`{ ${e.key},`)))
      entries.push({ ...e, file, line: at < 0 ? 1 : at + 1, cited: 0 })
    }
  }
  const usage = citationUsage(files.filter((f) => /\.tex$/i.test(f)).map((f) => readFileSync(join(root, f), 'utf8')), entries.map((e) => e.key))
  for (const e of entries) e.cited = usage.cited[e.key] ?? 0
  return { entries, missing: usage.missing }
}
