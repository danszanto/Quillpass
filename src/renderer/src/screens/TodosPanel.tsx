import React, { useEffect, useMemo, useState } from 'react'
import type { TodoItem } from '../../../shared/todos'
import type { Thread } from '../../../shared/comments'
import { nameOf } from '../names'

// The To-dos tab of the left sidebar: one list of what is left to do in the paper, from places that already exist —
// notes.md's unchecked "- [ ]" items, the "% TODO:" / "% FIXME:" comments and \todo{} notes in the .tex files, and the
// review comments nobody has resolved. Nothing is stored for it; click a row to go there.

const T = { cr: 'var(--cr)', ct: 'var(--ct)', ct2: 'var(--ct2)', cm: 'var(--cm)', ce: 'var(--ce)', ok: 'var(--success)', ca: 'var(--ca)', error: 'var(--error)' }
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', height: 28, padding: '0 8px', fontSize: 12, borderRadius: 6, border: `1px solid ${T.cr}`, background: T.ce, color: T.ct, outline: 'none', fontFamily: 'inherit' }
const heading: React.CSSProperties = { padding: '8px 10px 2px', fontSize: 10.5, fontWeight: 600, letterSpacing: '.05em', color: T.cm, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const TAG_COLOR: Record<string, string> = { TODO: T.ca, FIXME: T.error, todo: T.ca, note: T.ok, comment: T.ct2 }

type Entry = TodoItem & { path: string }

interface Props {
  fullName: string
  refreshKey: unknown                          // changes when files change on disk
  threads: Thread[]
  onJump: (file: string, line: number) => void
  onOpenThread: (t: Thread) => void
}

export function TodosPanel({ fullName, refreshKey, threads, onJump, onOpenThread }: Props): React.JSX.Element {
  const [items, setItems] = useState<Entry[] | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => { window.api.tools.todos(fullName).then(setItems).catch(() => setItems([])) }, [fullName, refreshKey])

  const q = query.trim().toLowerCase()
  const hit = (...s: string[]): boolean => !q || s.some((x) => x.toLowerCase().includes(q))
  const shown = useMemo(() => (items ?? []).filter((t) => hit(t.text, t.path, t.tag)), [items, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = threads.filter((t) => !t.resolved && hit(t.body, t.anchor.file, nameOf(t.author)))
  const files = [...new Set(shown.map((t) => t.path))]
  const count = shown.length + open.length

  const row = (key: string, tag: string, text: string, where: string, go: () => void, title: string): React.JSX.Element => (
    <div key={key} data-todo={key} role="link" onClick={go} title={title}
      style={{ padding: '6px 10px', borderBottom: `1px solid ${T.cr}`, cursor: 'pointer', display: 'flex', gap: 8, alignItems: 'baseline' }}>
      <span style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 700, letterSpacing: '.04em', color: TAG_COLOR[tag] ?? T.cm, minWidth: 34 }}>{tag === 'note' ? '☐' : tag.toUpperCase()}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: text ? T.ct : T.cm, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{text || '(no text)'}</span>
      <span style={{ flexShrink: 0, fontSize: 10.5, color: T.ok }}>{where}</span>
    </div>
  )

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ padding: '8px 10px' }}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search to-dos…" style={input} />
      </div>
      <div className="gp-scroll" style={{ flex: 1, overflow: 'auto' }}>
        {items === null && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>Reading…</div>}
        {items !== null && count === 0 && (
          <div style={{ padding: 12, fontSize: 12, color: T.cm, lineHeight: 1.5 }}>
            {q ? 'Nothing matches.' : <>Nothing left to do. Write <code>% TODO: …</code> in a .tex file, or a <code>- [ ] …</code> line in notes.md, and it shows here.</>}
          </div>
        )}
        {files.map((f) => (
          <div key={f}>
            <div style={heading} title={f}>{f}</div>
            {shown.filter((t) => t.path === f).map((t) => row(`${t.path}:${t.line}`, t.tag, t.text, `:${t.line}`, () => onJump(t.path, t.line), `${t.path}:${t.line}`))}
          </div>
        ))}
        {open.length > 0 && <div style={heading}>Open comments</div>}
        {open.map((t) => row(`thread:${t.id}`, 'comment', t.body, t.anchor.file.slice(t.anchor.file.lastIndexOf('/') + 1), () => onOpenThread(t), `${nameOf(t.author)} on ${t.anchor.file}: open it in Comments`))}
      </div>
    </div>
  )
}
