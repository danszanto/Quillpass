// Working with BibTeX text: splitting pasted entries, picking readable unique citation keys, reading a DOI out of
// whatever was pasted, and counting where each key is cited.
import { parseBib } from './latex.ts'

export interface RawEntry { key: string; raw: string }

// Each @type{key, …} entry of a piece of BibTeX text, with its exact text (@comment, @string and @preamble are skipped).
export function rawEntries(text: string): RawEntry[] {
  const head = /^[ \t]*@(\w+)\s*[{(]\s*([^,\s{}]+)\s*,/gm
  const starts: { at: number; key: string }[] = []
  for (let m = head.exec(text); m; m = head.exec(text)) {
    if (/^(comment|string|preamble)$/i.test(m[1])) continue
    starts.push({ at: m.index, key: m[2] })
  }
  return starts.map((s, i) => ({ key: s.key, raw: text.slice(s.at, i + 1 < starts.length ? starts[i + 1].at : text.length).trim() }))
}

// The text without the entry whose key is `key` (from its @ to its matching closing brace, plus the line break after it
// and one blank line), or null when there is no such entry. Braces inside values ({The {GPU} era}) are matched.
export function removeEntry(text: string, key: string): string | null {
  const head = /^[ \t]*@(\w+)\s*([{(])\s*([^,\s{}]+)\s*,/gm
  for (let m = head.exec(text); m; m = head.exec(text)) {
    if (m[3] !== key || /^(comment|string|preamble)$/i.test(m[1])) continue
    const end = entryEnd(text, m.index + m[0].indexOf(m[2]))
    if (end < 0) return null // never closed: leave the file alone
    const rest = text.slice(end).replace(/^[ \t]*\r?\n/, '')
    const before = text.slice(0, m.index)
    // one blank line between the neighbours is enough
    return /\n\s*\n$/.test(before) || !before ? before + rest.replace(/^\s*\r?\n/, '') : before + rest
  }
  return null
}

// Just after the bracket that closes the entry whose { or ( is at `open`; -1 if it never closes.
function entryEnd(text: string, open: number): number {
  const close = text[open] === '{' ? '}' : ')'
  let depth = 0
  for (let i = open; i < text.length; i++) {
    const c = text[i]
    if (c === text[open] || c === '{') depth++
    else if (c === close || c === '}') depth--
    if (depth <= 0) return i + 1
  }
  return -1
}

// The LaTeX commands records use: accents, letters, simple formatting and maths symbols. None can define anything, read a
// file or write one. (Crossref writes < and > as \less and \greater.)
const RECORD_COMMANDS = new Set((
  'u v H c d b r k t i j l L o O aa AA ae AE oe OE ss dh DH dj DJ ng NG th TH ' +
  'textit emph textbf textsc textrm textsf texttt textup textsuperscript textsubscript text it bf sc rm em sl tt mathrm mathbf mathit mathsf mathcal mathbb mathfrak ' +
  'textendash textemdash textquoteleft textquoteright textquotedblleft textquotedblright textquotesingle textasciitilde textasciicircum textbackslash textless textgreater textunderscore textregistered texttrademark textcopyright textdegree textmu ' +
  'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega ' +
  'less greater le ge leq geq neq approx sim simeq equiv propto times pm mp div cdot cdots ldots dots circ bullet ast star prime infty partial nabla to rightarrow leftarrow leftrightarrow Rightarrow sum prod int sqrt frac ell hbar deg ' +
  'left right langle rangle vert Vert mid parallel perp hat bar tilde vec dot ddot overline underline quad ensuremath mathregular ' +
  'boldsymbol bm pmb mit mathscr operatorname mbox texorpdfstring widetilde widehat check breve acute grave mathring imath jmath sin cos tan log ln exp min max lim det dim ker deg oplus otimes wedge vee cap cup subset subseteq supset in notin setminus backslash sharp flat natural nmid ltimes rtimes lesssim gtrsim ll gg Re Im').split(' '))

const PASTE = "Copy the BibTeX from the publisher's page, check it, and paste it here."

// The entry types and fields of ordinary references. Anything else a record holds is left out: some styles take settings from
// entries and fields of their own (`@IEEEtranBSTCTL`, security audit #77).
const RECORD_TYPES = /^(article|book|inbook|incollection|inproceedings|conference|proceedings|phdthesis|mastersthesis|techreport|manual|unpublished|booklet|misc|thesis|report|online|dataset|software)$/i
const RECORD_FIELDS = /^(author|editor|title|subtitle|booktitle|journal|year|month|volume|number|issue|pages|publisher|institution|organization|school|address|series|edition|chapter|note|howpublished|doi|url|eprint|archiveprefix|primaryclass|isbn|issn|keywords|copyright|language)$/i

// An entry of our own, with the key "ref", made from the first entry of a record fetched from the internet (security audit
// #65, #74). The record is compiled with the paper, so its fields are read out and checked, and nothing else of it is
// kept: not its key, its quote marks, or what stands around the entry. A value must be one string or one word; joined
// pieces ("\t" # "ypeout") could make a command that isn't there to be seen.
export function recordEntry(text: string): string {
  const head = [...text.matchAll(/^[ \t]*@([A-Za-z]+)\s*([{(])/gm)].find((m) => !/^(comment|string|preamble)$/i.test(m[1]))
  if (!head) throw new Error('That DOI returned something that is not BibTeX')
  const raw = text.slice(head.index + head[0].length)
  const type = RECORD_TYPES.test(head[1]) ? head[1] : 'misc'
  const fields: string[] = []
  let at = 0
  const take = (re: RegExp): string | undefined => {
    const m = raw.slice(at).match(re)
    at += m?.[0].length ?? 0
    return m?.[1]
  }
  take(/^[^,]*,/) // its key, if it has one
  for (;;) {
    take(/^[\s,]+/)
    if (raw[at] === (head[2] === '{' ? '}' : ')')) return `@${type}{ref,\n${fields.join(',\n')}\n}`
    const name = take(/^([A-Za-z][\w-]*)\s*=\s*/)
    const end = name ? stringEnd(raw, at) : -1
    const value = end < 0 ? name && take(/^([A-Za-z0-9]+)/) : raw.slice(at + 1, end - 1)
    if (end > 0) at = end
    take(/^\s+/)
    if (value === undefined || !/[,})]/.test(raw[at] ?? '')) throw new Error(`The record for that DOI isn't laid out the way Quillpass expects. ${PASTE}`)
    if (!RECORD_FIELDS.test(name!)) continue
    fields.push(`  ${name}=${/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/i.test(value) ? value : `{${recordValue(value, /title$/i.test(name!))}}`}`)
  }
}

// Just after the {string} or "string" at `at`; -1 if there is none, or it never closes.
function stringEnd(text: string, at: number): number {
  if (text[at] === '{') return entryEnd(text, at)
  if (text[at] !== '"') return -1
  for (let i = at + 1; i > 0 && i < text.length;) {
    if (text[i] === '"') return i + 1
    if (text[i] === '}') return -1
    i = text[i] === '{' ? entryEnd(text, i) : i + 1
  }
  return -1
}

// A field's text, on one line, if nothing in it could become a command that isn't on the list. Commands that are words
// (`\alpha`) are taken in titles only, where records have them.
function recordValue(text: string, isTitle: boolean): string {
  const value = text.replace(/[\s\x00-\x1f\x7f-\x9f]+/g, ' ')
  const bad = [...value.matchAll(/\\([A-Za-z@]+|.|$)/g)].find((m) => !m[1] || (/[A-Za-z@]/.test(m[1]) && !(isTitle && RECORD_COMMANDS.has(m[1]))))?.[0]
    ?? value.match(/\^\^/)?.[0] // TeX's other way to write a backslash
    ?? value.match(/@\s*[^\s"#%'(),={}]+\s*[{(]/)?.[0] // BibTeX goes on at the next @ after a mistake in the file
  if (bad) throw new Error(`The record for that DOI contains ${bad}, which Quillpass doesn't take from the internet. ${PASTE}`)
  return value.replace(/\\[A-Za-z]+$/, '$&{}') // so that what a style puts after it can't make the command longer
}

export function withKey(entry: string, key: string): string {
  return entry.replace(/^([ \t]*@\w+\s*[{(]\s*)[^,\s{}]+/, (_, head: string) => head + key)
}

// key, key-b, key-c … : the first that isn't taken
export function uniqueKey(key: string, taken: Set<string>): string {
  if (!taken.has(key)) return key
  for (let i = 0; i < 26; i++) { const k = `${key}${String.fromCharCode(97 + i)}`; if (!taken.has(k)) return k }
  for (let i = 2; ; i++) if (!taken.has(`${key}${i}`)) return `${key}${i}`
}

const SKIP_WORDS = new Set(['a', 'an', 'the', 'on', 'of', 'in', 'and', 'for', 'to', 'with', 'from', 'by', 'at'])
const plain = (s: string): string => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, ' ')

// shannon1948, or shannon1948mathematical when there is a title; a readable key made from an entry's own fields.
export function suggestKey(entry: string): string {
  const e = parseBib(entry)[0]
  if (!e) return 'ref'
  const firstAuthor = (e.author ?? '').split(/\s+and\s+/)[0] ?? ''
  const surname = firstAuthor.includes(',') ? firstAuthor.split(',')[0] : firstAuthor.trim().split(/\s+/).pop() ?? ''
  const name = plain(surname).replace(/\s+/g, '').toLowerCase()
  const word = plain(e.title ?? '').toLowerCase().split(/\s+/).find((w) => w.length > 2 && !SKIP_WORDS.has(w)) ?? ''
  const year = /^\d{4}$/.test(e.year ?? '') ? e.year : '' // anything else could end the key (security audit #75)
  return `${name || 'ref'}${year}${word}`.slice(0, 40)
}

// "10.1109/5.771073", "doi:10.1109/5.771073" or "https://doi.org/10.1109/5.771073" → the DOI; null if it isn't one.
export function extractDoi(input: string): string | null {
  const m = input.trim().match(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[^\s"<>]+)$/i)
  return m ? m[1].replace(/[.,;]+$/, '') : null
}

// Appends entries to the end of a .bib file's text, with a blank line between.
export function appendEntries(existing: string, entries: string[]): string {
  const base = existing.replace(/\s+$/, '')
  return `${base ? `${base}\n\n` : ''}${entries.join('\n\n')}\n`
}

const CITE = /\\[a-zA-Z]*cite[a-zA-Z]*\*?(?:\[[^\]]*\]){0,2}\{([^}]*)\}/g

// How often each key is cited across the paper's .tex files, and which cited keys no .bib file defines.
export function citationUsage(texts: string[], definedKeys: string[]): { cited: Record<string, number>; missing: string[] } {
  const cited: Record<string, number> = {}
  for (const raw of texts) {
    const text = raw.replace(/(^|[^\\])%.*$/gm, '$1')
    for (let m = CITE.exec(text); m; m = CITE.exec(text)) {
      for (const k of m[1].split(',')) { const key = k.trim(); if (key && key !== '*') cited[key] = (cited[key] ?? 0) + 1 }
    }
  }
  const defined = new Set(definedKeys)
  return { cited, missing: Object.keys(cited).filter((k) => !defined.has(k)).sort() }
}

// How the paper gets its bibliography: from BibTeX/biblatex files ('bibtex'), typed by hand in a thebibliography list
// ('manual', which never reads a .bib file), or not at all ('none'). Commented-out lines don't count.
export function bibliographyKind(text: string): 'bibtex' | 'manual' | 'none' {
  const code = text.replace(/(^|[^\\])%.*$/gm, '$1')
  if (/\\(?:bibliography|addbibresource)\s*\{|\\printbibliography/.test(code)) return 'bibtex'
  return /\\begin\{thebibliography\}/.test(code) ? 'manual' : 'none'
}

// Makes the paper read the .bib file: replaces a hand-written thebibliography list, or adds the bibliography just before
// \end{document} (or at the end if there is none). The style follows the document class (IEEEtran or plain).
export function useBibtex(text: string, bibFile: string): string {
  const name = bibFile.replace(/\.bib$/i, '')
  const style = /\\documentclass(?:\[[^\]]*\])?\{IEEEtran\}/.test(text) ? 'IEEEtran' : 'plain'
  const block = `\\bibliographystyle{${style}}\n\\bibliography{${name}}\n`
  const manual = /\\begin\{thebibliography\}[\s\S]*?\\end\{thebibliography\}\n?/
  if (manual.test(text)) return text.replace(manual, () => block)
  const end = text.lastIndexOf('\\end{document}')
  if (end < 0) return `${text.replace(/\s*$/, '\n')}\n${block}`
  return `${text.slice(0, end)}${block}\n${text.slice(end)}`
}
