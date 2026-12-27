import React, { useEffect, useRef, useState } from 'react'
// The legacy build: the default one needs newer JavaScript than Electron 35's Chromium has (it throws
// "toHex is not a function"), and the legacy build is PDF.js's own answer to that.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { fold, foldSource } from '../../../shared/textmap'
import { keyHint } from '../shortcutKeys'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const T = { cb: 'var(--cb)', cr: 'var(--cr)', cm: 'var(--cm)', ct: 'var(--ct)', ce: 'var(--ce)' }
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] // 1 = fit the pane's width

export interface PdfRect { x: number; y: number; w: number; h: number } // bp (1/72 in) from the page's top-left
export interface PdfPoint { page: number; x: number; y: number }         // 1-based page, bp from its top-left
export interface PdfSelection { text: string; collapsed: boolean; start: PdfPoint; end: PdfPoint; clicks: number } // collapsed = a plain click; clicks 2 = a double-click
export interface PdfMarker { id: string; num: number; page: number; rect: PdfRect; rects: PdfRect[]; text?: string; title?: string; active?: boolean } // a numbered comment marker
export interface SyncTarget {
  id: number; page: number                // 1-based page; a new id re-triggers the same spot
  rects: PdfRect[]                        // the typeset line(s) of the source line(s)
  text?: string                           // the editor's selected text: if found on those lines, highlight just its words
  persist?: boolean                       // keep the highlight until the target changes (a selection) instead of fading
  scroll?: 'always' | 'ifHidden'          // 'ifHidden' = only scroll when the highlight isn't already comfortably visible
}

interface Props {
  fullName: string
  version: number                       // bumped whenever a fresh PDF has been written; reloads without losing scroll or zoom
  figure?: string | null                // a figure file previewed on its own: show that PDF instead of the paper's
  figureTitle?: string                  // what the header calls it (Figure preview / Table preview)
  onAvailable?: (hasPdf: boolean) => void // whether a PDF is currently showing (the Editor offers "Open PDF" from it)
  onReverse?: (page: number, x: number, y: number) => void // double-click on a PDF with no text layer: 1-based page and bp position
  onAddComment?: (sel: PdfSelection) => void // right-click on selected PDF text → "Add comment"
  onPdfSelect?: (sel: PdfSelection) => void // a click or a text selection made on the PDF (when the pointer is released)
  onGoToCursor?: () => void             // header button: show the editor's cursor line in the PDF
  target?: SyncTarget | null            // scroll here and highlight (source → PDF)
  markers?: PdfMarker[]                 // numbered comment markers drawn at the end of their typeset line
  onMarkerClick?: (id: string) => void
}

// The invisible, selectable text over each page. These are the parts of PDF.js's own text-layer stylesheet that
// matter (it ships one, but with 3,500 lines of unrelated global rules); the layer's spans are positioned and scaled
// by PDF.js using --total-scale-factor, which each page wrapper sets.
const TEXT_CSS = `
.gp-text { position:absolute; inset:0; overflow:clip; line-height:1; text-size-adjust:none; forced-color-adjust:none;
  transform-origin:0 0; z-index:1; color-scheme:only light; --min-font-size:1;
  --text-scale-factor:calc(var(--total-scale-factor) * var(--min-font-size)); --min-font-size-inv:calc(1 / var(--min-font-size)); }
.gp-text :is(span, br) { color:transparent; position:absolute; white-space:pre; cursor:text; transform-origin:0% 0%; user-select:text; }
.gp-text > :not(.markedContent), .gp-text .markedContent span:not(.markedContent) { z-index:1; --font-height:0;
  font-size:calc(var(--text-scale-factor) * var(--font-height)); --scale-x:1; --rotate:0deg;
  transform:rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv)); }
.gp-text .markedContent { display:contents; }
.gp-text ::selection { background:rgba(80,140,255,.38); color:transparent; }
`
if (typeof document !== 'undefined' && !document.getElementById('gp-text-css')) {
  const style = document.createElement('style')
  style.id = 'gp-text-css'
  style.textContent = TEXT_CSS
  document.head.appendChild(style)
}

// Hiding the preview or leaving the paper unmounts this component; zoom and scroll position are kept here,
// per paper, for as long as the app runs (and the last zoom is the default for other papers, across restarts).
const memory = new Map<string, { zoom: number; page: number; frac: number }>()
const lastZoom = (): number => { try { return Number(window.localStorage.getItem('gp.previewZoom')) || 1 } catch { return 1 } }
const rememberZoom = (z: number): void => { try { window.localStorage.setItem('gp.previewZoom', String(z)) } catch { /* unavailable */ } }

// Which page is at the top of the pane and how far into it — stays right across zoom, since the
// 12px gaps between pages don't scale (a plain scrollTop ratio drifts).
function anchorOf(scroll: HTMLElement, holder: HTMLElement): { page: number; frac: number } {
  for (let i = 0; i < holder.children.length; i++) {
    const el = holder.children[i] as HTMLElement
    if (el.offsetTop + el.offsetHeight > scroll.scrollTop) {
      return { page: i, frac: el.offsetHeight ? (scroll.scrollTop - el.offsetTop) / el.offsetHeight : 0 }
    }
  }
  return { page: 0, frac: 0 }
}

// The rectangles (bp, relative to the page) of `text` — the editor's selection, as LaTeX — inside the page's text
// layer, looking only at text that sits on the given line rectangles. null if the layer isn't there yet or the words
// aren't found (the caller then keeps highlighting whole lines).
function preciseRects(el: HTMLElement, text: string, lines: PdfRect[]): PdfRect[] | null {
  const layer = el.querySelector('.gp-text')
  if (!layer) return null
  const bw = Number(el.dataset.bw)
  const bh = Number(el.dataset.bh)
  const box = el.getBoundingClientRect()
  const bands = lines.map((r) => ({
    l: box.left + (r.x / bw) * box.width, r: box.left + ((r.x + r.w) / bw) * box.width,
    t: box.top + (r.y / bh) * box.height, b: box.top + ((r.y + r.h) / bh) * box.height
  }))
  const nodes: { node: Text; start: number }[] = []
  let all = ''
  for (const span of Array.from(layer.querySelectorAll('span'))) {
    const node = span.firstChild
    if (!node || node.nodeType !== Node.TEXT_NODE) continue
    const r = span.getBoundingClientRect()
    const mid = r.top + r.height / 2
    if (!bands.some((b) => mid >= b.t - 2 && mid <= b.b + 2 && r.right >= b.l - 2 && r.left <= b.r + 2)) continue
    nodes.push({ node: node as Text, start: all.length })
    all += (node as Text).data
  }
  if (!nodes.length) return null
  const hay = fold(all)
  const needle = foldSource(text).s
  const at = needle ? hay.s.indexOf(needle) : -1
  if (at < 0) return null
  const where = (index: number): { node: Text; offset: number } => {
    let k = 0
    for (let i = 0; i < nodes.length; i++) if (nodes[i].start <= index) k = i
    return { node: nodes[k].node, offset: index - nodes[k].start }
  }
  const s = where(hay.map[at])
  const e = where(hay.map[at + needle.length - 1])
  const range = document.createRange()
  range.setStart(s.node, s.offset)
  range.setEnd(e.node, e.offset + 1)
  const out: PdfRect[] = []
  for (const r of Array.from(range.getClientRects())) {
    if (r.width < 1 || r.height < 1) continue
    out.push({ x: ((r.left - box.left) / box.width) * bw, y: ((r.top - box.top) / box.height) * bh, w: (r.width / box.width) * bw, h: (r.height / box.height) * bh })
  }
  return out.length ? out : null
}

// A page's wrapper element carries what its canvas needs; kept off React state on purpose — pages are
// rendered lazily and swapped in place so a refresh never flashes blank or jumps the scroll position.
type PageEl = HTMLDivElement & { __page?: PDFPageProxy }

export default function PdfPreview({ fullName, version, figure, figureTitle, onAvailable, onReverse, onPdfSelect, onAddComment, onGoToCursor, target, markers, onMarkerClick }: Props): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const docRef = useRef<PDFDocumentProxy | null>(null)
  const loadRef = useRef<PDFDocumentLoadingTask | null>(null) // destroying the task is what frees the document
  const genRef = useRef(0)                           // bumped on every relayout; renders from older ones are dropped
  const observerRef = useRef<IntersectionObserver | null>(null)
  const tasksRef = useRef(new Map<PageEl, RenderTask>())
  const [zoom, setZoom] = useState(() => memory.get(fullName)?.zoom ?? lastZoom())
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const [state, setState] = useState<'empty' | 'ready' | 'error'>('empty')
  const [error, setError] = useState('')
  const [pageInfo, setPageInfo] = useState({ current: 1, total: 0 })
  const [menu, setMenu] = useState<{ x: number; y: number; sel: PdfSelection } | null>(null) // right-click menu
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') close() }
    window.addEventListener('mousedown', close); window.addEventListener('keydown', esc); window.addEventListener('blur', close)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); window.removeEventListener('blur', close) }
  }, [menu])

  async function renderPage(el: PageEl): Promise<void> {
    const page = el.__page
    const gen = genRef.current
    if (!page || el.dataset.gen === String(gen)) return // gone, or already drawn for this layout
    const dpr = window.devicePixelRatio || 1
    const viewport = page.getViewport({ scale: Number(el.dataset.scale) * dpr })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    canvas.style.cssText = 'width:100%;height:100%;display:block'
    tasksRef.current.get(el)?.cancel()
    const task = page.render({ canvas, viewport })
    tasksRef.current.set(el, task)
    try { await task.promise } catch { return } // cancelled by a newer layout, or the document was replaced
    if (gen !== genRef.current) return
    // swap only once drawn — no blank flash on refresh; a sync highlight already on this page survives the swap
    el.replaceChildren(canvas, ...Array.from(el.querySelectorAll('.gp-hl, .gp-marker, .gp-chl')))
    el.dataset.gen = String(gen)
    addTextLayer(el, page, gen) // not awaited: the page is already visible, the text becomes selectable a moment later
  }

  // Selectable text over the canvas, so the PDF can be selected and copied from (and mapped to the source).
  async function addTextLayer(el: PageEl, page: PDFPageProxy, gen: number): Promise<void> {
    const scale = Number(el.dataset.scale)
    const viewport = page.getViewport({ scale })
    const layer = document.createElement('div')
    layer.className = 'gp-text'
    el.style.setProperty('--total-scale-factor', String(scale))
    el.style.setProperty('--scale-factor', String(scale))
    pdfjs.setLayerDimensions(layer, viewport)
    try {
      await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport }).render()
    } catch { return }
    if (gen !== genRef.current || el.dataset.gen !== String(gen)) return // a newer layout replaced this page meanwhile
    el.appendChild(layer)
    el.dataset.text = String(gen)
  }

  // Sizes one wrapper per page at the current zoom (reusing existing ones) and redraws what's on screen.
  async function layout(doc: PDFDocumentProxy): Promise<void> {
    const scroll = scrollRef.current
    const holder = pagesRef.current
    const observer = observerRef.current
    if (!scroll || !holder || !observer) return
    const gen = ++genRef.current
    // Keep the same spot across zoom/recompile; on a fresh mount, go back to where this paper was left.
    const hadPages = holder.children.length > 0
    const saved = memory.get(fullName)
    const from = hadPages ? anchorOf(scroll, holder) : saved ? { page: saved.page, frac: saved.frac } : null
    const anchorIndex = from?.page ?? 0
    const anchorFrac = from?.frac ?? 0
    const pages = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)))
    if (gen !== genRef.current) return

    const width = Math.max(160, scroll.clientWidth - 32) * zoomRef.current
    while (holder.children.length > pages.length) {
      const last = holder.lastElementChild as PageEl
      observer.unobserve(last); tasksRef.current.get(last)?.cancel(); last.remove()
    }
    while (holder.children.length < pages.length) {
      const el = document.createElement('div') as PageEl
      el.style.cssText = 'position:relative;background:#fff;margin:0 auto 12px;box-shadow:0 2px 12px rgba(0,0,0,.45)'
      holder.append(el)
      observer.observe(el)
    }
    pages.forEach((page, i) => {
      const el = holder.children[i] as PageEl
      const base = page.getViewport({ scale: 1 })
      const scale = width / base.width
      el.__page = page
      el.dataset.bw = String(base.width)   // the page's size in bp: what SyncTeX coordinates are measured in
      el.dataset.bh = String(base.height)
      el.dataset.scale = String(scale)
      el.style.width = `${width}px`
      el.style.height = `${base.height * scale}px`
      delete el.dataset.gen // content is stale until redrawn
      observer.unobserve(el); observer.observe(el) // re-fires the callback for pages currently on screen
    })
    const anchor = holder.children[Math.min(anchorIndex, pages.length - 1)] as HTMLElement | undefined
    if (anchor && from) scroll.scrollTop = anchor.offsetTop + anchorFrac * anchor.offsetHeight
    setPageInfo((p) => ({ ...p, total: pages.length }))
  }

  // one observer for the pane's lifetime: draw a page when it's near the viewport
  useEffect(() => {
    observerRef.current = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) renderPage(e.target as PageEl)
    }, { root: scrollRef.current, rootMargin: '800px 0px' })
    const tasks = tasksRef.current
    return () => {
      observerRef.current?.disconnect()
      tasks.forEach((t) => t.cancel())
      loadRef.current?.destroy()
      loadRef.current = null
      docRef.current = null
    }
  }, [])

  // (re)load the PDF whenever a new one is available
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const bytes = await window.api.compile.readPdf(fullName, !!figure)
        if (cancelled) return
        if (!bytes) { setState('empty'); return }
        const loading = pdfjs.getDocument({ data: new Uint8Array(bytes) }) // copy: pdf.js takes ownership of what it's given
        const doc = await loading.promise
        if (cancelled) { loading.destroy(); return }
        const old = loadRef.current
        loadRef.current = loading
        docRef.current = doc
        await layout(doc)
        setState('ready'); setError('')
        old?.destroy()
      } catch (e) {
        if (!cancelled) { setState('error'); setError((e as Error).message) }
      }
    })()
    return () => { cancelled = true }
  }, [fullName, version, figure])

  // zoom changes and pane resizes re-fit the pages
  useEffect(() => {
    rememberZoom(zoom)
    const m = memory.get(fullName)
    if (m) m.zoom = zoom
    if (docRef.current) layout(docRef.current)
  }, [zoom])
  useEffect(() => { onAvailable?.(state === 'ready') }, [state])
  useEffect(() => {
    const scroll = scrollRef.current
    if (!scroll) return
    let width = scroll.clientWidth
    let timer: ReturnType<typeof setTimeout> | null = null
    const ro = new ResizeObserver(() => {
      if (Math.abs(scroll.clientWidth - width) < 4) return
      width = scroll.clientWidth
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => { if (docRef.current) layout(docRef.current) }, 150)
    })
    ro.observe(scroll)
    return () => { ro.disconnect(); if (timer) clearTimeout(timer) }
  }, [])

  // "Page X of N" follows what's in the middle of the pane
  function onScroll(): void {
    const scroll = scrollRef.current
    const holder = pagesRef.current
    if (!scroll || !holder) return
    if (holder.children.length) memory.set(fullName, { zoom: zoomRef.current, ...anchorOf(scroll, holder) })
    const mid = scroll.getBoundingClientRect().top + scroll.clientHeight / 2
    let current = 1
    Array.from(holder.children).forEach((el, i) => { if (el.getBoundingClientRect().top <= mid) current = i + 1 })
    setPageInfo((p) => (p.current === current ? p : { ...p, current }))
  }

  // A point under the pointer → its page and position in bp (null if it isn't over a page).
  function bpAt(clientX: number, clientY: number): PdfPoint | null {
    const holder = pagesRef.current
    if (!holder) return null
    const el = document.elementsFromPoint(clientX, clientY)
      .map((n) => (n as HTMLElement).closest?.('[data-bw]') as HTMLElement | null)
      .find((n) => n && holder.contains(n))
    if (!el) return null
    const box = el.getBoundingClientRect()
    return {
      page: Array.from(holder.children).indexOf(el) + 1,
      x: ((clientX - box.left) / box.width) * Number(el.dataset.bw),
      y: ((clientY - box.top) / box.height) * Number(el.dataset.bh)
    }
  }

  // Report a click or a finished text selection. The pointer can be released anywhere (a drag that ends outside the
  // pane), so the release is caught on the window.
  function onMouseDown(e: React.MouseEvent): void {
    if (e.button !== 0 || !onPdfSelect) return
    const up = (ev: MouseEvent): void => {
      const sel = window.getSelection()
      const holder = pagesRef.current
      if (!holder) return
      if (!sel || sel.isCollapsed || !sel.rangeCount) {
        const p = bpAt(ev.clientX, ev.clientY)
        if (p) onPdfSelect({ text: '', collapsed: true, start: p, end: p, clicks: ev.detail })
        return
      }
      const s = selectedText(ev.detail)
      if (s) onPdfSelect(s)
    }
    window.addEventListener('mouseup', up, { once: true })
  }

  // The text currently selected in the pages, with where it starts and ends on the PDF (null if there is none).
  function selectedText(clicks: number): PdfSelection | null {
    const sel = window.getSelection()
    const holder = pagesRef.current
    if (!holder || !sel || sel.isCollapsed || !sel.rangeCount) return null
    if (!holder.contains(sel.anchorNode) || !holder.contains(sel.focusNode)) return null
    const rects = Array.from(sel.getRangeAt(0).getClientRects()).filter((r) => r.width > 1 && r.height > 1)
    if (!rects.length) return null
    const first = rects[0]
    const last = rects[rects.length - 1]
    const start = bpAt(first.left + 1, first.top + first.height / 2)
    const end = bpAt(last.right - 1, last.top + last.height / 2)
    return start && end ? { text: sel.toString(), collapsed: false, start, end, clicks } : null
  }

  function onContextMenu(e: React.MouseEvent): void {
    const s = onAddComment ? selectedText(1) : null
    if (!s) return
    e.preventDefault()
    setMenu({ x: e.clientX, y: e.clientY, sel: s })
  }

  // Fallback for a page whose text layer isn't there (yet): a double-click still maps to the source.
  function onDoubleClick(e: React.MouseEvent): void {
    if (!onReverse || window.getSelection()?.toString()) return // with a text layer the selection path handles it
    const p = bpAt(e.clientX, e.clientY)
    if (p) onReverse(p.page, p.x, p.y)
  }

  // Numbered comment markers at the end of their line, in the page margin. Positions are percentages of the page, so
  // they follow zoom and resizes; a page being redrawn keeps them (see renderPage).
  useEffect(() => {
    const holder = pagesRef.current
    if (!holder || state !== 'ready') return
    const made: HTMLElement[] = []
    const timers: ReturnType<typeof setTimeout>[] = []
    for (const m of markers ?? []) {
      const el = holder.children[m.page - 1] as HTMLElement | undefined
      if (!el) continue
      const bw = Number(el.dataset.bw)
      const bh = Number(el.dataset.bh)
      // the commented text stays highlighted until the comment is resolved: the typeset line at once, narrowed to the
      // commented words when the page's text layer exists (it renders lazily, so keep trying)
      let boxes: HTMLElement[] = []
      const draw = (rects: PdfRect[], pad: number): void => {
        boxes.forEach((b) => b.remove())
        boxes = rects.map((r) => {
          const h = document.createElement('div')
          h.className = 'gp-chl'
          h.style.cssText = `position:absolute;left:${((r.x - pad) / bw) * 100}%;top:${((r.y - pad / 2) / bh) * 100}%;width:${((r.w + 2 * pad) / bw) * 100}%;height:${((r.h + pad) / bh) * 100}%;background:rgba(232,168,58,${m.active ? '.4' : '.22'});${m.active ? 'outline:1px solid rgba(232,168,58,.9);' : ''}border-radius:2px;pointer-events:none;z-index:2`
          el.appendChild(h)
          made.push(h)
          return h
        })
      }
      draw(m.rects, 2)
      if (m.text) {
        const tryPrecise = (attempt: number): void => {
          const rects = preciseRects(el, m.text as string, m.rects)
          if (rects) draw(rects, 1)
          else if (attempt < 30) timers.push(setTimeout(() => tryPrecise(attempt + 1), 500))
        }
        timers.push(setTimeout(() => tryPrecise(0), 150))
      }
      const d = document.createElement('div')
      d.className = 'gp-marker'
      d.title = m.title ?? ''
      d.textContent = String(m.num)
      d.style.cssText = `position:absolute;left:calc(${((m.rect.x + m.rect.w) / bw) * 100}% + 4px);top:calc(${(m.rect.y / bh) * 100}% - 3px);width:17px;height:17px;border-radius:50%;background:${m.active ? '#fff' : 'var(--ca)'};color:var(--pt);font:700 10.5px/17px sans-serif;text-align:center;cursor:pointer;z-index:3;box-shadow:0 1px 4px rgba(0,0,0,.4);${m.active ? 'outline:2px solid var(--ca);' : ''}`
      d.addEventListener('mousedown', (e) => e.stopPropagation()) // a click on a marker is not the start of a text selection
      d.addEventListener('click', (e) => { e.stopPropagation(); onMarkerClick?.(m.id) })
      el.appendChild(d)
      made.push(d)
    }
    return () => { timers.forEach(clearTimeout); made.forEach((d) => d.remove()) }
  }, [markers, state, version, zoom])

  // source → PDF: bring the target into view and highlight it — over just the selected words when they can be found
  // in the page's text layer, otherwise over the whole typeset line(s).
  useEffect(() => {
    const holder = pagesRef.current
    const scroll = scrollRef.current
    if (!target || state !== 'ready' || !holder || !scroll || !target.rects.length) return
    const el = holder.children[target.page - 1] as HTMLElement | undefined
    if (!el) return
    const bw = Number(el.dataset.bw)
    const bh = Number(el.dataset.bh)
    const timers: ReturnType<typeof setTimeout>[] = []
    let boxes: HTMLElement[] = []
    const draw = (rects: PdfRect[], pad: number): void => {
      boxes.forEach((b) => b.remove())
      boxes = rects.map((r) => {
        const d = document.createElement('div')
        d.className = 'gp-hl'
        d.style.cssText = `position:absolute;left:${((r.x - pad) / bw) * 100}%;top:${((r.y - pad / 2) / bh) * 100}%;width:${((r.w + 2 * pad) / bw) * 100}%;height:${((r.h + pad) / bh) * 100}%;background:rgba(232,168,58,.32);outline:1px solid rgba(232,168,58,.85);border-radius:2px;pointer-events:none;transition:opacity .6s;z-index:2`
        el.appendChild(d)
        return d
      })
    }

    const first = target.rects[0]
    const top = el.offsetTop + (first.y / bh) * el.offsetHeight
    const bottom = top + (first.h / bh) * el.offsetHeight
    const hidden = top < scroll.scrollTop + 24 || bottom > scroll.scrollTop + scroll.clientHeight - 24
    if (target.scroll !== 'ifHidden' || hidden) scroll.scrollTo({ top: top - scroll.clientHeight / 3, behavior: 'smooth' })

    holder.querySelectorAll('.gp-hl').forEach((n) => n.remove())
    draw(target.rects, 2)
    if (target.text) { // refine to the selected words once the page's text layer exists (it may still be rendering after a scroll)
      const tryPrecise = (attempt: number): void => {
        const rects = preciseRects(el, target.text as string, target.rects)
        if (rects) draw(rects, 1)
        else if (attempt < 5) timers.push(setTimeout(() => tryPrecise(attempt + 1), 350))
      }
      timers.push(setTimeout(() => tryPrecise(0), 120))
    }
    if (!target.persist) {
      timers.push(setTimeout(() => boxes.forEach((b) => { b.style.opacity = '0' }), 1700))
      timers.push(setTimeout(() => boxes.forEach((b) => b.remove()), 2400))
    }
    return () => { timers.forEach(clearTimeout); boxes.forEach((b) => b.remove()) }
  }, [target, state])

  const step = (dir: 1 | -1): void => {
    const i = ZOOM_STEPS.findIndex((z) => z >= zoom - 1e-6)
    setZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, (i < 0 ? ZOOM_STEPS.length - 1 : i) + dir))])
  }
  // Ctrl + wheel (or a trackpad pinch, which arrives the same way) steps the zoom; at most one step per 120 ms
  const stepRef = useRef(step); stepRef.current = step
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    let last = 0
    const wheel = (e: WheelEvent): void => {
      if (!e.ctrlKey) return
      e.preventDefault()
      if (Date.now() - last < 120) return
      last = Date.now()
      stepRef.current(e.deltaY < 0 ? 1 : -1)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [state]) // the scroller may appear only once a PDF is there
  const iconBtn: React.CSSProperties = {
    width: 24, height: 24, borderRadius: 5, border: 'none', background: 'transparent', color: T.cm,
    cursor: 'pointer', fontSize: 15, lineHeight: 1, padding: 0
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: T.ce, minWidth: 0 }}>
      <div style={{
        height: 34, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px',
        borderBottom: `1px solid ${T.cr}`, fontSize: 12, color: T.cm
      }}>
        <span style={{ color: T.ct }}>{figure ? (figureTitle ?? 'Figure preview') : 'Preview'}</span>
        {figure && <span title={`${figure} on its own, with the paper's preamble`} style={{ color: 'var(--ca)', fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{figure.slice(figure.lastIndexOf('/') + 1)}</span>}
        <span style={{ flex: 1 }}>{state === 'ready' && pageInfo.total ? `Page ${pageInfo.current} of ${pageInfo.total}` : ''}</span>
        <button onClick={onGoToCursor} disabled={state !== 'ready' || !onGoToCursor} title="Show the editor's cursor line in the PDF (double-click the PDF to go the other way)" style={{ ...iconBtn, width: 'auto', padding: '0 7px', fontSize: 11, border: `1px solid ${T.cr}` }}>Go to cursor</button>
        <button onClick={() => step(-1)} disabled={state !== 'ready'} title="Zoom out" style={iconBtn}>−</button>
        <button onClick={() => setZoom(1)} disabled={state !== 'ready'} title="Fit to width" style={{ ...iconBtn, width: 44, fontSize: 11 }}>{Math.round(zoom * 100)}%</button>
        <button onClick={() => step(1)} disabled={state !== 'ready'} title="Zoom in" style={iconBtn}>+</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column' }}>
      <div ref={scrollRef} onScroll={onScroll} style={{ flex: 1, overflow: 'auto', scrollbarGutter: 'stable', padding: '16px 16px 4px', position: 'relative' }}>
        <div ref={pagesRef} onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu} />
        {menu && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            style={{ position: 'fixed', left: menu.x, top: menu.y, zIndex: 20, background: 'var(--sel)', border: '1px solid var(--border2)', borderRadius: 6, boxShadow: '0 6px 20px rgba(0,0,0,.45)', padding: 4 }}
          >
            <button
              onClick={() => { const s = menu.sel; setMenu(null); onAddComment?.(s) }}
              style={{ display: 'block', background: 'none', border: 'none', color: 'var(--ct)', font: '13px sans-serif', padding: '6px 14px', cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              Add comment
            </button>
          </div>
        )}
      </div>
      {state !== 'ready' && (
        // Over the stale PDF (if one is still showing) a grey shade, then the message above it: this preview is not of the
        // selected file. Pointer events pass through, so the old pages can still be scrolled and zoomed.
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
          {(pagesRef.current?.children.length ?? 0) > 0 && <div style={{ position: 'absolute', inset: 0, background: 'rgba(58, 66, 80, 0.72)' }} />}
          <div style={{ position: 'relative', fontSize: 13, color: 'var(--ct)', lineHeight: 1.6, fontWeight: 500, textShadow: '0 1px 6px rgba(0,0,0,.6)' }}>
            {state === 'error' ? `Couldn't show the PDF: ${error}` : `No preview yet — press ${keyHint('compile', 'Compile')} to compile.`}
          </div>
        </div>
      )}
      </div>
    </div>
  )
}
