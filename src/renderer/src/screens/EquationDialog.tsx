import React, { useMemo, useRef, useState } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { previewMath } from '../../../shared/latex'
import { isShortcut, keyFor } from '../shortcutKeys'

// Insert / Modify equation: the LaTeX on top, a live preview under it (KaTeX, so it shows as you type without compiling;
// the PDF is still LaTeX's own rendering), and buttons that insert the common pieces. ✓ puts it in the document.
interface Props {
  initial: string
  initialDisplay: boolean
  env?: string             // the environment of the equation being modified
  modify: boolean          // an existing equation: only its body changes, its delimiters stay as they are
  onDone: (body: string, display: boolean) => void
  onCancel: () => void
}

// "#" is where the cursor (or the selected text) goes
const PIECES: [label: string, snippet: string][] = [
  [String.raw`\frac{a}{b}`, String.raw`\frac{#}{}`], ['x^{n}', '^{#}'], ['x_{i}', '_{#}'], [String.raw`\sqrt{x}`, String.raw`\sqrt{#}`],
  [String.raw`\sum_{i=1}^{n}`, String.raw`\sum_{i=1}^{n} #`], [String.raw`\int_a^b`, String.raw`\int_{a}^{b} # \,dx`], [String.raw`\lim_{x\to 0}`, String.raw`\lim_{x \to 0} #`],
  [String.raw`\left( x \right)`, String.raw`\left( # \right)`], [String.raw`\begin{pmatrix} a&b\\c&d \end{pmatrix}`, String.raw`\begin{pmatrix} # & b \\ c & d \end{pmatrix}`],
  [String.raw`\alpha`, String.raw`\alpha`], [String.raw`\beta`, String.raw`\beta`], [String.raw`\pi`, String.raw`\pi`], [String.raw`\infty`, String.raw`\infty`],
  [String.raw`\leq`, String.raw`\leq `], [String.raw`\neq`, String.raw`\neq `], [String.raw`\approx`, String.raw`\approx `], [String.raw`\cdot`, String.raw`\cdot `],
  [String.raw`\mathbf{x}`, String.raw`\mathbf{#}`], [String.raw`\mathrm{x}`, String.raw`\mathrm{#}`], [String.raw`\text{ab}`, String.raw`\text{#}`]
]

const render = (tex: string, display: boolean): string => katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore' })

export default function EquationDialog({ initial, initialDisplay, env, modify, onDone, onCancel }: Props): React.JSX.Element {
  const [tex, setTex] = useState(initial)
  const [display, setDisplay] = useState(initialDisplay)
  const box = useRef<HTMLTextAreaElement>(null)
  const preview = useMemo(() => render(previewMath(tex, env) || String.raw`\text{\color{gray}Type an equation above}`, display), [tex, env, display])
  const labels = useMemo(() => PIECES.map(([l]) => render(l, false)), [])

  function insert(snippet: string): void {
    const ta = box.current!
    const { selectionStart: a, selectionEnd: b } = ta
    const [before, after] = snippet.split('#')
    const mid = tex.slice(a, b)
    setTex(tex.slice(0, a) + before + mid + (after ?? '') + tex.slice(b))
    requestAnimationFrame(() => { ta.focus(); const at = a + before.length + mid.length; ta.setSelectionRange(at, at) })
  }

  const btn: React.CSSProperties = { height: 32, padding: '0 16px', borderRadius: 7, fontSize: 12.5, cursor: 'pointer', border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct)' }
  const done = (): void => onDone(tex.trim() ? tex : '', display)
  return (
    <div onClick={onCancel} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); else if (isShortcut(e, 'equation.insert')) done() }}
        style={{ width: 560, maxWidth: '92vw', background: 'var(--cs)', border: '1px solid var(--cr)', borderRadius: 14, padding: 20, color: 'var(--ct)' }}>
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>{modify ? 'Modify equation' : 'Insert equation'}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
          {PIECES.map(([l, s], i) => (
            <button key={l} title={s.replace('#', '…')} onClick={() => insert(s)} dangerouslySetInnerHTML={{ __html: labels[i] }}
              style={{ minWidth: 34, height: 34, padding: '0 6px', borderRadius: 6, border: '1px solid var(--cr)', background: 'var(--ce)', color: 'var(--ct)', cursor: 'pointer', fontSize: 12 }} />
          ))}
        </div>
        <textarea ref={box} autoFocus value={tex} onChange={(e) => setTex(e.target.value)} spellCheck={false} placeholder={String.raw`E = mc^2`}
          style={{ width: '100%', height: 90, resize: 'vertical', padding: 8, borderRadius: 6, border: '1px solid var(--cr)', background: 'var(--ce)', color: 'var(--ct)', fontFamily: "'JetBrains Mono', monospace", fontSize: 13, outline: 'none' }} />
        <div className="gp-scroll" dangerouslySetInnerHTML={{ __html: preview }}
          style={{ margin: '10px 0 14px', minHeight: 70, maxHeight: 220, overflow: 'auto', padding: '4px 12px', borderRadius: 6, background: '#fff', color: '#111', fontSize: 16 }} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {!modify && (
            <label style={{ fontSize: 12, color: 'var(--ct2)', display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}
              title="Off: inline in the sentence, $…$; on: a numbered equation on its own line">
              <input type="checkbox" checked={display} onChange={(e) => setDisplay(e.target.checked)} />
              On its own line
            </label>
          )}
          <span style={{ flex: 1, fontSize: 11, color: 'var(--cm)', textAlign: 'right' }}>{keyFor('equation.insert') ? `${keyFor('equation.insert')} to ${modify ? 'apply' : 'insert'}` : ''}</span>
          <button onClick={onCancel} style={btn}>Cancel</button>
          <button onClick={done} title={modify ? 'Apply' : 'Insert'} style={{ ...btn, border: 'none', background: 'var(--ca)', color: 'var(--pt)', fontWeight: 700, fontSize: 15 }}>✓</button>
        </div>
      </div>
    </div>
  )
}
