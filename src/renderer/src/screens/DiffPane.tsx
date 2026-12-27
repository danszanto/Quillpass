import React, { useEffect, useMemo, useState } from 'react'
import { DiffEditor } from '@monaco-editor/react'
import { useTheme } from '../theme'
import { EDITOR_FONT } from '../fonts'
import { ago } from '../historyData'
import { nameOf, useNames } from '../names'
import PdfDiff from './PdfDiff'
import { authorColor, blameColor } from './authorColors'
import { plainText } from '../../../shared/markdown'
import type { BlameResult, ChangedFile, CommitInfo } from '../../../shared/history'
import type { Version } from '../../../shared/versions'

// The Diff pane: what changed between any two points of the paper, file by file, side by side or inline. A point is a
// commit or "Unsaved changes" (what the folder has now). It opens on the unsaved changes against the last save, or on a
// span handed over by another pane (a commit from History, what a pull brought in, the changes since a named version).

export const WORKING = 'working'
export interface DiffSpec { from: string | null; to: string; label?: string; file?: string }

interface Props {
  fullName: string
  spec: DiffSpec | null
  onSpec: (s: DiffSpec) => void
  commits: CommitInfo[] | null
  versions: Version[]
}

const T = { cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ok: 'var(--success)', error: 'var(--error)' }

export default function DiffPane({ fullName, spec, onSpec, commits, versions: namedVersions }: Props): React.JSX.Element {
  useNames()
  const monacoTheme = useTheme().monaco
  const [files, setFiles] = useState<ChangedFile[] | null>(null)
  const [file, setFile] = useState<string | null>(null)
  const [texts, setTexts] = useState<{ original: string; modified: string; binary: boolean } | null>(null)
  const [split, setSplit] = useState(true)
  const [view, setView] = useState<'text' | 'pdf'>('text') // the lines of source, or the typeset pages
  const [blame, setBlame] = useState<BlameResult | null>(null)   // who wrote each line of the newer side
  const [rangeCommits, setRangeCommits] = useState<CommitInfo[] | null>(null)
  const [modEditor, setModEditor] = useState<{ deltaDecorations: (o: string[], n: object[]) => string[]; getModel: () => { getLineCount: () => number } | null } | null>(null)
  const decoRef = React.useRef<string[]>([])
  type LineChange = { modifiedStartLineNumber: number; modifiedEndLineNumber: number }
  const [diffEd, setDiffEd] = useState<{ getLineChanges: () => LineChange[] | null; onDidUpdateDiff: (cb: () => void) => { dispose: () => void } } | null>(null)
  const [diffTick, setDiffTick] = useState(0) // bumped when the diff editor finishes (re)computing its changes
  const unsaved = spec?.to === WORKING

  // the commits in the span: they decide which added lines get an author colour
  useEffect(() => {
    setRangeCommits(null)
    if (!spec || unsaved) return
    window.api.history.between(fullName, spec.from ?? '', spec.to).then(setRangeCommits).catch(() => setRangeCommits([]))
  }, [fullName, spec?.from, spec?.to]) // eslint-disable-line react-hooks/exhaustive-deps
  const inSpan = useMemo(() => (rangeCommits ? new Set(rangeCommits.map((c) => c.oid)) : null), [rangeCommits])

  // the changed files
  useEffect(() => {
    setFiles(null); setFile(null); setTexts(null)
    if (!spec) return
    let cancelled = false
    const load = unsaved ? window.api.history.workingFiles(fullName, spec.from) : window.api.history.files(fullName, spec.from, spec.to)
    load.then((f) => { if (!cancelled) { setFiles(f); setFile(f.find((x) => x.path === spec.file)?.path ?? f.find((x) => /\.tex$/i.test(x.path))?.path ?? f[0]?.path ?? null) } }).catch(() => { if (!cancelled) setFiles([]) })
    return () => { cancelled = true }
  }, [fullName, spec?.from, spec?.to, spec?.file]) // eslint-disable-line react-hooks/exhaustive-deps

  // the text on both sides of the chosen file
  useEffect(() => {
    setTexts(null)
    if (!spec || !file) return
    let cancelled = false
    const from = files?.find((x) => x.path === file)?.from
    const load = unsaved ? window.api.history.workingFile(fullName, file, from, spec.from) : window.api.history.file(fullName, spec.from, spec.to, file, from)
    load.then((v) => { if (!cancelled) setTexts(v) }).catch(() => {})
    return () => { cancelled = true }
  }, [fullName, spec?.from, spec?.to, file]) // eslint-disable-line react-hooks/exhaustive-deps

  // who wrote each line of the newer side (for the colour bars)
  useEffect(() => {
    setBlame(null)
    if (!spec || !file || unsaved) return
    let cancelled = false
    window.api.history.blameAt(fullName, file, spec.to).then((b) => { if (!cancelled) setBlame(b) }).catch(() => {})
    return () => { cancelled = true }
  }, [fullName, spec?.to, file]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!texts) { setModEditor(null); setDiffEd(null); decoRef.current = [] } }, [texts]) // the diff editor was unmounted

  // A coloured bar beside each added line: the colour of whoever wrote it. Only lines the diff itself shows as added get
  // one, so the bars always match the green blocks. Unsaved lines get the dashed "not saved yet" bar.
  useEffect(() => {
    if (!modEditor) return
    const model = modEditor.getModel()
    const decorations: object[] = []
    const changes = diffEd?.getLineChanges() ?? []
    for (const ch of changes) {
      if (ch.modifiedEndLineNumber < ch.modifiedStartLineNumber) continue // a pure deletion
      if (unsaved) {
        for (let ln = ch.modifiedStartLineNumber; ln <= ch.modifiedEndLineNumber; ln++) decorations.push({ range: { startLineNumber: ln, startColumn: 1, endLineNumber: ln, endColumn: 1 }, options: { isWholeLine: true, linesDecorationsClassName: 'gp-blame-new', hoverMessage: { value: '**You** · not saved yet' } } })
      } else if (blame && inSpan && model && blame.lines.length === model.getLineCount()) {
        const who = (i: number): CommitInfo | undefined => { const id = blame.lines[i]; return id && inSpan.has(id) ? blame.commits[id] : undefined }
        // inside a block, a line blame doesn't attribute to this span takes the author of the block's other lines
        let fallback: CommitInfo | undefined = rangeCommits?.length === 1 ? rangeCommits[0] : undefined
        for (let ln = ch.modifiedStartLineNumber; ln <= ch.modifiedEndLineNumber; ln++) { const w = who(ln - 1); if (w) { fallback = w; break } }
        for (let ln = ch.modifiedStartLineNumber; ln <= ch.modifiedEndLineNumber; ln++) {
          const c = who(ln - 1) ?? fallback
          if (!c) continue
          decorations.push({ range: { startLineNumber: ln, startColumn: 1, endLineNumber: ln, endColumn: 1 }, options: { isWholeLine: true, linesDecorationsClassName: `gp-blame-${blameColor(c.login)}`, hoverMessage: { value: `**${plainText(nameOf(c.login))}** · ${plainText(c.message)}` } } })
        }
      }
    }
    decoRef.current = modEditor.deltaDecorations(decoRef.current, decorations)
  }, [modEditor, diffEd, diffTick, blame, inSpan, texts, unsaved]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── the "compare" picker: any two points, older on the left ──
  const list = commits ?? []
  const rank = (oid: string | null): number => (oid === WORKING ? -1 : oid === null || oid === '' ? Infinity : list.findIndex((c) => c.oid === oid)) // newest = smallest
  const name = (c: CommitInfo): string => {
    const v = namedVersions.find((x) => x.oid === c.oid)
    return `${v ? '★ ' + v.label + ' — ' : ''}${c.message.length > 44 ? c.message.slice(0, 44) + '…' : c.message || '(no message)'} · ${nameOf(c.login)}, ${ago(c.date)}`
  }
  function pickEnd(side: 'from' | 'to', value: string): void {
    if (!spec) return
    let from: string | null = side === 'from' ? (value || null) : spec.from
    let to = side === 'to' ? value : spec.to
    if (rank(from) < rank(to)) { const t = to; to = from ?? ''; from = t || null } // keep the older one on the left
    onSpec({ from, to })
  }
  const selectStyle: React.CSSProperties = { height: 26, maxWidth: 280, borderRadius: 6, border: `1px solid ${T.cr}`, background: 'var(--ce)', color: T.ct, fontSize: 12, fontFamily: 'inherit', padding: '0 6px' }
  const btn: React.CSSProperties = { height: 24, padding: '0 10px', borderRadius: 6, fontSize: 12, cursor: 'pointer', border: 'none', background: 'transparent', color: T.cm, fontFamily: 'inherit' }
  const authors = rangeCommits ? [...new Set(rangeCommits.map((c) => c.login))] : []
  const same = !!spec && spec.from === spec.to

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: T.cb, color: T.ct, minWidth: 0 }}>
      <div style={{ minHeight: 40, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px', borderBottom: `1px solid ${T.cr}`, fontSize: 12.5, flexWrap: 'wrap' }}>
        <span style={{ color: T.cm }}>Compare</span>
        <select aria-label="Older side" value={spec?.from ?? ''} onChange={(e) => pickEnd('from', e.target.value)} style={selectStyle}>
          <option value="">(the start of the paper)</option>
          {list.map((c) => <option key={c.oid} value={c.oid}>{name(c)}</option>)}
        </select>
        <span style={{ color: T.cm }}>→</span>
        <select aria-label="Newer side" value={spec?.to ?? WORKING} onChange={(e) => pickEnd('to', e.target.value)} style={selectStyle}>
          <option value={WORKING}>Unsaved changes (now)</option>
          {list.map((c) => <option key={c.oid} value={c.oid}>{name(c)}</option>)}
        </select>
        {spec?.label && <span style={{ fontWeight: 600, color: T.ca }}>{spec.label}</span>}
        {authors.map((l) => (
          <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: T.cm }}>
            <span style={{ width: 4, height: 14, borderRadius: 2, background: authorColor(l) }} />{l}
          </span>
        ))}
        <span style={{ flex: 1 }} />
        {view === 'text' && (
          <div style={{ display: 'flex', border: `1px solid ${T.cr}`, borderRadius: 6, overflow: 'hidden' }}>
            {([[true, 'Split'], [false, 'Inline']] as const).map(([val, label]) => (
              <button key={label} onClick={() => setSplit(val)} style={{ ...btn, background: split === val ? 'var(--sel)' : 'transparent', color: split === val ? T.ct : T.cm }}>{label}</button>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', border: `1px solid ${T.cr}`, borderRadius: 6, overflow: 'hidden' }}>
          {([['text', 'Text'], ['pdf', 'PDF']] as const).map(([val, label]) => (
            <button key={val} onClick={() => setView(val)} style={{ ...btn, background: view === val ? 'var(--sel)' : 'transparent', color: view === val ? T.ct : T.cm }}>{label}</button>
          ))}
        </div>
      </div>
      {view === 'pdf' && spec && <div style={{ flex: 1, minHeight: 0 }}><PdfDiff fullName={fullName} from={spec.from} to={spec.to} /></div>}
      {view === 'text' && <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ width: 220, flexShrink: 0, borderRight: `1px solid ${T.cr}`, overflow: 'auto' }}>
          {!spec && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>Loading…</div>}
          {files === null && spec && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>Loading…</div>}
          {files?.length === 0 && <div style={{ padding: 12, fontSize: 12, color: T.cm, lineHeight: 1.5 }}>{same ? 'Pick two different points to compare.' : unsaved ? 'No unsaved changes: the paper is exactly as last saved.' : 'No file changes between these two.'}</div>}
          {(files ?? []).map((f) => (
            <div key={f.path} onClick={() => setFile(f.path)} title={f.from ? `${f.from} → ${f.path}` : f.path}
              style={{ padding: '7px 12px', fontSize: 12, cursor: 'pointer', background: file === f.path ? 'var(--sel)' : 'transparent', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.path}</div>
                {f.from && <div style={{ fontSize: 10.5, color: T.cm, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>renamed from {f.from}</div>}
              </span>
              {f.binary ? <span style={{ color: T.cm, fontSize: 11 }}>binary</span> : (
                <span style={{ fontSize: 11, whiteSpace: 'nowrap' }}><span style={{ color: T.ok }}>+{f.add}</span> <span style={{ color: T.error }}>−{f.del}</span></span>
              )}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {texts?.binary && <div style={{ padding: 20, fontSize: 12.5, color: T.cm }}>Binary file — no text to compare.</div>}
          {texts && !texts.binary && (
            <DiffEditor
              key={`${spec?.from}-${spec?.to}-${file}`}
              keepCurrentOriginalModel
              keepCurrentModifiedModel
              onMount={(ed) => { setModEditor(ed.getModifiedEditor() as never); setDiffEd(ed as never); ed.onDidUpdateDiff(() => setDiffTick((n) => n + 1)) }}
              original={texts.original}
              modified={texts.modified}
              language="plaintext"
              theme={monacoTheme}
              options={{ readOnly: true, renderSideBySide: split, minimap: { enabled: false }, scrollBeyondLastLine: false, wordWrap: 'on', fontFamily: EDITOR_FONT, fontSize: 13, renderOverviewRuler: false, originalEditable: false, useInlineViewWhenSpaceIsLimited: false }}
            />
          )}
        </div>
      </div>}
    </div>
  )
}
