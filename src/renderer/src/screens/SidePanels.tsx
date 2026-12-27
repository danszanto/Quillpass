import React, { useEffect, useMemo, useRef, useState } from 'react'
import { buildOutline } from '../../../shared/outline'
import type { OutlineItem } from '../../../shared/outline'
import { paperWordCount } from '../../../shared/wordcount'
import { DEFAULT_OPTIONS } from '../../../shared/search'
import type { SearchOptions } from '../../../shared/search'
import type { RefInfo, ReferencesInfo, SearchResult } from '../../../shared/tools'
import ConfirmDialog from './ConfirmDialog'

// The three panels of the editor's left sidebar besides the file list: Outline (the paper's headings), Search (find
// and replace across every file) and References (the .bib entries, with citation counts and an "add reference" box).

const T = { cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ce: 'var(--ce)', ok: 'var(--success)', error: 'var(--error)' }
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', height: 28, padding: '0 8px', fontSize: 12, borderRadius: 6, border: `1px solid ${T.cr}`, background: T.ce, color: T.ct, outline: 'none', fontFamily: 'inherit' }
const small: React.CSSProperties = { height: 24, padding: '0 8px', borderRadius: 5, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 11.5, cursor: 'pointer', fontFamily: 'inherit' }

// ── Outline ───────────────────────────────────────────────────────────────────

interface OutlineProps {
  fullName: string
  rootFile: string                        // the document being compiled
  activePath: string | null
  activeText: string                      // the open file as it is on screen (it may be ahead of what is saved)
  cursorLine: number                      // the cursor's line in the open file
  treeVersion: unknown                    // changes when files are added or removed
  onJump: (file: string, line: number) => void
}

export function OutlinePanel({ fullName, rootFile, activePath, activeText, cursorLine, treeVersion, onJump }: OutlineProps): React.JSX.Element {
  const [items, setItems] = useState<OutlineItem[] | null>(null)
  const [words, setWords] = useState<number | null>(null)
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      const read = async (p: string): Promise<string | null> => (p === activePath ? activeText : await window.api.editor.readFile(fullName, p).catch(() => null))
      buildOutline(read, rootFile).then((o) => { if (!cancelled) setItems(o) })
      paperWordCount(read, rootFile).then((n) => { if (!cancelled) setWords(n) })
    }, 400)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [fullName, rootFile, activePath, activeText, treeVersion])

  const base = items && items.length ? Math.min(...items.map((i) => i.level)) : 0
  // the heading the cursor is under: the last one in the open file that starts on or before the cursor's line
  const current = items ? items.reduce((at, it, i) => (it.file === activePath && it.line <= cursorLine ? i : at), -1) : -1
  return (
    <div style={{ flex: 1, overflow: 'auto', padding: '4px 0' }}>
      {words !== null && <div title="Text only: no commands, maths, comments, bibliography or preamble" style={{ padding: '4px 12px 6px', fontSize: 11.5, color: T.cm }}>{words.toLocaleString()} word{words === 1 ? '' : 's'} in the paper</div>}
      {items === null && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>Reading…</div>}
      {items?.length === 0 && <div style={{ padding: 12, fontSize: 12, color: T.cm, lineHeight: 1.5 }}>No headings found in {rootFile}. Add a <code>\section{'{…}'}</code> and it appears here.</div>}
      {(items ?? []).map((it, i) => (
        <div
          key={`${it.file}:${it.line}:${i}`} onClick={() => onJump(it.file, it.line)} title={`${it.file}:${it.line}`}
          style={{ padding: `4px 12px 4px ${9 + (it.level - base) * 14}px`, borderLeft: `3px solid ${i === current ? T.ca : 'transparent'}`, background: i === current ? 'var(--sel)' : 'transparent', fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: i === current || it.level - base === 0 ? T.ct : 'var(--ct2)', fontWeight: it.level - base === 0 ? 600 : 400 }}
        >
          {it.title}
          {it.file !== rootFile && <span style={{ color: T.cm, fontSize: 10.5, marginLeft: 6 }}>{it.file.split('/').pop()}</span>}
        </div>
      ))}
    </div>
  )
}

// ── Search ────────────────────────────────────────────────────────────────────

interface SearchProps {
  fullName: string
  onOpen: (file: string, line: number, col: number, length: number) => void
  beforeReplace: () => Promise<void>      // save the open file first
  afterReplace: () => void                // reload what changed on disk
}

export function SearchPanel({ fullName, onOpen, beforeReplace, afterReplace }: SearchProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [showReplace, setShowReplace] = useState(false)
  const [opts, setOpts] = useState<SearchOptions>(DEFAULT_OPTIONS)
  const [result, setResult] = useState<SearchResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const first = useRef(true)

  useEffect(() => {
    setError(null)
    if (!query) { setResult(null); return }
    let cancelled = false
    const timer = setTimeout(() => {
      window.api.tools.search(fullName, query, opts)
        .then((r) => { if (!cancelled) setResult(r) })
        .catch((e: Error) => { if (!cancelled) { setResult(null); setError(e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')) } })
    }, first.current ? 0 : 300)
    first.current = false
    return () => { cancelled = true; clearTimeout(timer) }
  }, [fullName, query, opts, tick])

  async function replaceAll(): Promise<void> {
    setConfirm(false)
    try {
      await beforeReplace()
      const r = await window.api.tools.replace(fullName, query, replacement, opts)
      setMessage(`Replaced ${r.replacements} in ${r.files} file${r.files === 1 ? '' : 's'}.`)
      afterReplace()
      setTick((n) => n + 1)
    } catch (e) {
      setMessage(`Couldn't replace: ${(e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')}`)
    }
  }

  const toggle = (key: keyof SearchOptions, label: string, title: string): React.JSX.Element => (
    <button onClick={() => setOpts({ ...opts, [key]: !opts[key] })} title={title}
      style={{ ...small, width: 28, padding: 0, fontFamily: "'JetBrains Mono', monospace", background: opts[key] ? 'var(--sel)' : 'transparent', borderColor: opts[key] ? T.ca : T.cr, color: opts[key] ? T.ca : T.cm }}>{label}</button>
  )

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {confirm && result && (
        <ConfirmDialog
          title="Replace in every file?"
          message={`Replace ${result.total}${result.truncated ? '+' : ''} match${result.total === 1 ? '' : 'es'} in ${result.files.length} file${result.files.length === 1 ? '' : 's'} — “${query}” → “${replacement}”. You can undo it from the History tab or by discarding changes in git.`}
          confirmLabel="Replace all" onConfirm={replaceAll} onCancel={() => setConfirm(false)}
        />
      )}
      <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setMessage(null) }} placeholder="Search all files…" style={{ ...input, borderColor: error ? T.error : T.cr }} />
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          {toggle('caseSensitive', 'Aa', 'Match case')}
          {toggle('wholeWord', 'ab', 'Whole word')}
          {toggle('regex', '.*', 'Regular expression')}
          <span style={{ flex: 1 }} />
          <button onClick={() => setShowReplace((s) => !s)} style={{ ...small, borderColor: showReplace ? T.ca : T.cr }}>Replace</button>
        </div>
        {showReplace && (
          <div style={{ display: 'flex', gap: 6 }}>
            <input value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="Replace with…" style={input} />
            <button onClick={() => setConfirm(true)} disabled={!result || result.total === 0} style={{ ...small, flexShrink: 0, height: 28, opacity: !result || result.total === 0 ? 0.5 : 1 }}>All</button>
          </div>
        )}
        <div style={{ fontSize: 11, color: error ? T.error : T.cm, minHeight: 14 }}>
          {error ?? message ?? (result ? `${result.total}${result.truncated ? '+' : ''} match${result.total === 1 ? '' : 'es'} in ${result.files.length} file${result.files.length === 1 ? '' : 's'}` : '')}
        </div>
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        {result?.files.map((f) => (
          <div key={f.file}>
            <div style={{ padding: '4px 10px', fontSize: 11, color: T.cm, background: T.cs, position: 'sticky', top: 0 }}>{f.file} <span style={{ opacity: 0.7 }}>({f.matches.length})</span></div>
            {f.matches.slice(0, 100).map((m, i) => {
              const lead = m.text.length - m.text.trimStart().length
              const line = m.text.slice(lead)
              const a = Math.max(0, m.col - 1 - lead)
              return (
                <div key={i} onClick={() => onOpen(f.file, m.line, m.col, m.length)} title={`${f.file}:${m.line}`}
                  style={{ padding: '3px 10px', fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: "'JetBrains Mono', monospace", color: 'var(--ct2)' }}>
                  <span style={{ color: T.cm }}>{m.line}  </span>{line.slice(Math.max(0, a - 20), a)}<mark style={{ background: 'rgba(232,168,58,.35)', color: T.ct }}>{line.slice(a, a + m.length)}</mark>{line.slice(a + m.length)}
                </div>
              )
            })}
            {f.matches.length > 100 && <div style={{ padding: '3px 10px', fontSize: 11, color: T.cm }}>… {f.matches.length - 100} more in this file</div>}
          </div>
        ))}
        {result && result.total === 0 && !error && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>No matches.</div>}
      </div>
    </div>
  )
}

// ── References ────────────────────────────────────────────────────────────────

interface RefsProps {
  fullName: string
  refreshKey: unknown                     // changes when files change on disk
  onJump: (file: string, line: number) => void
  onCite: (key: string, bibFile: string) => void // insert \cite{key} at the cursor
  beforeChange: () => Promise<void>       // save the open file first, so a pending edit to the .bib isn't lost
  afterAdd: () => void                    // the .bib changed on disk: reload and re-index
}

export function RefsPanel({ fullName, refreshKey, onJump, onCite, beforeChange, afterAdd }: RefsProps): React.JSX.Element {
  const [info, setInfo] = useState<ReferencesInfo | null>(null)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [tick, setTick] = useState(0)
  const [menu, setMenu] = useState<{ x: number; y: number; entry: RefInfo } | null>(null) // right-click on an entry
  const [removing, setRemoving] = useState<RefInfo | null>(null)                         // asking "Remove …?"

  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', close) }
  }, [menu])

  useEffect(() => { window.api.tools.references(fullName).then(setInfo).catch(() => setInfo({ entries: [], missing: [] })) }, [fullName, refreshKey, tick])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (info?.entries ?? []).filter((e) => !q || `${e.key} ${e.author ?? ''} ${e.title ?? ''} ${e.year ?? ''}`.toLowerCase().includes(q))
  }, [info, query])

  async function add(): Promise<void> {
    setBusy(true); setMsg(null)
    try {
      await beforeChange()
      const r = await window.api.tools.addReference(fullName, draft)
      setMsg({ text: `Added ${r.keys.join(', ')} to ${r.file}.` })
      setDraft(''); setAdding(false); setTick((n) => n + 1); afterAdd()
    } catch (e) {
      setMsg({ text: (e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''), error: true })
    } finally { setBusy(false) }
  }

  async function remove(e: RefInfo): Promise<void> {
    setRemoving(null); setMsg(null)
    try {
      await beforeChange()
      await window.api.tools.removeReference(fullName, e.file, e.key)
      setMsg({ text: `Removed ${e.key} from ${e.file}.${e.cited ? ` It is still cited ${e.cited === 1 ? 'once' : `${e.cited} times`}, which will show as [?] until those citations are removed too.` : ''}`, error: e.cited > 0 })
      setTick((n) => n + 1); afterAdd()
    } catch (err) {
      setMsg({ text: (err as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''), error: true })
    }
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search references…" style={input} />
          <button onClick={() => { setAdding((a) => !a); setMsg(null) }} style={{ ...small, flexShrink: 0, height: 28, borderColor: adding ? T.ca : T.cr }}>+ Add</button>
        </div>
        {adding && (
          <>
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} autoFocus placeholder={'Paste a DOI (10.1109/5.771073), a doi.org link, or BibTeX (@article{…})'}
              style={{ ...input, height: 'auto', padding: 8, resize: 'vertical', fontFamily: "'JetBrains Mono', monospace", fontSize: 11 }} />
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
              <button onClick={() => setAdding(false)} style={small}>Cancel</button>
              <button onClick={add} disabled={busy || !draft.trim()} style={{ ...small, border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600, opacity: busy || !draft.trim() ? 0.6 : 1 }}>{busy ? 'Adding…' : 'Add reference'}</button>
            </div>
          </>
        )}
        {msg && <div style={{ fontSize: 11.5, color: msg.error ? T.error : T.ok, lineHeight: 1.4 }}>{msg.text}</div>}
        {info && info.missing.length > 0 && (
          <div title="These keys are cited in the text but no .bib file has them" style={{ fontSize: 11.5, color: T.error, lineHeight: 1.45 }}>
            Cited but not in any .bib: {info.missing.join(', ')}
          </div>
        )}
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        {info === null && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>Reading…</div>}
        {info && info.entries.length === 0 && <div style={{ padding: 12, fontSize: 12, color: T.cm, lineHeight: 1.5 }}>No references yet. Use <strong>+ Add</strong> to add one from a DOI or BibTeX.</div>}
        {shown.map((e) => (
          <div key={`${e.file}:${e.key}`} style={{ padding: '7px 10px', borderBottom: `1px solid ${T.cr}`, cursor: 'pointer' }} onClick={() => onJump(e.file, e.line)} title={`${e.file}:${e.line} · right-click to remove`}
            onContextMenu={(ev) => { ev.preventDefault(); setMenu({ x: ev.clientX, y: ev.clientY, entry: e }) }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, fontFamily: "'JetBrains Mono', monospace", flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.key}</span>
              <span style={{ fontSize: 10.5, color: e.cited ? T.ok : T.cm, whiteSpace: 'nowrap' }}>{e.cited ? `cited ×${e.cited}` : 'unused'}</span>
              <button onClick={(ev) => { ev.stopPropagation(); onCite(e.key, e.file) }} title="Insert \cite{…} at the cursor" style={{ ...small, height: 20, padding: '0 6px', fontSize: 10.5 }}>Cite</button>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ct2)', marginTop: 2, lineHeight: 1.35 }}>{[e.author?.split(' and ')[0] + (e.author?.includes(' and ') ? ' et al.' : ''), e.year].filter((x) => x && x !== 'undefined').join(' · ')}</div>
            {e.title && <div style={{ fontSize: 11.5, color: T.cm, marginTop: 1, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{e.title}</div>}
          </div>
        ))}
      </div>
      {menu && (
        <div onMouseDown={(ev) => ev.stopPropagation()}
          style={{ position: 'fixed', left: Math.min(menu.x, window.innerWidth - 200), top: Math.min(menu.y, window.innerHeight - 110), zIndex: 150, minWidth: 180, background: 'var(--sel)', border: '1px solid var(--border2)', borderRadius: 6, boxShadow: '0 6px 20px rgba(0,0,0,.45)', padding: 4 }}>
          {([
            ['Go to entry', () => onJump(menu.entry.file, menu.entry.line)],
            ['Cite at cursor', () => onCite(menu.entry.key, menu.entry.file)],
            ['Remove…', () => setRemoving(menu.entry), true]
          ] as [string, () => void, boolean?][]).map(([label, run, danger]) => (
            <button key={label} onClick={() => { setMenu(null); run() }}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: danger ? T.error : T.ct, font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>{label}</button>
          ))}
        </div>
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.key}?`}
          message={`This deletes the entry from ${removing.file}. ${removing.cited ? `It is still cited ${removing.cited === 1 ? 'once' : `${removing.cited} times`} in the paper; those citations will show as [?] until you remove them too.` : 'It is not cited anywhere in the paper.'} It stays in the paper history, so it can be recovered.`}
          confirmLabel="Remove"
          onConfirm={() => remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  )
}
