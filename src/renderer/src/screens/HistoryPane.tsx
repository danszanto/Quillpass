import React, { useEffect, useMemo, useState } from 'react'
import { Avatar } from './CommentsPanel'
import { authorColor } from './authorColors'
import { ago } from '../historyData'
import type { ChangedFile, CommitInfo } from '../../../shared/history'
import type { Version } from '../../../shared/versions'
import { layoutGraph } from '../../../shared/graph'
import type { GraphRow } from '../../../shared/graph'
import type { DiffSpec } from './DiffPane'
import { fullNameOf, nameOf, useNames } from '../names'

// The History pane: every commit, who made it and when, as a List (grouped by day) or a Tree (the commit graph). Select
// one to see who, when and which files it touched, then View diff (opens the Diff pane on it), Restore it as a new
// revision, or work with the named version on it. "Save version…" names the paper as it is now.

const T = { cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ok: 'var(--success)', error: 'var(--error)' }

// The commit graph's gutter for one row of the Tree view: lines for the lanes passing by, curves where branches meet or split,
// and the commit's own dot. Colours follow the lane, so a branch keeps its colour down the page.
const LANE_COLORS = ['#e8a83a', '#4f9de8', '#2ec97a', '#e86a8a', '#a68af0', '#00c2a8']
const ROW_H = 50
function GraphGutter({ row, lanes }: { row: GraphRow; lanes: number }): React.JSX.Element {
  const x = (i: number): number => 12 + i * 14
  const mid = ROW_H / 2
  const col = (i: number): string => LANE_COLORS[i % LANE_COLORS.length]
  return (
    <svg width={12 + lanes * 14} height={ROW_H} style={{ flexShrink: 0, display: 'block' }}>
      {row.through.map((l) => <line key={'t' + l} x1={x(l)} y1={0} x2={x(l)} y2={ROW_H} stroke={col(l)} strokeWidth={2} />)}
      {row.top && <line x1={x(row.lane)} y1={0} x2={x(row.lane)} y2={mid} stroke={col(row.lane)} strokeWidth={2} />}
      {row.joining.map((l) => <path key={'j' + l} d={`M ${x(l)} 0 C ${x(l)} ${mid * 0.9}, ${x(row.lane)} ${mid * 0.5}, ${x(row.lane)} ${mid}`} fill="none" stroke={col(l)} strokeWidth={2} />)}
      {row.parents.map((p, k) => (k === 0
        ? <line key={'p0'} x1={x(row.lane)} y1={mid} x2={x(p)} y2={ROW_H} stroke={col(row.lane)} strokeWidth={2} />
        : <path key={'p' + k} d={`M ${x(row.lane)} ${mid} C ${x(row.lane)} ${mid * 1.5}, ${x(p)} ${mid * 1.1}, ${x(p)} ${ROW_H}`} fill="none" stroke={col(p)} strokeWidth={2} />))}
      <circle cx={x(row.lane)} cy={mid} r={5} fill={col(row.lane)} stroke="var(--cb)" strokeWidth={2} />
    </svg>
  )
}

interface Props {
  fullName: string
  commits: CommitInfo[] | null
  versions: Version[]
  reload: () => void                                        // commits or versions changed: read them again
  selectedOid: string | null                                // the commit to show (the bottom bar and other panes can choose it)
  onSelect: (oid: string) => void
  onViewDiff: (spec: DiffSpec) => void
  beforeRestore: () => Promise<void>                        // write any pending edit to disk first
  onRestored: (changed: boolean, label: string) => void     // the files were replaced: reload them and leave History
  nameTick: number                                          // the bottom bar's "Name version": each increase opens the naming box
}

const dayLabel = (iso: string): string => new Date(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })

export default function HistoryPane({ fullName, commits, versions: versionList, reload, selectedOid, onSelect, onViewDiff, beforeRestore, onRestored, nameTick }: Props): React.JSX.Element {
  useNames()
  const [naming, setNaming] = useState<{ text: string; error: string | null; busy: boolean } | null>(null) // the "Save version" box
  const [removing, setRemoving] = useState<string | null>(null)                        // a version waiting for "Remove?" confirmation
  const [restoring, setRestoring] = useState<{ error: string | null; busy: boolean } | null>(null) // the Restore confirmation
  const [files, setFiles] = useState<ChangedFile[] | null>(null)
  const [treeView, setTreeView] = useState(() => { try { return window.localStorage.getItem('gp.historyTree') === '1' } catch { return false } })   // List or Tree
  const chooseView = (tree: boolean): void => { setTreeView(tree); try { window.localStorage.setItem('gp.historyTree', tree ? '1' : '0') } catch { /* default next time */ } }
  const graph = useMemo(() => layoutGraph((commits ?? []).map((c) => ({ oid: c.oid, parents: c.parents }))), [commits])
  const graphLanes = graph.reduce((n, r) => Math.max(n, r.lanes), 1)
  const selected = (commits ?? []).find((c) => c.oid === selectedOid) ?? null
  const newest = commits?.[0] ?? null

  useEffect(() => { if (nameTick > 0) setNaming({ text: '', error: null, busy: false }) }, [nameTick])

  // the newest commit is selected until another is chosen
  useEffect(() => { if (!selectedOid && commits?.[0]) onSelect(commits[0].oid) }, [commits]) // eslint-disable-line react-hooks/exhaustive-deps

  // the files the selected commit changed (against its first parent)
  useEffect(() => {
    setFiles(null)
    if (!selected) return
    let cancelled = false
    window.api.history.files(fullName, selected.parents[0] ?? null, selected.oid).then((f) => { if (!cancelled) setFiles(f) }).catch(() => { if (!cancelled) setFiles([]) })
    return () => { cancelled = true }
  }, [fullName, selected?.oid]) // eslint-disable-line react-hooks/exhaustive-deps

  // what the restore commit is called: the version's name if it has one, otherwise the commit's message and date
  const restoreLabel = (c: CommitInfo): string => versionList.find((v) => v.oid === c.oid)?.label ?? `${c.message.slice(0, 60) || 'commit'} (${new Date(c.date).toLocaleDateString()})`
  async function restore(c: CommitInfo): Promise<void> {
    if (!restoring || restoring.busy) return
    setRestoring({ error: null, busy: true })
    try {
      await beforeRestore()
      const label = restoreLabel(c)
      const changed = await window.api.history.restore(fullName, c.oid, label)
      setRestoring(null)
      onRestored(changed, label)
    } catch (e) {
      const m = (e as Error).message
      setRestoring({ busy: false, error: m.includes('DIRTY') ? 'You have unsaved changes, and restoring would overwrite them. Save & push (or undo) them first, then restore.'
        : m.includes('MERGE_IN_PROGRESS') ? 'Finish or abort the merge in progress first.'
        : m.includes('AUTH_EXPIRED') ? 'Session expired — save once to reconnect, then try again.'
        : m.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '') })
    }
  }
  const versionError = (m: string): string =>
    m.includes('DIRTY') || m.includes('UNPUSHED') ? 'Save & push your changes first, then save the version — it marks the paper as it is on GitHub.'
    : m.includes('NO_REMOTE') ? 'Publish the paper to GitHub first (Save & push), then save a version.'
    : m.includes('AUTH_EXPIRED') ? 'Session expired — save once to reconnect, then try again.'
    : m.includes('NOT_A_PAPER') ? 'This repository isn\'t marked as a paper on GitHub. Its owner needs to give it the topic "quillpass".'
    : m.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')
  async function saveVersion(): Promise<void> {
    if (!naming || naming.busy) return
    setNaming({ ...naming, busy: true, error: null })
    try { await window.api.versions.create(fullName, naming.text); setNaming(null); reload() } catch (e) { setNaming({ ...naming, busy: false, error: versionError((e as Error).message) }) }
  }
  async function removeVersion(name: string): Promise<void> {
    setRemoving(null)
    try { await window.api.versions.remove(fullName, name); reload() } catch (e) { setNaming({ text: '', busy: false, error: "Couldn't remove it: " + versionError((e as Error).message) }) }
  }

  const groups = useMemo(() => {
    const out: { day: string; items: CommitInfo[] }[] = []
    for (const c of commits ?? []) {
      const day = dayLabel(c.date)
      if (out.length && out[out.length - 1].day === day) out[out.length - 1].items.push(c)
      else out.push({ day, items: [c] })
    }
    return out
  }, [commits])

  const btn: React.CSSProperties = { height: 26, padding: '0 10px', borderRadius: 6, fontSize: 12, cursor: 'pointer', border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontFamily: 'inherit' }
  const chip = (v: Version, size = 10.5): React.JSX.Element => (
    <span key={v.name} title={`Version: ${v.label}`} style={{ display: 'inline-block', maxWidth: '100%', marginRight: 6, padding: '0 7px', borderRadius: 8, background: T.ca, color: 'var(--pt)', fontSize: size, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', verticalAlign: 'top' }}>★ {v.label}</span>
  )
  const sel = (c: CommitInfo): boolean => selected?.oid === c.oid

  return (
    <div style={{ height: '100%', display: 'flex', background: T.cb, color: T.ct, minWidth: 0 }}>
      {/* the commits */}
      <div style={{ width: 340, flexShrink: 0, borderRight: `1px solid ${T.cr}`, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ height: 40, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', borderBottom: `1px solid ${T.cr}`, fontSize: 13, fontWeight: 600 }}>
          History
          <span style={{ color: T.cm, fontWeight: 400, fontSize: 11.5 }}>{commits ? `${commits.length} revision${commits.length === 1 ? '' : 's'}` : ''}</span>
          <span style={{ flex: 1 }} />
          <button onClick={() => setNaming(naming ? null : { text: '', error: null, busy: false })} title="Mark the paper as it is now, for example when you submit it" style={{ ...btn, height: 24 }}>★ Save version…</button>
        </div>
        <div style={{ display: 'flex', gap: 0, margin: '8px 12px 0', border: `1px solid ${T.cr}`, borderRadius: 6, overflow: 'hidden', alignSelf: 'flex-start' }}>
          {([[false, 'List'], [true, 'Tree']] as const).map(([val, label]) => (
            <button key={label} onClick={() => chooseView(val)} style={{ ...btn, height: 24, border: 'none', borderRadius: 0, background: treeView === val ? T.ca : 'transparent', color: treeView === val ? 'var(--pt)' : T.cm, fontWeight: treeView === val ? 600 : 400 }}>{label}</button>
          ))}
        </div>
        {naming && (
          <div style={{ padding: 12, borderBottom: `1px solid ${T.cr}`, background: T.cs, marginTop: 8 }}>
            <input
              autoFocus value={naming.text} placeholder="Submitted to ICML 2026" maxLength={120}
              onChange={(e) => setNaming({ ...naming, text: e.target.value, error: null })}
              onKeyDown={(e) => { if (e.key === 'Enter' && naming.text.trim()) saveVersion(); else if (e.key === 'Escape') setNaming(null) }}
              style={{ width: '100%', boxSizing: 'border-box', height: 28, padding: '0 8px', fontSize: 12.5, borderRadius: 6, border: `1px solid ${naming.error ? T.error : T.cr}`, background: 'var(--ce)', color: T.ct, outline: 'none', fontFamily: 'inherit' }}
            />
            <div style={{ fontSize: 11, lineHeight: 1.5, marginTop: 6, color: naming.error ? T.error : T.cm }}>
              {naming.error ?? 'Names the paper as it is on GitHub right now, so you can find it and compare against it later. Save & push your changes first.'}
            </div>
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 8 }}>
              <button onClick={() => setNaming(null)} style={btn}>Cancel</button>
              <button onClick={saveVersion} disabled={naming.busy || !naming.text.trim()} style={{ ...btn, border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600, opacity: naming.text.trim() ? 1 : 0.5 }}>{naming.busy ? 'Saving…' : 'Save version'}</button>
            </div>
          </div>
        )}
        <div style={{ flex: 1, overflow: 'auto', marginTop: 4 }}>
          {commits === null && <div style={{ padding: 14, fontSize: 12, color: T.cm }}>Loading…</div>}
          {commits?.length === 0 && <div style={{ padding: 14, fontSize: 12, color: T.cm }}>No commits yet.</div>}
          {treeView && (commits ?? []).map((c, i) => (
            <div key={c.oid} onClick={() => onSelect(c.oid)} style={{ display: 'flex', alignItems: 'center', gap: 6, height: ROW_H, paddingRight: 12, cursor: 'pointer', background: sel(c) ? 'var(--sel)' : 'transparent', outline: sel(c) ? `1px solid ${T.ca}` : 'none', outlineOffset: -1 }}>
              <GraphGutter row={graph[i]} lanes={graphLanes} />
              <Avatar login={c.login} size={20} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {versionList.filter((v) => v.oid === c.oid).map((v) => <span key={v.name} title={`Version: ${v.label}`} style={{ marginRight: 6, padding: '0 6px', borderRadius: 8, background: T.ca, color: 'var(--pt)', fontSize: 10, fontWeight: 700 }}>★ {v.label}</span>)}
                  {c.message || '(no message)'}
                </div>
                <div style={{ fontSize: 11, color: T.cm }}>{nameOf(c.login)} · {ago(c.date)}{c.parents.length > 1 ? ' · merge' : ''}</div>
              </div>
            </div>
          ))}
          {!treeView && groups.map((g) => (
            <div key={g.day}>
              <div style={{ padding: '8px 12px 4px', fontSize: 10.5, letterSpacing: '.05em', textTransform: 'uppercase', color: T.cm }}>{g.day}</div>
              {g.items.map((c) => (
                <div key={c.oid} onClick={() => onSelect(c.oid)}
                  style={{ display: 'flex', gap: 10, padding: '8px 12px 8px 9px', cursor: 'pointer', background: sel(c) ? 'var(--sel)' : 'transparent', borderLeft: `4px solid ${authorColor(c.login)}`, outline: sel(c) ? `1px solid ${T.ca}` : 'none', outlineOffset: -1 }}>
                  <Avatar login={c.login} size={24} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.message || '(no message)'}</div>
                    {versionList.filter((v) => v.oid === c.oid).map((v) => chip(v))}
                    <div style={{ fontSize: 11, color: T.cm }}>{nameOf(c.login)} · {ago(c.date)}{c.parents.length > 1 ? ' · merge' : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* the selected commit */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'auto' }}>
        {!selected ? <div style={{ padding: 20, fontSize: 12.5, color: T.cm }}>Select a revision</div> : (
          <div style={{ padding: '18px 22px', maxWidth: 760 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span style={{ width: 4, height: 28, borderRadius: 2, background: authorColor(selected.login) }} />
              <Avatar login={selected.login} size={28} />
              <div style={{ minWidth: 0 }}>
                <div title={fullNameOf(selected.login)} style={{ fontSize: 14, fontWeight: 600 }}>{nameOf(selected.login)}</div>
                <div style={{ fontSize: 11.5, color: T.cm }}>{new Date(selected.date).toLocaleString()}{selected.parents.length > 1 ? ' · a merge' : ''}</div>
              </div>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.5, margin: '10px 0 12px', wordBreak: 'break-word' }}>{selected.message || '(no message)'}</div>
            {versionList.filter((v) => v.oid === selected.oid).map((v) => (
              <div key={v.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                {chip(v, 11)}
                {newest && newest.oid !== v.oid && <button onClick={() => onViewDiff({ from: v.oid, to: newest.oid, label: `Changes since "${v.label}"` })} style={{ ...btn, height: 24, borderColor: T.ca, color: T.ca }}>Changes since this version</button>}
                {removing === v.name
                  ? <><span style={{ fontSize: 11.5, color: T.error }}>Remove?</span><button onClick={() => removeVersion(v.name)} style={{ ...btn, height: 24, color: T.error, borderColor: T.error }}>Remove</button><button onClick={() => setRemoving(null)} style={{ ...btn, height: 24 }}>Keep</button></>
                  : <button onClick={() => setRemoving(v.name)} title="Remove this version name (the commits stay)" style={{ ...btn, height: 24, border: 'none', color: T.cm }}>Remove</button>}
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, margin: '4px 0 18px' }}>
              <button onClick={() => onViewDiff({ from: selected.parents[0] ?? null, to: selected.oid })} style={{ ...btn, height: 30, border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600 }}>View diff</button>
              {newest && newest.oid !== selected.oid && (
                <button onClick={() => setRestoring({ error: null, busy: false })} title="Make the paper look like this again, as a new revision on top" style={{ ...btn, height: 30 }}>↺ Restore this version…</button>
              )}
            </div>
            <div style={{ fontSize: 11, letterSpacing: '.05em', textTransform: 'uppercase', color: T.cm, marginBottom: 6 }}>{files ? `${files.length} file${files.length === 1 ? '' : 's'} changed` : 'Files changed'}</div>
            {files?.length === 0 && <div style={{ fontSize: 12, color: T.cm }}>No file changes{selected.parents.length > 1 ? ' (a merge)' : ''}.</div>}
            {(files ?? []).map((f) => (
              <div key={f.path} onClick={() => onViewDiff({ from: selected.parents[0] ?? null, to: selected.oid, file: f.path })} title="Open this file's diff"
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderRadius: 6, cursor: 'pointer', fontSize: 12.5, border: `1px solid ${T.cr}`, marginBottom: 6, background: T.cs }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.path}{f.from ? <span style={{ color: T.cm, fontSize: 11 }}> (renamed from {f.from})</span> : null}</span>
                {f.binary ? <span style={{ color: T.cm, fontSize: 11 }}>binary</span> : <span style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}><span style={{ color: T.ok }}>+{f.add}</span> <span style={{ color: T.error }}>−{f.del}</span></span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {restoring && selected && (
        <div onMouseDown={() => { if (!restoring.busy) setRestoring(null) }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.65)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div onMouseDown={(e) => e.stopPropagation()} style={{ width: 440, background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 14, padding: 24 }}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Restore this version?</div>
            <div style={{ fontSize: 12.5, color: T.cm, lineHeight: 1.6, marginBottom: 6 }}>
              Restoring doesn't erase anything. Quillpass makes a <strong style={{ color: T.ct }}>new revision</strong> with the files as they were at <span style={{ color: T.ca, fontWeight: 600 }}>{restoreLabel(selected)}</span>, placed on top of your current history. Every commit in between stays in the log.
            </div>
            <div style={{ fontSize: 12, color: T.cm, lineHeight: 1.6, marginBottom: 14 }}>
              Comments and the paper's status are not changed. The new revision is saved on this computer; press <em>Save &amp; push</em> to share it.
            </div>
            {restoring.error && <div style={{ fontSize: 12, color: T.error, lineHeight: 1.5, marginBottom: 12 }}>{restoring.error}</div>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button onClick={() => setRestoring(null)} disabled={restoring.busy} style={btn}>Cancel</button>
              <button onClick={() => restore(selected)} disabled={restoring.busy} style={{ ...btn, border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600 }}>{restoring.busy ? 'Restoring…' : '↺ Restore as new revision'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
