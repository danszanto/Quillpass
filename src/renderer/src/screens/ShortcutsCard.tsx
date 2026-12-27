import React, { useState } from 'react'
import { SCOPE_LABEL, SHORTCUTS, clashes, comboOf, display, usable } from '../../../shared/shortcuts'
import { getOverrides, setOverrides, useShortcutKeys } from '../shortcutKeys'

// Settings → Keyboard shortcuts: every shortcut of Quillpass's own, with its key. Click a key and press the new one
// (Backspace or Delete turns the shortcut off, Escape keeps what was there); a key that something else in the same
// place already uses is warned about. Each changed one can be put back, or all of them at once.

const T = { cs: 'var(--cs)', cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ce: 'var(--ce)', error: 'var(--error)' }
const small: React.CSSProperties = { height: 26, padding: '0 10px', borderRadius: 6, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 11.5, cursor: 'pointer', fontFamily: 'inherit' }

export default function ShortcutsCard({ onNotify }: { onNotify: (text: string) => void }): React.JSX.Element {
  const keys = useShortcutKeys()
  const [recording, setRecording] = useState<string | null>(null)
  const [hint, setHint] = useState<{ id: string; text: string } | null>(null)
  const overrides = getOverrides()
  const defaultOf = (id: string): string => SHORTCUTS.find((a) => a.id === id)?.key ?? ''

  function choose(id: string, combo: string): void {
    const next = { ...getOverrides() }
    if (combo === defaultOf(id)) delete next[id]
    else next[id] = combo
    void setOverrides(next)
    setRecording(null); setHint(null)
    const label = SHORTCUTS.find((a) => a.id === id)?.label ?? id
    onNotify(combo ? `${label}: ${display(combo)}` : `${label}: no shortcut`)
  }
  function onKey(id: string, e: React.KeyboardEvent): void {
    if (recording !== id) return
    e.preventDefault(); e.stopPropagation()
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
    if (plain && e.key === 'Escape') { setRecording(null); setHint(null); return }
    if (plain && (e.key === 'Backspace' || e.key === 'Delete')) { choose(id, ''); return }
    const combo = comboOf(e)
    if (!combo) return // a modifier on its own: wait for the key
    if (!usable(combo)) { setHint({ id, text: `${display(combo)} would fire while typing: add Ctrl or Alt, or use a function key (F1–F24)` }); return }
    choose(id, combo)
  }
  function resetAll(): void {
    void setOverrides({})
    setRecording(null); setHint(null)
    onNotify('Keyboard shortcuts back to the defaults')
  }

  return (
    <div style={{ background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Keyboard shortcuts</div>
          <div style={{ fontSize: 12.5, color: T.cm, lineHeight: 1.5 }}>Click a shortcut, then press the keys you want. Backspace turns it off; Escape keeps it as it was. The editor's own keys (copy, undo, find …) aren't listed and stay as they are.</div>
        </div>
        <button onClick={resetAll} disabled={!Object.keys(overrides).length} style={{ ...small, flexShrink: 0, opacity: Object.keys(overrides).length ? 1 : 0.45, cursor: Object.keys(overrides).length ? 'pointer' : 'default' }}>Reset all</button>
      </div>
      <div role="table" aria-label="Keyboard shortcuts">
        {SHORTCUTS.map((a) => {
          const combo = keys[a.id] ?? ''
          const clash = clashes(a.id, combo, keys)
          const changed = a.id in overrides
          const rec = recording === a.id
          return (
            <div key={a.id} role="row" data-shortcut={a.id} style={{ padding: '8px 0', borderTop: `1px solid ${T.cr}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div role="cell" style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, color: T.ct }}>{a.label}</div>
                  <div style={{ fontSize: 11, color: T.cm }}>{SCOPE_LABEL[a.scope]}{changed ? ` · default ${display(a.key)}` : ''}</div>
                </div>
                <button role="cell" aria-label={`Shortcut for ${a.label}: ${rec ? 'press the new keys' : display(combo)}`}
                  onClick={() => { setRecording(rec ? null : a.id); setHint(null) }} onKeyDown={(e) => onKey(a.id, e)} onBlur={() => { if (rec) { setRecording(null); setHint(null) } }}
                  style={{ ...small, minWidth: 140, fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, background: rec ? 'var(--ca2)' : T.ce, borderColor: rec ? T.ca : clash.length ? T.error : T.cr, color: combo || rec ? T.ct : T.cm }}>
                  {rec ? 'Press keys…' : display(combo)}
                </button>
                <button onClick={() => choose(a.id, a.key)} disabled={!changed} title={changed ? `Back to the default, ${display(a.key)}` : 'This is the default'}
                  style={{ ...small, width: 64, padding: 0, opacity: changed ? 1 : 0.35, cursor: changed ? 'pointer' : 'default' }}>Reset</button>
              </div>
              {hint?.id === a.id && <div style={{ fontSize: 11.5, color: T.ca, marginTop: 4 }}>{hint.text}</div>}
              {clash.length > 0 && !rec && <div role="alert" style={{ fontSize: 11.5, color: T.error, marginTop: 4 }}>Also used for: {clash.join(', ')}. Change one of them.</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
