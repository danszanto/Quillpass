import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { EquationEntry } from '../../../shared/tools'
import { CompiledThumb, ContextMenu } from './FiguresPanel'
import type { Item } from './FiguresPanel'

// The Equations tab of the left sidebar, like Figures and Tables: every displayed equation (equation, align, multline,
// IEEEeqnarray, \[ \] … and their * forms), file by file, each with a thumbnail compiled through the paper's preamble,
// its \labels and whether it is numbered. Ref puts Eq.~\eqref{…} at the cursor.

const T = { cr: 'var(--cr)', ct: 'var(--ct)', cm: 'var(--cm)', ce: 'var(--ce)', ok: 'var(--success)' }
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', height: 28, padding: '0 8px', fontSize: 12, borderRadius: 6, border: `1px solid ${T.cr}`, background: T.ce, color: T.ct, outline: 'none', fontFamily: 'inherit' }
const small: React.CSSProperties = { height: 20, padding: '0 6px', borderRadius: 5, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 10.5, cursor: 'pointer', fontFamily: 'inherit' }
const heading: React.CSSProperties = { padding: '8px 10px 2px', fontSize: 10.5, fontWeight: 600, letterSpacing: '.05em', color: T.cm, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const mono: React.CSSProperties = { fontSize: 10.5, color: T.cm, fontFamily: "'JetBrains Mono', monospace", overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const envName = (env: string): string => (env === '\\[' ? '\\[ \\]' : env)

interface Props {
  fullName: string
  refreshKey: unknown                          // changes when files change on disk
  onJump: (file: string, line: number) => void
  onInsertRef: (label: string) => void         // Eq.~\eqref{label} at the cursor
  onStatus: (text: string) => void
}

export function EquationsPanel({ fullName, refreshKey, onJump, onInsertRef, onStatus }: Props): React.JSX.Element {
  const [eqs, setEqs] = useState<EquationEntry[] | null>(null)
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<{ x: number; y: number; e: EquationEntry } | null>(null)
  const [width, setWidth] = useState(200)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { window.api.tools.equations(fullName).then(setEqs).catch(() => setEqs([])) }, [fullName, refreshKey])
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.max(120, Math.round(el.clientWidth / 20) * 20 - 20))) // in steps, so a drag doesn't redraw on every pixel
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', close) }
  }, [menu])

  // one compile draws every thumbnail: page i of this PDF is equation i (the main process caches it by content)
  const bodies = (eqs ?? []).map((e) => e.body)
  const key = JSON.stringify(bodies)
  const thumbs = useMemo(() => (bodies.length ? window.api.compile.equationThumbs(fullName, bodies) : undefined), [fullName, key]) // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (eqs ?? []).map((e, i) => ({ e, page: i + 1 })).filter(({ e }) => !q || [e.path, e.env, e.body, ...e.labels].some((s) => s.toLowerCase().includes(q)))
  }, [eqs, query])
  const files = [...new Set(shown.map((s) => s.e.path))]
  const copy = (e: EquationEntry): void => { void navigator.clipboard.writeText(e.body.trim()).then(() => onStatus(`Copied the ${envName(e.env)} at ${e.path}:${e.line}`)) }

  const row = ({ e, page }: { e: EquationEntry; page: number }): React.JSX.Element => (
    <div key={`${e.path}:${e.line}`} data-equation={`${e.path}:${e.line}`} title={`${e.path}:${e.line}`}
      onContextMenu={(ev) => { ev.preventDefault(); setMenu({ x: ev.clientX, y: ev.clientY, e }) }}
      style={{ padding: '7px 10px', borderBottom: `1px solid ${T.cr}` }}>
      <div role="link" onClick={() => onJump(e.path, e.line)} title="Go to it" style={{ cursor: 'pointer', marginBottom: 4 }}>
        <CompiledThumb fullName={fullName} path={`${e.path}:${e.line}`} mtime={0} width={width} height={44} source={thumbs} page={page} />
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span role="link" onClick={() => onJump(e.path, e.line)} style={{ fontSize: 10.5, color: T.ok, cursor: 'pointer', flexShrink: 0 }}>:{e.line}</span>
        <span style={{ ...mono, flexShrink: 0 }}>{envName(e.env)}{e.parts !== undefined ? ` (${e.parts})` : ''}</span>
        <span style={{ fontSize: 10, color: T.cm, flexShrink: 0 }}>{e.numbered ? 'numbered' : 'unnumbered'}</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => e.labels[0] && onInsertRef(e.labels[0])} disabled={!e.labels.length}
          title={e.labels.length ? `Insert a reference to it at the cursor: Eq.~\\eqref{${e.labels[0]}}${e.labels.length > 1 ? ' (right-click for its other labels)' : ''}` : 'It has no \\label to refer to'}
          style={{ ...small, opacity: e.labels.length ? 1 : 0.45, cursor: e.labels.length ? 'pointer' : 'default' }}>Ref</button>
      </div>
      <div style={mono}>{e.labels.length ? e.labels.join(', ') : 'no \\label'}</div>
    </div>
  )

  return (
    <div ref={box} style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ padding: '8px 10px' }}>
        <input value={query} onChange={(ev) => setQuery(ev.target.value)} placeholder="Search equations…" style={input} />
      </div>
      <div className="gp-scroll" style={{ flex: 1, overflow: 'auto' }}>
        {eqs === null && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>Reading…</div>}
        {eqs && eqs.length === 0 && <div style={{ padding: 12, fontSize: 12, color: T.cm, lineHeight: 1.5 }}>No displayed equations yet: equation, align, multline, \[ … \] and the like show here.</div>}
        {files.map((f) => (
          <div key={f}>
            <div style={heading} title={f}>{f}</div>
            {shown.filter((s) => s.e.path === f).map(row)}
          </div>
        ))}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
        [`Go to ${menu.e.path}:${menu.e.line}`, () => onJump(menu.e.path, menu.e.line)],
        ...menu.e.labels.map((l) => [`Insert reference (${l})`, () => onInsertRef(l)] as Item),
        ['Copy LaTeX', () => copy(menu.e)]
      ]} />}
    </div>
  )
}
