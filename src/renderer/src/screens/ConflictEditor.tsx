import React, { useEffect, useRef, useState } from 'react'
import { useTheme } from '../theme'
import { EDITOR_FONT } from '../fonts'
import MonacoEditor from '@monaco-editor/react'
import type { OnMount } from '@monaco-editor/react'
import { findBlocks, pickLines } from '../../../shared/conflicts'

// The "editor" way of resolving a merge, like Git in VS Code: each file opens as text with its conflicts marked
// (yours in green, GitHub's in blue) and an "Accept Current / Accept Incoming / Accept Both" row above every
// conflict. The text is also freely editable, so any mix of lines can be kept by hand.

const CSS = `
.gp-cf-ours { background: rgba(46,201,122,.16); }
.gp-cf-theirs { background: rgba(74,134,176,.24); }
.gp-cf-marker { background: rgba(255,255,255,.07); color: var(--ct2) !important; }
.gp-cf-zone { position: absolute; right: 0; box-sizing: border-box; z-index: 5; display: flex; align-items: center; gap: 4px; height: 22px; padding-left: 8px; font: 11.5px sans-serif; color: var(--ct2); }
.gp-cf-zone button { background: none; border: none; color: var(--ca); font: inherit; cursor: pointer; padding: 0 4px; }
.gp-cf-zone button:hover { text-decoration: underline; }
`
if (typeof document !== 'undefined' && !document.getElementById('gp-cf-css')) {
  const style = document.createElement('style')
  style.id = 'gp-cf-css'
  style.textContent = CSS
  document.head.appendChild(style)
}

interface Props {
  files: string[]
  texts: Record<string, string>
  onText: (path: string, text: string) => void
}

export default function ConflictEditor({ files, texts, onText }: Props): React.JSX.Element {
  const monacoTheme = useTheme().monaco
  const [active, setActive] = useState(files[0])
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null)
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null)
  const decoRef = useRef<string[]>([])
  const zonesRef = useRef<string[]>([])
  const widgetsRef = useRef<{ getId(): string; getDomNode(): HTMLElement; getPosition(): null }[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function accept(startLine: number, which: 'ours' | 'theirs' | 'both'): void {
    const ed = editorRef.current
    const model = ed?.getModel()
    const monaco = monacoRef.current
    if (!ed || !model || !monaco) return
    const b = findBlocks(model.getValue()).find((x) => x.start === startLine)
    if (!b) return
    const chosen = pickLines(model.getLinesContent(), b, which)
    const last = model.getLineCount()
    let range: InstanceType<typeof monaco.Range>
    let text = chosen.join(model.getEOL())
    if (chosen.length) range = new monaco.Range(b.start, 1, b.end, model.getLineMaxColumn(b.end))
    else if (b.end < last) range = new monaco.Range(b.start, 1, b.end + 1, 1) // drop the whole lines including the break
    else if (b.start > 1) range = new monaco.Range(b.start - 1, model.getLineMaxColumn(b.start - 1), b.end, model.getLineMaxColumn(b.end))
    else range = new monaco.Range(1, 1, b.end, model.getLineMaxColumn(b.end))
    if (!chosen.length) text = ''
    ed.executeEdits('conflict', [{ range, text }])
  }

  // Colour the two sides and put the Accept row above each conflict; redone after every edit.
  function refresh(): void {
    const ed = editorRef.current
    const model = ed?.getModel()
    const monaco = monacoRef.current
    if (!ed || !model || !monaco) return
    const blocks = findBlocks(model.getValue())
    const decorations: Parameters<typeof ed.deltaDecorations>[1] = []
    for (const b of blocks) {
      decorations.push({ range: new monaco.Range(b.start, 1, b.start, 1), options: { isWholeLine: true, className: 'gp-cf-marker' } })
      if (b.mid - 1 > b.start) decorations.push({ range: new monaco.Range(b.start + 1, 1, b.mid - 1, 1), options: { isWholeLine: true, className: 'gp-cf-ours' } })
      decorations.push({ range: new monaco.Range(b.mid, 1, b.mid, 1), options: { isWholeLine: true, className: 'gp-cf-marker' } })
      if (b.end - 1 > b.mid) decorations.push({ range: new monaco.Range(b.mid + 1, 1, b.end - 1, 1), options: { isWholeLine: true, className: 'gp-cf-theirs' } })
      decorations.push({ range: new monaco.Range(b.end, 1, b.end, 1), options: { isWholeLine: true, className: 'gp-cf-marker' } })
    }
    decoRef.current = ed.deltaDecorations(decoRef.current, decorations)
    // The Accept rows are overlay widgets (they sit above the text layer, so they can be clicked) kept at the top of
    // an empty view zone that reserves their space.
    widgetsRef.current.forEach((w) => ed.removeOverlayWidget(w))
    widgetsRef.current = []
    ed.changeViewZones((acc) => {
      zonesRef.current.forEach((id) => acc.removeZone(id))
      zonesRef.current = blocks.map((b, i) => {
        const node = document.createElement('div')
        node.className = 'gp-cf-zone'
        const link = (label: string, which: 'ours' | 'theirs' | 'both'): void => {
          const a = document.createElement('button')
          a.textContent = label
          a.onmousedown = (e) => e.preventDefault()
          a.onclick = () => accept(b.start, which)
          node.append(a)
        }
        link('Accept Current (yours)', 'ours')
        node.append('|')
        link('Accept Incoming (GitHub)', 'theirs')
        node.append('|')
        link('Accept Both', 'both')
        const widget = { getId: () => `gp.cf.${i}`, getDomNode: () => node, getPosition: () => null }
        widgetsRef.current.push(widget)
        ed.addOverlayWidget(widget)
        return acc.addZone({ afterLineNumber: b.start - 1, heightInPx: 22, domNode: document.createElement('div'), onDomNodeTop: (top) => { node.style.top = `${top}px`; node.style.left = `${ed.getLayoutInfo().contentLeft}px` } })
      })
    })
  }

  const onMount: OnMount = (ed, monaco) => {
    editorRef.current = ed
    monacoRef.current = monaco
    ed.onDidChangeModelContent(() => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(refresh, 40)
    })
    refresh()
    const first = findBlocks(ed.getValue())[0]
    if (first) ed.revealLineInCenter(first.start)
  }

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  function nextConflict(): void {
    const ed = editorRef.current
    if (!ed) return
    const blocks = findBlocks(ed.getValue())
    if (!blocks.length) return
    const at = ed.getPosition()?.lineNumber ?? 0
    const b = blocks.find((x) => x.start > at) ?? blocks[0]
    ed.revealLineInCenter(b.start)
    ed.setPosition({ lineNumber: b.start, column: 1 })
    ed.focus()
  }

  const left = findBlocks(texts[active] ?? '').length
  const btn: React.CSSProperties = { height: 24, padding: '0 10px', borderRadius: 6, fontSize: 12, cursor: 'pointer', border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct)', fontFamily: 'inherit' }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 12, color: 'var(--cm)' }}>
        {files.map((f) => {
          const n = findBlocks(texts[f] ?? '').length
          return (
            <button key={f} onClick={() => setActive(f)} style={{ ...btn, border: 'none', background: f === active ? 'var(--sel)' : 'transparent', color: f === active ? 'var(--ct)' : 'var(--cm)' }}>
              {f}{n ? ` (${n})` : ' ✓'}
            </button>
          )
        })}
        <span style={{ flex: 1 }} />
        <span>{left ? `${left} conflict${left === 1 ? '' : 's'} left in this file` : 'No conflicts left in this file'}</span>
        <button onClick={nextConflict} disabled={!left} style={{ ...btn, opacity: left ? 1 : 0.5 }}>Next conflict</button>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <MonacoEditor
          key={active}
          path={`conflict:${active}`}
          language="plaintext"
          theme={monacoTheme}
          value={texts[active] ?? ''}
          onChange={(v) => onText(active, v ?? '')}
          onMount={onMount}
          options={{ minimap: { enabled: false }, fontFamily: EDITOR_FONT, fontSize: 13, wordWrap: 'on', wrappingIndent: 'same', scrollBeyondLastLine: false }}
        />
      </div>
    </div>
  )
}
