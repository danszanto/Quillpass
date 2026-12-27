import React, { useState } from 'react'

// "New figure": pick rows × columns on a grid (like Insert table in Word), a name, a caption, and optionally a picture
// for each cell; Quillpass writes figures/<name>.tex (shared/figures.ts figureGrid) and opens it with its own preview.

export interface NewFigure { slug: string; rows: number; cols: number; spans: number[][]; wide: boolean; subcaptions: boolean; caption: string; pictures: (string | null)[]; insert: boolean }

interface Props {
  pictures: string[]            // the paper's includable images, to put in cells
  needsSubfig: boolean          // the main file loads no sub-figure package yet (subfig will be added)
  mainDoc: string
  insertInto: string | null     // the .tex file open at the moment (offered: \input the new figure at its cursor)
  onCreate: (f: NewFigure) => Promise<string | null> // an error to show, or null when done
  onCancel: () => void
}

const MAX = 5
// A cell of the rows × columns picker: the set layout is filled with a thicker outline; the hovered one is outlined on
// top of it (no fill), so moving the mouse never hides what is set. `strong`: the filled header row of New table.
export function cellStyle(set: boolean, hovered: boolean, size: number, strong = false): React.CSSProperties {
  return {
    width: size, height: size, borderRadius: 3, cursor: 'pointer',
    border: `1px solid ${set || hovered ? 'var(--ca)' : 'var(--cr)'}`,
    boxShadow: set ? 'inset 0 0 0 1px var(--ca)' : 'none',
    background: set ? (strong ? 'var(--ca)' : 'var(--ca2)') : 'var(--ce)'
  }
}
export const slugOf = (name: string): string => name.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')

export default function NewFigureDialog({ pictures, needsSubfig, mainDoc, insertInto, onCreate, onCancel }: Props): React.JSX.Element {
  const [size, setSize] = useState({ rows: 1, cols: 1 })
  // each row's cells, as widths in columns: [[1, 1], [2]] is two pictures over one as wide as both (merged cells)
  const [spans, setSpans] = useState<number[][]>([[1]])
  const [hover, setHover] = useState<{ rows: number; cols: number } | null>(null)
  const [name, setName] = useState('')
  const [caption, setCaption] = useState('')
  const [wide, setWide] = useState(false)
  const [subcaptions, setSubcaptions] = useState(true)
  const [cells, setCells] = useState<(string | null)[]>([])
  const [insert, setInsert] = useState(!!insertInto)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const n = spans.reduce((t, row) => t + row.length, 0)
  const slug = slugOf(name)
  const letter = (i: number): string => String.fromCharCode(97 + i)
  const subs = subcaptions && n > 1

  // Merged cells: join row r's cell c with the one to its right (the right one's picture is dropped), or split a wide
  // cell back into single columns (the new cells start as placeholders). Pictures follow the cells in reading order.
  const indexOf = (r: number, c: number): number => spans.slice(0, r).reduce((t, x) => t + x.length, 0) + c
  function merge(r: number, c: number): void {
    const i = indexOf(r, c)
    setSpans(spans.map((row, k) => (k === r ? [...row.slice(0, c), row[c] + row[c + 1], ...row.slice(c + 2)] : row)))
    setCells([...cells.slice(0, i + 1), ...cells.slice(i + 2)])
  }
  function split(r: number, c: number): void {
    const i = indexOf(r, c)
    const span = spans[r][c]
    setSpans(spans.map((row, k) => (k === r ? [...row.slice(0, c), ...Array<number>(span).fill(1), ...row.slice(c + 1)] : row)))
    setCells([...cells.slice(0, i + 1), ...Array<null>(span - 1).fill(null), ...cells.slice(i + 1)])
  }

  async function create(): Promise<void> {
    if (!slug) { setError('Give the figure a name'); return }
    setBusy(true); setError(null)
    const e = await onCreate({ slug, rows: size.rows, cols: size.cols, spans, wide, subcaptions: subs, caption, pictures: Array.from({ length: n }, (_, i) => cells[i] ?? null), insert: insert && !!insertInto })
    setBusy(false)
    if (e) setError(e)
  }

  const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', height: 30, padding: '0 8px', borderRadius: 6, border: '1px solid var(--cr)', background: 'var(--ce)', color: 'var(--ct)', fontSize: 12.5, outline: 'none' }
  const btn: React.CSSProperties = { height: 32, padding: '0 16px', borderRadius: 7, fontSize: 12.5, cursor: 'pointer', border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct)' }
  const label: React.CSSProperties = { fontSize: 11.5, color: 'var(--cm)', marginBottom: 4 }
  const check: React.CSSProperties = { fontSize: 12, color: 'var(--ct2)', display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }
  const mini: React.CSSProperties = { height: 18, padding: '0 5px', borderRadius: 4, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct2)', fontSize: 10.5, cursor: 'pointer', lineHeight: 1 }

  return (
    <div onClick={onCancel} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-label="New figure" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}
        style={{ width: 560, maxWidth: '94vw', maxHeight: '92vh', overflow: 'auto', background: 'var(--cs)', border: '1px solid var(--cr)', borderRadius: 14, padding: 20, color: 'var(--ct)' }}>
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 14 }}>New figure</div>
        <div style={{ display: 'flex', gap: 20 }}>
          <div>
            <div style={label}>Layout: <b style={{ color: 'var(--ct)' }}>{size.rows} × {size.cols}</b>{hover && (hover.rows !== size.rows || hover.cols !== size.cols) && <span> → {hover.rows} × {hover.cols}</span>}</div>
            <div onMouseLeave={() => setHover(null)} style={{ display: 'grid', gridTemplateColumns: `repeat(${MAX}, 22px)`, gap: 3 }}>
              {Array.from({ length: MAX * MAX }, (_, i) => {
                const r = Math.floor(i / MAX) + 1
                const c = (i % MAX) + 1
                const set = r <= size.rows && c <= size.cols
                const hovered = !!hover && r <= hover.rows && c <= hover.cols
                return <div key={i} role="button" aria-label={`${r} × ${c}`} aria-pressed={set} onMouseEnter={() => setHover({ rows: r, cols: c })} onClick={() => { setSize({ rows: r, cols: c }); setSpans(Array.from({ length: r }, () => Array<number>(c).fill(1))); setHover(null) }}
                  style={cellStyle(set, hovered, 22)} />
              })}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--cm)', marginTop: 4 }}>1 × 1 is a single picture; ⇹ below merges neighbouring cells</div>
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={label}>Name</div>
              <input autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(null) }} onKeyDown={(e) => { if (e.key === 'Enter') create() }} placeholder="field-maps" style={input} />
              <div style={{ fontSize: 10.5, color: 'var(--cm)', marginTop: 3 }}>{slug ? <>Saved as <code>figures/{slug}.tex</code>, label <code>fig:{slug}</code></> : 'The file name and the label come from it'}</div>
            </div>
            <div>
              <div style={label}>Caption</div>
              <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Field distribution at four frequencies." style={input} />
            </div>
            <label style={check}><input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} />Across both columns of a two-column page (figure*)</label>
            <label style={{ ...check, opacity: n > 1 ? 1 : 0.5 }}><input type="checkbox" checked={subs} disabled={n === 1} onChange={(e) => setSubcaptions(e.target.checked)} />Sub-captions (a), (b) … each with its own label</label>
            {subs && needsSubfig && <div style={{ fontSize: 11, color: 'var(--ca)' }}>{mainDoc} loads no sub-figure package; IEEE's recommended <code>{'\\usepackage[caption=false,font=footnotesize]{subfig}'}</code> will be added to it.</div>}
          </div>
        </div>
        <div style={{ ...label, marginTop: 14 }}>Pictures {pictures.length ? '(or leave a placeholder to fill in later)' : '— none in the paper yet, so each cell gets a placeholder'}</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${size.cols}, minmax(0, 1fr))`, gap: 6 }}>
          {spans.flatMap((row, r) => row.map((span, c) => ({ r, c, span, i: spans.slice(0, r).reduce((t, x) => t + x.length, 0) + c }))).map(({ r, c, span, i }) => (
            <div key={`${size.rows}x${size.cols}:${r}:${c}:${span}`} data-cell={letter(i)} style={{ gridColumn: `span ${span}`, display: 'flex', flexDirection: 'column', gap: 3, padding: 6, borderRadius: 6, border: '1px dashed var(--cr)', fontSize: 11, color: 'var(--cm)' }}>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <span style={{ flex: 1 }}>{n > 1 ? `(${letter(i)})` : 'Picture'}{span > 1 ? ` · ${span} columns wide` : ''}</span>
                {span > 1 && <button type="button" onClick={() => split(r, c)} title="Split it back into one cell per column" style={mini}>Split</button>}
                {c < spans[r].length - 1 && <button type="button" onClick={() => merge(r, c)} aria-label={`Merge (${letter(i)}) with (${letter(i + 1)})`} title={`Merge with (${letter(i + 1)}) into one wider cell`} style={mini}>⇹</button>}
              </div>
              <select value={cells[i] ?? ''} onChange={(e) => { const next = [...cells]; next[i] = e.target.value || null; setCells(next) }} disabled={!pictures.length} aria-label={`Picture ${n > 1 ? `(${letter(i)})` : ''}`}
                style={{ height: 26, borderRadius: 5, border: '1px solid var(--cr)', background: 'var(--ce)', color: 'var(--ct)', fontSize: 11.5, minWidth: 0 }}>
                <option value="">placeholder</option>
                {pictures.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          ))}
        </div>
        {insertInto && <label style={{ ...check, marginTop: 12 }}><input type="checkbox" checked={insert} onChange={(e) => setInsert(e.target.checked)} /><span>Also put <code>\input</code> for it at the cursor in {insertInto}</span></label>}
        {error && <div style={{ marginTop: 10, fontSize: 12, color: 'var(--error)' }}>{error}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <button onClick={onCancel} style={btn}>Cancel</button>
          <button onClick={create} disabled={busy} style={{ ...btn, border: 'none', background: 'var(--ca)', color: 'var(--pt)', fontWeight: 600 }}>{busy ? 'Creating…' : 'Create figure'}</button>
        </div>
      </div>
    </div>
  )
}
