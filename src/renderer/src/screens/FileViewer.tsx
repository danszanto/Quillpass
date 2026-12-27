import React, { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { FileKind } from '../../../shared/figures'
import { IMAGE_EXT, figureBlock } from '../../../shared/figures'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

// What the editor area shows for a file that isn't text: the picture, the first page of a PDF figure, or (for other
// binary files) a note that it can't be edited here. Nothing in it can change the file.

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }
export const kb = (n: number): string => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
// A blob: URL for an image file's bytes (revoke it when done).
export const imageUrl = (path: string, data: Uint8Array): string =>
  URL.createObjectURL(new Blob([data as BlobPart], { type: MIME[path.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream' }))

// Draws page 1 of a PDF into `c`, `width` CSS pixels wide (sharp on high-DPI screens). Returns its size in points and
// its page count, or null when `stillWanted` turned false meanwhile (the component went away).
export async function drawPdfPage(data: Uint8Array, c: HTMLCanvasElement, width: number, stillWanted: () => boolean = () => true, pageNo = 1): Promise<{ w: number; h: number; pages: number } | null> {
  const task = pdfjs.getDocument({ data: new Uint8Array(data) }) // copy: pdf.js takes ownership
  try {
    const doc = await task.promise
    const page = await doc.getPage(Math.min(pageNo, doc.numPages))
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: (width / base.width) * window.devicePixelRatio })
    if (!stillWanted()) return null
    c.width = viewport.width; c.height = viewport.height
    c.style.width = `${width}px`
    await page.render({ canvas: c, viewport }).promise
    return { w: base.width, h: base.height, pages: doc.numPages }
  } finally { task.destroy() }
}

interface Props {
  fullName: string
  path: string
  kind: Exclude<FileKind, 'text'>
  version: unknown                     // changes when files may have changed on disk: read again
  onStatus: (text: string) => void    // a line for the status area ("Copied …")
  onReplace: (path: string) => void   // overwrite it with the clipboard's image (asks first)
}

export default function FileViewer({ fullName, path, kind, version, onStatus, onReplace }: Props): React.JSX.Element {
  const [size, setSize] = useState<number | null>(null)
  const [url, setUrl] = useState<string | null>(null)          // image
  const [dims, setDims] = useState<string>('')                  // "1200 × 800 px" or "page 1 of 3"
  const [actual, setActual] = useState(false)                   // 100% instead of fit
  const [error, setError] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    let made: string | null = null
    setUrl(null); setDims(''); setError(null); setSize(null); setActual(false)
    window.api.editor.readBinary(fullName, path).then(async ({ size: n, data }) => {
      if (cancelled) return
      setSize(n)
      if (kind === 'binary') return
      if (!data) { setError('This file is too large to show here.'); return }
      if (kind === 'image') { made = imageUrl(path, data); setUrl(made); return }
      // a PDF figure: its first page, drawn to fit the width of the pane
      const c = canvas.current
      if (!c) return
      const r = await drawPdfPage(data, c, Math.max(200, (box.current?.clientWidth ?? 600) - 48), () => !cancelled)
      if (r) setDims(`${Math.round(r.w)} × ${Math.round(r.h)} pt${r.pages > 1 ? ` · page 1 of ${r.pages}` : ''}`)
    }).catch((e: Error) => { if (!cancelled) setError(`Couldn't open it: ${e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')}`) })
    return () => { cancelled = true; if (made) URL.revokeObjectURL(made) }
  }, [fullName, path, kind, version])

  async function copyFigure(): Promise<void> {
    try { await navigator.clipboard.writeText(figureBlock(path)); onStatus(`Copied a figure that includes ${path} — paste it into your .tex file`) }
    catch { onStatus("Couldn't copy to the clipboard") }
  }

  const btn: React.CSSProperties = { height: 20, padding: '0 8px', borderRadius: 4, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct2)', fontSize: 11, cursor: 'pointer' }
  const on: React.CSSProperties = { ...btn, borderColor: 'var(--ca)', color: 'var(--ca)' }
  // a checkerboard, so a transparent PNG shows where it is transparent
  const checker = 'repeating-conic-gradient(#d8d8d8 0% 25%, #f4f4f4 0% 50%) 50% / 16px 16px'

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 26, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '0 12px', borderBottom: '1px solid var(--cr)', background: 'var(--cp)', fontSize: 11.5, color: 'var(--cm)', whiteSpace: 'nowrap' }}>
        <span title={path} style={{ color: 'var(--ct)', fontFamily: "'JetBrains Mono', monospace", overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 80, flexShrink: 1 }}>{path}</span>
        {dims && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flexShrink: 2 }}>{dims}</span>}
        {size !== null && <span>{kb(size)}</span>}
        <span style={{ flex: 1 }} />
        {kind === 'image' && url && (
          <span style={{ display: 'flex', gap: 4 }}>
            <button onClick={() => setActual(false)} style={actual ? btn : on}>Fit</button>
            <button onClick={() => setActual(true)} style={actual ? on : btn}>100%</button>
          </span>
        )}
        {/\.(png|jpe?g)$/i.test(path) && (
          <button onClick={() => onReplace(path)} title="Overwrite this image with the one on the clipboard; its name, and so every reference to it, stays the same" style={btn}>Replace</button>
        )}
        {kind !== 'binary' && IMAGE_EXT.test(path) && (
          <button onClick={copyFigure} title="Copy a \begin{figure} … \includegraphics{…} block for this image, to paste into a .tex file" style={btn}>Copy LaTeX</button>
        )}
      </div>
      <div ref={box} className="gp-scroll" style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', padding: 24, background: 'var(--ce)' }}>
        {error ? <div style={{ margin: 'auto', fontSize: 12.5, color: 'var(--error)' }}>{error}</div>
          : kind === 'binary' ? (
            <div style={{ margin: 'auto', maxWidth: 380, fontSize: 12.5, color: 'var(--cm)', lineHeight: 1.6, textAlign: 'center' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ct)', marginBottom: 6 }}>This file can't be shown or edited here</div>
              It isn't text{/\.[A-Za-z0-9]+$/.test(path.slice(path.lastIndexOf('/') + 1)) ? ` (a .${path.split('.').pop()!.toLowerCase()} file)` : ''}, so Quillpass keeps it as it is. It is saved and shared with the paper like any other file.
              <div style={{ marginTop: 12 }}><button onClick={() => window.api.editor.openFolder(fullName)} style={{ ...btn, height: 26, padding: '0 12px', fontSize: 12 }}>Show the paper's folder</button></div>
            </div>
          ) : kind === 'image' ? (
            url && <img src={url} alt={path}
              onLoad={(e) => setDims(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} px`)}
              style={{ display: 'block', margin: 'auto', background: checker, boxShadow: '0 2px 12px rgba(0,0,0,.35)', ...(actual ? { flexShrink: 0 } : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }) }} />
          ) : (
            <canvas ref={canvas} style={{ display: 'block', margin: 'auto', flexShrink: 0, background: '#fff', boxShadow: '0 2px 12px rgba(0,0,0,.35)', maxWidth: '100%' }} />
          )}
      </div>
    </div>
  )
}
