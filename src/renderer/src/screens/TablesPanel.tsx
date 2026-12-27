import React, { useEffect, useMemo, useState } from 'react'
import type { TableInfo } from '../../../shared/tools'
import { CompiledThumb, ContextMenu } from './FiguresPanel'
import type { Item } from './FiguresPanel'

// The Tables tab of the left sidebar, like Figures: table files (a .tex file holding only a table environment, previewed
// on their own) with a thumbnail and where they are \input, then the tables written inline in a section. Each shows its
// caption and \label; Ref puts Table~\ref{…} at the cursor, Insert puts \input for a table file.

const T = { cr: 'var(--cr)', ct: 'var(--ct)', cm: 'var(--cm)', ce: 'var(--ce)', ok: 'var(--success)' }
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', height: 28, padding: '0 8px', fontSize: 12, borderRadius: 6, border: `1px solid ${T.cr}`, background: T.ce, color: T.ct, outline: 'none', fontFamily: 'inherit' }
const small: React.CSSProperties = { height: 20, padding: '0 6px', borderRadius: 5, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 10.5, cursor: 'pointer', fontFamily: 'inherit' }
const heading: React.CSSProperties = { padding: '8px 10px 2px', fontSize: 10.5, fontWeight: 600, letterSpacing: '.05em', color: T.cm, textTransform: 'uppercase' }
const one: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

interface Props {
  fullName: string
  refreshKey: unknown                          // changes when files change on disk
  onJump: (file: string, line: number) => void
  onOpen: (path: string) => void               // open a table file (previewed on its own)
  onInsertRef: (label: string) => void         // Table~\ref{label} at the cursor
  onInsertInput: (path: string) => void        // \input{table file} at the cursor
  onNewTable: () => void
  onDelete: (path: string, usedBy: string[]) => void
}

export function TablesPanel({ fullName, refreshKey, onJump, onOpen, onInsertRef, onInsertInput, onNewTable, onDelete }: Props): React.JSX.Element {
  const [tables, setTables] = useState<TableInfo[] | null>(null)
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<{ x: number; y: number; t: TableInfo } | null>(null)
  useEffect(() => { window.api.tools.tables(fullName).then(setTables).catch(() => setTables([])) }, [fullName, refreshKey])
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', close) }
  }, [menu])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (tables ?? []).filter((t) => !q || [t.path, t.label, t.caption].some((s) => s?.toLowerCase().includes(q)))
  }, [tables, query])
  const name = (p: string): string => p.slice(p.lastIndexOf('/') + 1)
  const go = (t: TableInfo): void => (t.own ? onOpen(t.path) : onJump(t.path, t.line))

  const row = (t: TableInfo): React.JSX.Element => (
    <div key={`${t.path}:${t.line}`} data-table={`${t.path}:${t.line}`} title={t.own ? t.path : `${t.path}:${t.line}`}
      onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, t }) }}
      style={{ padding: '7px 10px', borderBottom: `1px solid ${T.cr}`, display: 'flex', gap: 8, alignItems: 'center' }}>
      {t.own && <div role="link" onClick={() => go(t)} title="Open it: the preview shows it on its own" style={{ cursor: 'pointer' }}><CompiledThumb fullName={fullName} path={t.path} mtime={t.mtime} width={64} height={48} /></div>}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div role="link" onClick={() => go(t)} style={{ ...one, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{t.caption || (t.own ? name(t.path) : 'Table without a caption')}</div>
        <div style={{ ...one, fontSize: 10.5, color: T.cm, fontFamily: "'JetBrains Mono', monospace" }}>{t.label ?? 'no \\label'}</div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 3 }}>
          {t.own
            ? (t.inputs.length
              ? <span role="link" title={t.inputs.map((u) => `${u.file}:${u.line}`).join('\n')} onClick={() => onJump(t.inputs[0].file, t.inputs[0].line)} style={{ ...one, fontSize: 10.5, color: T.ok, cursor: 'pointer' }}>in {name(t.inputs[0].file)}{t.inputs.length > 1 ? ` +${t.inputs.length - 1}` : ''}</span>
              : <span style={{ fontSize: 10.5, color: T.cm }}>not {'\\input'} yet</span>)
            : <span role="link" onClick={() => onJump(t.path, t.line)} style={{ ...one, fontSize: 10.5, color: T.ok, cursor: 'pointer' }}>{name(t.path)}:{t.line}</span>}
          <span style={{ flex: 1 }} />
          <button onClick={() => t.label && onInsertRef(t.label)} disabled={!t.label} title={t.label ? `Insert a reference to it at the cursor: Table~\\ref{${t.label}}` : 'It has no \\label to refer to: add one after its \\caption'} style={{ ...small, opacity: t.label ? 1 : 0.45, cursor: t.label ? 'pointer' : 'default' }}>Ref</button>
          {t.own && <button onClick={() => onInsertInput(t.path)} title={`Put \\input{${t.path.replace(/\.tex$/i, '')}} at the cursor`} style={small}>Insert</button>}
        </div>
      </div>
    </div>
  )

  const own = shown.filter((t) => t.own)
  const inline = shown.filter((t) => !t.own)
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ padding: '8px 10px', display: 'flex', gap: 6 }}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tables…" style={input} />
        <button onClick={onNewTable} title="Lay out a new table (rows × columns), inline at the cursor or in a file of its own" style={{ ...small, flexShrink: 0, height: 28, fontSize: 11.5 }}>+ New table</button>
      </div>
      <div className="gp-scroll" style={{ flex: 1, overflow: 'auto' }}>
        {tables === null && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>Reading…</div>}
        {tables && tables.length === 0 && <div style={{ padding: 12, fontSize: 12, color: T.cm, lineHeight: 1.5 }}>No tables yet. + New table lays one out, at the cursor or in a file of its own.</div>}
        {own.length > 0 && <div style={heading}>Table files</div>}
        {own.map(row)}
        {inline.length > 0 && <div style={heading}>In the text</div>}
        {inline.map(row)}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
        [menu.t.own ? 'Open' : `Go to ${menu.t.path}:${menu.t.line}`, () => go(menu.t)],
        ...(menu.t.own ? [['Insert \\input at cursor', () => onInsertInput(menu.t.path)] as Item] : []),
        ...(menu.t.label ? [[`Insert reference (${menu.t.label})`, () => onInsertRef(menu.t.label!)] as Item] : []),
        ...menu.t.inputs.slice(0, 8).map((u) => [`Go to ${u.file}:${u.line}`, () => onJump(u.file, u.line)] as Item),
        ...(menu.t.own ? [['Delete…', () => onDelete(menu.t.path, menu.t.inputs.map((u) => `\\input in ${u.file}:${u.line}`)), true] as Item] : [])
      ]} />}
    </div>
  )
}
