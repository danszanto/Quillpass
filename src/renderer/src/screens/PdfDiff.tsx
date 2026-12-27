import React, { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { PageMark } from '../../../shared/types'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

// The Diff pane's PDF view: the paper as typeset at both points, older on the left. Both PDFs are built by the main
// process (a LaTeX run per revision, kept afterwards), so the first look takes a while. The typeset lines that came from
// changed source lines are tinted: red on the older side (changed or removed), green on the newer (changed or added).

const T = { cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)', cm: 'var(--cm)', ct: 'var(--ct)', error: 'var(--error)' }
const MAX_PAGES = 60 // ponytail: a longer paper shows its first 60 pages; render on scroll if that ever bites
const ZOOMS = [0.6, 0.8, 1, 1.25, 1.6]
const BASE_WIDTH = 760 // CSS px at zoom 1

interface Page { n: number; older: HTMLCanvasElement; newer: HTMLCanvasElement }
const RED = 'rgba(220,50,50,.28)', GREEN = 'rgba(30,160,70,.28)'
const bpWidth = (c: HTMLCanvasElement): number => Number(c.dataset.bp) || 595 // the page's width in bp, kept on the canvas by paint()

async function load(fullName: string, rev: string): Promise<{ doc: PDFDocumentProxy | null; why: string }> {
  const r = await window.api.history.revisionPdf(fullName, rev)
  if (!r.pdf) return { doc: null, why: r.messages[0] ?? 'it did not build' }
  return { doc: await pdfjs.getDocument({ data: new Uint8Array(r.pdf) }).promise, why: '' }
}

async function paint(doc: PDFDocumentProxy | null, n: number, width: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  if (!doc || n > doc.numPages) { canvas.width = width; canvas.height = Math.round(width * 1.414); return blank(canvas) }
  const page = await doc.getPage(n)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: width / base.width })
  canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height)
  canvas.dataset.bp = String(base.width)
  blank(canvas)
  await page.render({ canvas, viewport }).promise
  return canvas
}

function blank(c: HTMLCanvasElement): HTMLCanvasElement {
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  return c
}

function Shown({ canvas, width, marks, color }: { canvas: HTMLCanvasElement; width: number; marks: PageMark[]; color: string }): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el) return
    canvas.style.cssText = `width:${width}px;height:auto;display:block`
    el.replaceChildren(canvas)
  }, [canvas, width])
  const k = width / bpWidth(canvas)
  return (
    <div style={{ position: 'relative', boxShadow: '0 1px 6px rgba(0,0,0,.35)', lineHeight: 0 }}>
      <div ref={host} />
      {marks.map((m, i) => <div key={i} data-mark style={{ position: 'absolute', left: m.rect.x * k - 2, top: m.rect.y * k - 1, width: m.rect.w * k + 4, height: m.rect.h * k + 2, background: color, borderRadius: 2, pointerEvents: 'none' }} />)}
    </div>
  )
}

interface Props { fullName: string; from: string | null; to: string }

export default function PdfDiff({ fullName, from, to }: Props): React.JSX.Element {
  const [zoom, setZoom] = useState(2)
  const [docs, setDocs] = useState<{ older: PDFDocumentProxy; newer: PDFDocumentProxy } | null>(null)
  const [step, setStep] = useState('')   // what is happening now ("" = nothing)
  const [problem, setProblem] = useState('')
  const [pages, setPages] = useState<Page[]>([])
  const [marks, setMarks] = useState<{ older: PageMark[]; newer: PageMark[] } | null>(null)
  const [show, setShow] = useState(true)
  const width = Math.round(BASE_WIDTH * ZOOMS[zoom])

  // build (or fetch) the two PDFs
  useEffect(() => {
    let dead = false
    setDocs(null); setPages([]); setMarks(null); setProblem('')
    if (!from) { setProblem('The start of the paper has nothing to build: pick a saved version on the older side.'); return }
    ;(async () => {
      setStep('Building the older version…')
      const a = await load(fullName, from)
      if (dead) return
      if (!a.doc) { setStep(''); setProblem(`The older version did not build: ${a.why}`); return }
      setStep(to === 'working' ? 'Building your unsaved version…' : 'Building the newer version…')
      const b = await load(fullName, to)
      if (dead) return
      setStep('')
      if (!b.doc) { setProblem(`The newer version did not build: ${b.why}`); return }
      setDocs({ older: a.doc, newer: b.doc })
      window.api.history.diffMarks(fullName, from, to).then((m) => { if (!dead) setMarks(m) }).catch(() => { if (!dead) setMarks({ older: [], newer: [] }) })
    })().catch((e) => { if (!dead) { setStep(''); setProblem(String(e?.message ?? e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')) } })
    return () => { dead = true }
  }, [fullName, from, to])

  // Ctrl + wheel (or a pinch) zooms, one step per 120 ms
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let last = 0
    const wheel = (e: WheelEvent): void => {
      if (!e.ctrlKey) return
      e.preventDefault()
      if (Date.now() - last < 120) return
      last = Date.now()
      setZoom((z) => Math.min(ZOOMS.length - 1, Math.max(0, z + (e.deltaY < 0 ? 1 : -1))))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  // draw the pages (again when the zoom changes)
  useEffect(() => {
    if (!docs) return
    let dead = false
    const dpr = window.devicePixelRatio || 1
    setPages([])
    ;(async () => {
      const count = Math.min(MAX_PAGES, Math.max(docs.older.numPages, docs.newer.numPages))
      const acc: Page[] = []
      for (let n = 1; n <= count && !dead; n++) {
        const [older, newer] = await Promise.all([paint(docs.older, n, width * dpr), paint(docs.newer, n, width * dpr)])
        acc.push({ n, older, newer })
        if (!dead) setPages([...acc])
      }
    })().catch((e) => { if (!dead) setProblem(String(e?.message ?? e)) })
    return () => { dead = true }
  }, [docs, width])

  const btn: React.CSSProperties = { height: 24, padding: '0 10px', borderRadius: 6, fontSize: 12, cursor: 'pointer', border: 'none', background: 'transparent', color: T.cm, fontFamily: 'inherit' }
  const swatch = (c: string, label: string): React.JSX.Element => (
    <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: T.cm }}>
      <span style={{ width: 12, height: 12, borderRadius: 3, background: c }} />{label}
    </span>
  )
  const total = docs ? Math.max(docs.older.numPages, docs.newer.numPages) : 0

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <div style={{ minHeight: 34, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '4px 14px', borderBottom: `1px solid ${T.cr}`, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, color: T.cm }}>Older on the left, newer on the right</span>
        <button onClick={() => setShow(!show)} aria-pressed={show} title="Tint the typeset lines whose source changed" style={{ ...btn, border: `1px solid ${T.cr}`, background: show ? 'var(--sel)' : 'transparent', color: show ? T.ct : T.cm }}>Highlight changes</button>
        {show && marks && <>{swatch('rgb(220,50,50)', 'changed or removed')}{swatch('rgb(30,160,70)', 'changed or added')}</>}
        {show && !marks && docs && <span style={{ fontSize: 12, color: T.cm }}>Finding the changes…</span>}
        <span style={{ flex: 1 }} />
        {total > 0 && <span style={{ fontSize: 12, color: T.cm }}>{pages.length < Math.min(total, MAX_PAGES) ? `Drawing page ${pages.length + 1} of ${Math.min(total, MAX_PAGES)}…` : `${total} page${total === 1 ? '' : 's'}${total > MAX_PAGES ? ` (first ${MAX_PAGES} shown)` : ''}`}</span>}
        <button aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)} style={btn}>−</button>
        <span style={{ fontSize: 12, color: T.cm, width: 38, textAlign: 'center' }}>{Math.round(ZOOMS[zoom] * 100)}%</span>
        <button aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)} style={btn}>+</button>
      </div>
      <div ref={scroller} style={{ flex: 1, minHeight: 0, overflow: 'auto', background: T.cs, padding: 16 }}>
        {step && <div style={{ color: T.cm, fontSize: 13, padding: 8 }}>{step} <span style={{ opacity: 0.7 }}>(LaTeX runs once per version, then it is kept.)</span></div>}
        {problem && <div style={{ color: T.error, fontSize: 13, padding: 8, lineHeight: 1.5 }}>{problem}</div>}
        {pages.map((p) => (
          <div key={p.n} style={{ marginBottom: 18, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontSize: 11, color: T.cm, marginBottom: 4 }}>Page {p.n}</div>
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <Shown canvas={p.older} width={Math.round(width * 0.6)} color={RED} marks={show && marks ? marks.older.filter((m) => m.page === p.n) : []} />
              <Shown canvas={p.newer} width={Math.round(width * 0.6)} color={GREEN} marks={show && marks ? marks.newer.filter((m) => m.page === p.n) : []} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
