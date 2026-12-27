import React, { useState } from 'react'
import { cellStyle, slugOf } from './NewFigureDialog'

// "New table": pick rows × columns on a grid (like Insert table in Word), a name, a caption, a header row and booktabs
// rules; Quillpass puts the table at the cursor, or writes tables/<name>.tex, \inputs it and opens it with its own preview.

export interface NewTable { slug: string; rows: number; cols: number; wide: boolean; header: boolean; booktabs: boolean; caption: string; asFile: boolean }

interface Props {
  needsBooktabs: boolean        // the main file doesn't load booktabs yet
  mainDoc: string
  insertInto: string | null     // the .tex file open at the moment, where the table (or its \input) goes
  onCreate: (t: NewTable) => Promise<string | null> // an error to show, or null when done
  onCancel: () => void
}

const MAX = 8

export default function NewTableDialog({ needsBooktabs, mainDoc, insertInto, onCreate, onCancel }: Props): React.JSX.Element {
  const [size, setSize] = useState({ rows: 4, cols: 3 })
  const [hover, setHover] = useState<{ rows: number; cols: number } | null>(null)
  const [name, setName] = useState('')
  const [caption, setCaption] = useState('')
  const [header, setHeader] = useState(true)
  const [booktabs, setBooktabs] = useState(true)
  const [wide, setWide] = useState(false)
  const [asFile, setAsFile] = useState(!insertInto)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const slug = slugOf(name)

  async function create(): Promise<void> {
    if (!slug) { setError('Give the table a name (its label comes from it)'); return }
    setBusy(true); setError(null)
    const e = await onCreate({ slug, rows: size.rows, cols: size.cols, wide, header: header && size.rows > 1, booktabs, caption, asFile })
    setBusy(false)
    if (e) setError(e)
  }

  const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', height: 30, padding: '0 8px', borderRadius: 6, border: '1px solid var(--cr)', background: 'var(--ce)', color: 'var(--ct)', fontSize: 12.5, outline: 'none' }
  const btn: React.CSSProperties = { height: 32, padding: '0 16px', borderRadius: 7, fontSize: 12.5, cursor: 'pointer', border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct)' }
  const label: React.CSSProperties = { fontSize: 11.5, color: 'var(--cm)', marginBottom: 4 }
  const check: React.CSSProperties = { fontSize: 12, color: 'var(--ct2)', display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }

  return (
    <div onClick={onCancel} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-label="New table" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}
        style={{ width: 560, maxWidth: '94vw', maxHeight: '92vh', overflow: 'auto', background: 'var(--cs)', border: '1px solid var(--cr)', borderRadius: 14, padding: 20, color: 'var(--ct)' }}>
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 14 }}>New table</div>
        <div style={{ display: 'flex', gap: 20 }}>
          <div>
            <div style={label}><b style={{ color: 'var(--ct)' }}>{size.rows} rows × {size.cols} columns</b>{hover && (hover.rows !== size.rows || hover.cols !== size.cols) && <span> → {hover.rows} × {hover.cols}</span>}</div>
            <div onMouseLeave={() => setHover(null)} style={{ display: 'grid', gridTemplateColumns: `repeat(${MAX}, 18px)`, gap: 3 }}>
              {Array.from({ length: MAX * MAX }, (_, i) => {
                const r = Math.floor(i / MAX) + 1
                const c = (i % MAX) + 1
                const set = r <= size.rows && c <= size.cols
                const hovered = !!hover && r <= hover.rows && c <= hover.cols
                return <div key={i} role="button" aria-label={`${r} × ${c}`} aria-pressed={set} onMouseEnter={() => setHover({ rows: r, cols: c })} onClick={() => { setSize({ rows: r, cols: c }); setHover(null) }}
                  style={cellStyle(set, hovered, 18, set && r === 1 && header)} />
              })}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--cm)', marginTop: 4 }}>{header ? 'The first row is the header' : 'No header row'}</div>
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={label}>Name</div>
              <input autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(null) }} onKeyDown={(e) => { if (e.key === 'Enter') create() }} placeholder="results" style={input} />
              <div style={{ fontSize: 10.5, color: 'var(--cm)', marginTop: 3 }}>{slug ? <>Label <code>tab:{slug}</code>{asFile && <>, saved as <code>tables/{slug}.tex</code></>}</> : 'The label comes from it'}</div>
            </div>
            <div>
              <div style={label}>Caption (above the table)</div>
              <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Reconstruction error by method." style={input} />
            </div>
            <label style={check}><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />Header row</label>
            <label style={check}><input type="checkbox" checked={booktabs} onChange={(e) => setBooktabs(e.target.checked)} />Clean rules (booktabs: \toprule, \midrule, \bottomrule)</label>
            {booktabs && needsBooktabs && <div style={{ fontSize: 11, color: 'var(--ca)' }}>{mainDoc} doesn't load booktabs; <code>\usepackage{'{booktabs}'}</code> will be added to it.</div>}
            <label style={check}><input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} />Across both columns of a two-column page (table*)</label>
          </div>
        </div>
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={{ ...check, opacity: insertInto ? 1 : 0.5 }}><input type="radio" name="where" checked={!asFile} disabled={!insertInto} onChange={() => setAsFile(false)} /><span>{insertInto ? <>Put it at the cursor in {insertInto}</> : 'Put it at the cursor (open a .tex file first)'}</span></label>
          <label style={check}><input type="radio" name="where" checked={asFile} onChange={() => setAsFile(true)} /><span>In a file of its own, <code>tables/{slug || 'name'}.tex</code>, previewed on its own{insertInto ? <>, with <code>\input</code> for it at the cursor</> : ''}</span></label>
        </div>
        {error && <div style={{ marginTop: 10, fontSize: 12, color: 'var(--error)' }}>{error}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <button onClick={onCancel} style={btn}>Cancel</button>
          <button onClick={create} disabled={busy} style={{ ...btn, border: 'none', background: 'var(--ca)', color: 'var(--pt)', fontWeight: 600 }}>{busy ? 'Creating…' : 'Create table'}</button>
        </div>
      </div>
    </div>
  )
}
