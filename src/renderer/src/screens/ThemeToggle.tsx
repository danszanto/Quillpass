import React from 'react'
import { cycleTheme, useTheme } from '../theme'
import type { ThemeName } from '../theme'

// The three dots in the editor's top bar: Dark, Light, Teal. A click moves to the next theme, and everything re-colours
// at once. (Settings → Appearance has the same themes and a Custom one.)
const DOTS: { name: ThemeName; label: string; color: string }[] = [
  { name: 'dark', label: 'Dark', color: '#e8a83a' },
  { name: 'light', label: 'Light', color: '#1c3a6e' },
  { name: 'teal', label: 'Teal', color: '#00c2a8' }
]

export default function ThemeToggle(): React.JSX.Element {
  const { name } = useTheme()
  const here = DOTS.findIndex((d) => d.name === name)
  const next = DOTS[(here + 1) % DOTS.length]
  return (
    <button
      onClick={cycleTheme}
      title={name === 'custom' ? 'Custom theme — click for Dark' : `${DOTS[here].label} theme — click for ${next.label}`}
      aria-label="Change theme"
      style={{ display: 'flex', alignItems: 'center', gap: 5, height: 28, padding: '0 8px', borderRadius: 7, border: '1px solid var(--cr)', background: 'transparent', cursor: 'pointer' }}
    >
      {DOTS.map((d) => (
        <span key={d.name} style={{ width: 9, height: 9, borderRadius: '50%', background: d.color, opacity: d.name === name ? 1 : 0.35, boxShadow: d.name === name ? '0 0 0 2px var(--cs), 0 0 0 3px var(--ct2)' : 'none' }} />
      ))}
    </button>
  )
}
