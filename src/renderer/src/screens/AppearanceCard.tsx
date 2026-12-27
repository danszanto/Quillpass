import React, { useEffect, useState } from 'react'
import { normalizeHex } from '../../../shared/theme'
import { setCustomColors, setThemeName, useTheme } from '../theme'
import type { ThemeName } from '../theme'

// Settings → Appearance: Dark / Light / Teal / Custom. Custom takes a background and an accent colour (swatches, a colour
// picker or a typed hex), shows a live preview, and the whole app re-colours as you choose.

const THEMES: { name: ThemeName; label: string; dot: string | null; bg: string; ring: string }[] = [
  { name: 'dark', label: 'Dark', dot: '#e8a83a', bg: '#0d1525', ring: '#1e2f45' },
  { name: 'light', label: 'Light', dot: '#2563a8', bg: '#eef1f5', ring: '#c9d3de' },
  { name: 'teal', label: 'Teal', dot: '#00c2a8', bg: '#0a1e26', ring: '#123a3a' },
  { name: 'custom', label: 'Custom', dot: null, bg: '#131e30', ring: '#2e4460' }
]
const BG_SWATCHES = [{ name: 'Navy', hex: '#0d1525' }, { name: 'Charcoal', hex: '#17181c' }, { name: 'Slate', hex: '#161b22' }, { name: 'Plum', hex: '#1a1224' }, { name: 'Forest', hex: '#0f1c17' }]
const ACCENT_SWATCHES = [{ name: 'Amber', hex: '#e8a83a' }, { name: 'Blue', hex: '#4f9de8' }, { name: 'Teal', hex: '#00c2a8' }, { name: 'Rose', hex: '#e86a8a' }, { name: 'Violet', hex: '#a68af0' }]

export default function AppearanceCard({ onNotify }: { onNotify: (msg: string) => void }): React.JSX.Element {
  const { name, custom } = useTheme()
  const [bgText, setBgText] = useState(custom.bg)
  const [accentText, setAccentText] = useState(custom.accent)
  useEffect(() => { setBgText(custom.bg); setAccentText(custom.accent) }, [custom.bg, custom.accent]) // a Reset (or a swatch) updates the typed values

  const choose = (n: ThemeName): void => { setThemeName(n); onNotify(`Theme set to ${THEMES.find((t) => t.name === n)?.label}`) }
  const hexBox = (value: string, set: (v: string) => void, apply: (v: string) => void, placeholder: string): React.JSX.Element => (
    <input
      value={value} placeholder={placeholder} spellCheck={false}
      onChange={(e) => { set(e.target.value); if (normalizeHex(e.target.value)) apply(e.target.value) }}
      style={{ width: 84, height: 26, padding: '0 8px', borderRadius: 6, border: `1px solid ${normalizeHex(value) ? 'var(--cr)' : 'var(--error)'}`, background: 'var(--cs)', color: 'var(--ct)', fontSize: 11, fontFamily: "'JetBrains Mono', monospace", outline: 'none' }}
    />
  )

  return (
    <div style={{ background: 'var(--cs)', border: '1px solid var(--cr)', borderRadius: 10, padding: 20, marginBottom: 20 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Appearance</div>
      <div style={{ fontSize: 12.5, color: 'var(--cm)', marginBottom: 14 }}>The colours of the whole app. The three dots in a paper's top bar switch between Dark, Light and Teal.</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {THEMES.map((t) => (
          <button
            key={t.name} onClick={() => choose(t.name)} aria-pressed={name === t.name}
            style={{ display: 'flex', alignItems: 'center', gap: 8, height: 34, padding: '0 12px', borderRadius: 8, border: `1px solid ${name === t.name ? 'var(--ca)' : 'var(--cr)'}`, background: name === t.name ? 'var(--sel)' : 'transparent', color: 'var(--ct)', fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            <span style={{ width: 18, height: 18, borderRadius: 5, background: t.bg, border: `1.5px solid ${t.ring}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {t.dot ? <span style={{ width: 7, height: 7, borderRadius: '50%', background: t.dot }} /> : <span style={{ fontSize: 9, color: '#8aa0b8' }}>+</span>}
            </span>
            {t.label}
            {name === t.name && <span style={{ color: 'var(--ca)', fontSize: 12 }}>✓</span>}
          </button>
        ))}
      </div>

      {name === 'custom' && (
        <div style={{ display: 'flex', gap: 22, marginTop: 18, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ fontSize: 11.5, color: 'var(--cm)', marginBottom: 6 }}>Background</div>
            <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
              {BG_SWATCHES.map((b) => (
                <button key={b.hex} title={b.name} aria-label={`Background ${b.name}`} onClick={() => setCustomColors(b.hex, custom.accent)}
                  style={{ width: 26, height: 26, borderRadius: 6, background: b.hex, border: `2px solid ${custom.bg === b.hex ? 'var(--ca)' : 'var(--cr)'}`, cursor: 'pointer', padding: 0 }} />
              ))}
              <input type="color" aria-label="Pick a background colour" value={custom.bg} onChange={(e) => setCustomColors(e.target.value, custom.accent)} style={{ width: 26, height: 26, borderRadius: 6, border: '2px solid var(--cr)', background: 'none', padding: 0, cursor: 'pointer' }} />
              {hexBox(bgText, setBgText, (v) => setCustomColors(v, custom.accent), '#0d1525')}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--cm)', margin: '12px 0 6px' }}>Accent</div>
            <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
              {ACCENT_SWATCHES.map((a) => (
                <button key={a.hex} title={a.name} aria-label={`Accent ${a.name}`} onClick={() => setCustomColors(custom.bg, a.hex)}
                  style={{ width: 26, height: 26, borderRadius: '50%', background: a.hex, border: `2px solid ${custom.accent === a.hex ? '#fff' : 'transparent'}`, boxShadow: '0 0 0 1px var(--cr)', cursor: 'pointer', padding: 0 }} />
              ))}
              <input type="color" aria-label="Pick an accent colour" value={custom.accent} onChange={(e) => setCustomColors(custom.bg, e.target.value)} style={{ width: 26, height: 26, borderRadius: '50%', border: '2px solid var(--cr)', background: 'none', padding: 0, cursor: 'pointer' }} />
              {hexBox(accentText, setAccentText, (v) => setCustomColors(custom.bg, v), '#e8a83a')}
            </div>
          </div>
          <div style={{ width: 200 }}>
            <div style={{ fontSize: 11.5, color: 'var(--cm)', marginBottom: 6 }}>Preview</div>
            <div style={{ borderRadius: 8, overflow: 'hidden', border: '1px solid var(--cr)', background: 'var(--cb)' }}>
              <div style={{ padding: '7px 10px', fontSize: 10.5, fontWeight: 700, color: 'var(--ca)', borderBottom: '1px solid var(--cr)' }}>Quillpass</div>
              <div style={{ padding: '10px 10px 12px' }}>
                <div style={{ height: 6, borderRadius: 3, background: 'var(--cr)', marginBottom: 7, width: '88%' }} />
                <div style={{ height: 6, borderRadius: 3, background: 'var(--cr)', marginBottom: 9, width: '64%' }} />
                <span style={{ display: 'inline-block', fontSize: 9.5, color: 'var(--ca)', background: 'var(--ca2)', borderBottom: '1.5px solid var(--ca)', padding: '1px 3px', borderRadius: 2 }}>commented text</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
