import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureFileInfo, FigureInfo, FiguresInfo } from '../../../shared/tools'
import { figureBlock } from '../../../shared/figures'
import { drawPdfPage, imageUrl, kb } from './FileViewer'

// The Figures tab of the left sidebar, in two groups. Figures: the paper's figure files (.tex files holding a figure
// environment), with their label, where they are \input, Ref and Insert (\input at the cursor), and + New figure.
// Pictures: every image the paper could include (PNG, JPEG, PDF), with a thumbnail, how often the text includes it, and
// Insert (a figure block at the cursor of the open .tex file), like Cite in Refs.
// Clicking a thumbnail shows it large right here, so the .tex file you are writing in stays open.

const T = { cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ce: 'var(--ce)', ok: 'var(--success)', error: 'var(--error)' }
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', height: 28, padding: '0 8px', fontSize: 12, borderRadius: 6, border: `1px solid ${T.cr}`, background: T.ce, color: T.ct, outline: 'none', fontFamily: 'inherit' }
const small: React.CSSProperties = { height: 20, padding: '0 6px', borderRadius: 5, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 10.5, cursor: 'pointer', fontFamily: 'inherit' }
const checker = 'repeating-conic-gradient(#d8d8d8 0% 25%, #f4f4f4 0% 50%) 50% / 10px 10px'

// A picture of the file, read only once it scrolls into view (a paper can have many figures).
function Thumb({ fullName, path, width, height }: { fullName: string; path: string; width: number; height: number }): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [seen, setSeen] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const pdf = /\.pdf$/i.test(path)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!seen) return
    let gone = false
    let made: string | null = null
    window.api.editor.readBinary(fullName, path).then(async ({ data }) => {
      if (gone || !data) return
      if (pdf) { if (canvas.current) await drawPdfPage(data, canvas.current, width, () => !gone) }
      else { made = imageUrl(path, data); setUrl(made) }
    }).catch(() => {})
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [seen, fullName, path, pdf, width])
  return (
    <div ref={box} style={{ width, height, flexShrink: 0, overflow: 'hidden', borderRadius: 4, background: checker, display: 'flex', alignItems: pdf ? 'flex-start' : 'center', justifyContent: 'center' }}>
      {pdf ? <canvas ref={canvas} style={{ display: 'block', background: '#fff' }} />
        : url && <img src={url} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />}
    </div>
  )
}

// The part of a rendered page that isn't white, with a small margin (the whole page when it is blank).
function inkBox(c: HTMLCanvasElement): { x: number; y: number; w: number; h: number } {
  const { data, width, height } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
  let x0 = width, y0 = height, x1 = -1, y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (data[i + 3] > 0 && (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w: width, h: height }
  const m = Math.round(width * 0.02)
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(width - 1, x1 + m); y1 = Math.min(height - 1, y1 + m)
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

// A figure file has no picture of its own: page 1 of its preview (compiled with the paper's preamble), asked for once
// it scrolls into view. The main process reuses its cached PDF while that is newer than the figure and its pictures,
// and otherwise compiles it (one figure at a time). Exported for the Tables tab.
// `source` and `page` (the Equations tab): draw that page of a PDF compiled elsewhere instead of compiling the file.
export function CompiledThumb({ fullName, path, mtime, width, height, source, page: pageNo = 1 }: { fullName: string; path: string; mtime: number; width: number; height: number; source?: Promise<{ pdf: Uint8Array | null; error: string | null }>; page?: number }): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [seen, setSeen] = useState(false)
  const [state, setState] = useState<'compiling' | 'ready' | string>('compiling') // or the error
  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!seen) return
    let gone = false
    setState('compiling')
    ;(source ?? window.api.compile.figureThumb(fullName, path)).then(async ({ pdf, error }) => {
      if (gone) return
      if (!pdf) { setState(error ?? "It didn't compile"); return }
      // the preview is a whole page with the figure at its top: draw it large off-screen, then just its inked part
      const page = document.createElement('canvas')
      if (!(await drawPdfPage(pdf, page, 320, () => !gone, pageNo)) || gone || !canvas.current) return
      const ink = inkBox(page)
      const dpr = window.devicePixelRatio
      const scale = Math.min((width * dpr) / ink.w, (height * dpr) / ink.h)
      const c = canvas.current
      c.width = Math.max(1, Math.round(ink.w * scale)); c.height = Math.max(1, Math.round(ink.h * scale))
      c.style.width = `${c.width / dpr}px`; c.style.height = `${c.height / dpr}px`
      c.getContext('2d')!.drawImage(page, ink.x, ink.y, ink.w, ink.h, 0, 0, c.width, c.height)
      setState('ready')
    }).catch((e: Error) => { if (!gone) setState(e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')) })
    return () => { gone = true }
  }, [seen, fullName, path, mtime, width, source, pageNo])
  const failed = state !== 'compiling' && state !== 'ready'
  return (
    <div ref={box} title={failed ? `No preview: ${state}` : undefined}
      style={{ width, height, flexShrink: 0, overflow: 'hidden', borderRadius: 4, border: state === 'ready' ? 'none' : `1px dashed ${failed ? T.error : T.cr}`, background: state === 'ready' ? '#fff' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <canvas ref={canvas} style={{ display: state === 'ready' ? 'block' : 'none' }} />
      {state !== 'ready' && <span style={{ fontSize: 10, color: failed ? T.error : T.cm, padding: 3, textAlign: 'center', lineHeight: 1.2, overflow: 'hidden' }}>{failed ? 'no preview' : 'compiling…'}</span>}
    </div>
  )
}

// A right-click menu: [label, action, danger?] rows (shared with the Tables tab). Mousedown outside closes it (the panel's job).
export type Item = [string, () => void, boolean?]
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: Item[]; onClose: () => void }): React.JSX.Element {
  return (
    <div role="menu" onMouseDown={(e) => e.stopPropagation()}
      style={{ position: 'fixed', left: Math.min(x, window.innerWidth - 230), top: Math.max(4, Math.min(y, window.innerHeight - 12 - 30 * items.length)), zIndex: 150, minWidth: 190, background: 'var(--sel)', border: '1px solid var(--border2)', borderRadius: 6, boxShadow: '0 6px 20px rgba(0,0,0,.45)', padding: 4 }}>
      {items.map(([label, run, danger]) => (
        <button key={label} role="menuitem" onClick={() => { onClose(); run() }}
          style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: danger ? T.error : T.ct, font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>{label}</button>
      ))}
    </div>
  )
}

interface Props {
  fullName: string
  refreshKey: unknown                          // changes when files change on disk
  onJump: (file: string, line: number) => void // to a place that includes the figure
  onInsert: (path: string) => void             // a figure block at the cursor of the open .tex file
  onInsertRef: (label: string) => void         // an in-text reference to it (Figure~\ref{label}) at the cursor
  onInsertInput: (path: string) => void        // \input{figure file} at the cursor
  onNewFigure: () => void                      // open the New figure picker
  onOpen: (path: string) => void               // open it in the editor area's viewer
  onReplace: (path: string) => void            // overwrite it with the clipboard's image (asks first)
  onDelete: (path: string, usedBy: string[]) => void // delete the file, after asking (usedBy: the lines that would then fail)
  onStatus: (text: string) => void
}

export function FiguresPanel({ fullName, refreshKey, onJump, onInsert, onInsertRef, onInsertInput, onNewFigure, onOpen, onReplace, onDelete, onStatus }: Props): React.JSX.Element {
  const [info, setInfo] = useState<FiguresInfo | null>(null)
  const [query, setQuery] = useState('')
  const [big, setBig] = useState<string | null>(null) // the figure shown large
  const [menu, setMenu] = useState<{ x: number; y: number; fig: FigureInfo } | null>(null)
  const [fileMenu, setFileMenu] = useState<{ x: number; y: number; file: FigureFileInfo } | null>(null)
  const [clipImage, setClipImage] = useState(false) // offer "Replace with clipboard image" only when there is one
  useEffect(() => { if (menu) window.api.editor.clipboardHasImage().then(setClipImage).catch(() => setClipImage(false)) }, [menu])

  useEffect(() => { window.api.tools.figures(fullName).then(setInfo).catch(() => setInfo({ files: [], figures: [], missing: [] })) }, [fullName, refreshKey])
  useEffect(() => {
    if (!menu && !fileMenu) return
    const close = (): void => { setMenu(null); setFileMenu(null) }
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', close) }
  }, [menu, fileMenu])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (info?.figures ?? []).filter((f) => !q || f.path.toLowerCase().includes(q))
  }, [info, query])

  async function copy(path: string): Promise<void> {
    try { await navigator.clipboard.writeText(figureBlock(path)); onStatus(`Copied a figure that includes ${path}`) } catch { onStatus("Couldn't copy to the clipboard") }
  }
  const menuAt = (x: number, y: number, items: Item[]): React.JSX.Element => <ContextMenu x={x} y={y} items={items} onClose={() => { setMenu(null); setFileMenu(null) }} />
  const name = (p: string): string => p.slice(p.lastIndexOf('/') + 1)
  const labelOf = (f: FigureInfo): string | undefined => f.uses.find((u) => u.label)?.label // the \label of a figure that includes it
  const dir = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search figures…" style={input} />
          <button onClick={onNewFigure} title="Lay out a new figure (rows × columns of pictures) in a file of its own, previewed on its own" style={{ ...small, flexShrink: 0, height: 28, fontSize: 11.5 }}>+ New figure</button>
        </div>
        {info && info.missing.length > 0 && (
          <div style={{ fontSize: 11.5, color: T.error, lineHeight: 1.45 }}>
            Included but not in the paper:{' '}
            {info.missing.map((m, i) => (
              <span key={i}>{i > 0 && ', '}<span role="link" title={`Go to ${m.file}:${m.line}`} onClick={() => onJump(m.file, m.line)} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{m.path}</span></span>
            ))}
          </div>
        )}
      </div>
      <div className="gp-scroll" style={{ flex: 1, overflow: 'auto' }}>
        {info === null && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>Reading…</div>}
        {info && info.files.length > 0 && <div style={{ padding: '6px 10px 2px', fontSize: 10.5, fontWeight: 600, letterSpacing: '.05em', color: T.cm, textTransform: 'uppercase' }}>Figures</div>}
        {(info?.files ?? []).filter((f) => !query.trim() || f.path.toLowerCase().includes(query.trim().toLowerCase())).map((f) => (
          <div key={f.path} title={f.path} data-figure-file={f.path} onContextMenu={(e) => { e.preventDefault(); setFileMenu({ x: e.clientX, y: e.clientY, file: f }) }} style={{ padding: '7px 10px', borderBottom: `1px solid ${T.cr}` }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div role="link" onClick={() => onOpen(f.path)} title="Open it: the preview shows it on its own" style={{ cursor: 'pointer' }}>
                <CompiledThumb fullName={fullName} path={f.path} mtime={f.mtime} width={64} height={48} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div role="link" onClick={() => onOpen(f.path)} style={{ fontSize: 12, fontWeight: 600, fontFamily: "'JetBrains Mono', monospace", overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer' }}>{name(f.path)}</div>
                <div style={{ fontSize: 10.5, color: T.cm, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.label ?? 'no \\label'}</div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 3 }}>
                  {f.inputs.length
                    ? <span role="link" title={f.inputs.map((u) => `${u.file}:${u.line}`).join('\n')} onClick={() => onJump(f.inputs[0].file, f.inputs[0].line)} style={{ fontSize: 10.5, color: T.ok, cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>in {name(f.inputs[0].file)}{f.inputs.length > 1 ? ` +${f.inputs.length - 1}` : ''}</span>
                    : <span style={{ fontSize: 10.5, color: T.cm }}>not {'\\input'} yet</span>}
                  <span style={{ flex: 1 }} />
                  <button onClick={() => f.label && onInsertRef(f.label)} disabled={!f.label} title={f.label ? `Insert a reference to it at the cursor: Figure~\\ref{${f.label}}` : 'It has no \\label to refer to: add one after its \\caption'} style={{ ...small, opacity: f.label ? 1 : 0.45, cursor: f.label ? 'pointer' : 'default' }}>Ref</button>
                  <button onClick={() => onInsertInput(f.path)} title={`Put \\input{${f.path.replace(/\.tex$/i, '')}} at the cursor`} style={small}>Insert</button>
                </div>
              </div>
            </div>
          </div>
        ))}
        {info && info.files.length > 0 && info.figures.length > 0 && <div style={{ padding: '10px 10px 2px', fontSize: 10.5, fontWeight: 600, letterSpacing: '.05em', color: T.cm, textTransform: 'uppercase' }}>Pictures</div>}
        {info && info.figures.length === 0 && <div style={{ padding: 12, fontSize: 12, color: T.cm, lineHeight: 1.5 }}>No pictures yet. Paste or drop one into a .tex file, paste one into a folder from the file list, or use Add files….</div>}
        {shown.map((f) => (
          <div key={f.path} title={f.path} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, fig: f }) }}
            style={{ padding: '7px 10px', borderBottom: `1px solid ${T.cr}` }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div role="button" title={big === f.path ? 'Show smaller' : 'Show larger'} onClick={() => setBig(big === f.path ? null : f.path)} style={{ cursor: 'zoom-in' }}>
                <Thumb key={`${f.path}:${f.mtime}`} fullName={fullName} path={f.path} width={64} height={48} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, fontFamily: "'JetBrains Mono', monospace", overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name(f.path)}</div>
                <div style={{ fontSize: 10.5, color: T.cm, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dir(f.path) || 'top level'} · {kb(f.size)}{(() => { const inFig = f.uses.find((u) => info?.files.some((x) => x.path === u.file)); return inFig ? ` · in ${name(inFig.file)}` : '' })()}</div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 3 }}>
                  {f.uses.length
                    ? <span role="link" title={f.uses.map((u) => `${u.file}:${u.line}`).join('\n') + '\nClick to go to the first; right-click for each'} onClick={() => onJump(f.uses[0].file, f.uses[0].line)} style={{ fontSize: 10.5, color: T.ok, cursor: 'pointer', whiteSpace: 'nowrap' }}>used ×{f.uses.length}</span>
                    : <span style={{ fontSize: 10.5, color: T.cm }}>unused</span>}
                  <span style={{ flex: 1 }} />
                  {(() => {
                    const label = labelOf(f)
                    return (
                      <button onClick={() => label && onInsertRef(label)} disabled={!label}
                        title={label ? `Insert a reference to it at the cursor: Figure~\\ref{${label}}` : f.uses.length ? 'Its figure has no \\label to refer to: add one after its \\caption' : 'Insert the figure first: a reference needs its \\label'}
                        style={{ ...small, opacity: label ? 1 : 0.45, cursor: label ? 'pointer' : 'default' }}>Ref</button>
                    )
                  })()}
                  <button onClick={() => onInsert(f.path)} title="Insert a figure that includes it at the cursor" style={small}>Insert</button>
                </div>
              </div>
            </div>
            {big === f.path && (
              <div onClick={() => setBig(null)} style={{ marginTop: 8, cursor: 'zoom-out' }}>
                <Thumb key={`big:${f.path}:${f.mtime}`} fullName={fullName} path={f.path} width={236} height={180} />
              </div>
            )}
          </div>
        ))}
      </div>
      {menu && menuAt(menu.x, menu.y, [
        ['Insert at cursor', () => onInsert(menu.fig.path)],
        ...(labelOf(menu.fig) ? [[`Insert reference (${labelOf(menu.fig)})`, () => onInsertRef(labelOf(menu.fig)!)] as Item] : []),
        ['Open in viewer', () => onOpen(menu.fig.path)],
        ...(clipImage && /\.(png|jpe?g)$/i.test(menu.fig.path) ? [['Replace with clipboard image', () => onReplace(menu.fig.path)] as Item] : []),
        ['Copy figure LaTeX', () => { copy(menu.fig.path) }],
        ...menu.fig.uses.slice(0, 8).map((u) => [`Go to ${u.file}:${u.line}`, () => onJump(u.file, u.line)] as Item),
        ['Delete…', () => onDelete(menu.fig.path, menu.fig.uses.map((u) => `\\includegraphics in ${u.file}:${u.line}`)), true]
      ])}
      {fileMenu && menuAt(fileMenu.x, fileMenu.y, [
        ['Open', () => onOpen(fileMenu.file.path)],
        ['Insert \\input at cursor', () => onInsertInput(fileMenu.file.path)],
        ...(fileMenu.file.label ? [[`Insert reference (${fileMenu.file.label})`, () => onInsertRef(fileMenu.file.label!)] as Item] : []),
        ...fileMenu.file.inputs.slice(0, 8).map((u) => [`Go to ${u.file}:${u.line}`, () => onJump(u.file, u.line)] as Item),
        ['Delete…', () => onDelete(fileMenu.file.path, fileMenu.file.inputs.map((u) => `\\input in ${u.file}:${u.line}`)), true]
      ])}
    </div>
  )
}
