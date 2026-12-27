// App colour themes. Every colour in the UI is a CSS variable (--cb, --cs, …); a theme is just a full set of values for
// them. Dark / Light / Teal are the designed sets; Custom is made from two colours (background and accent) by working
// out the rest, so any pair gives a readable interface.

export type ThemeName = 'dark' | 'light' | 'teal' | 'custom'
export const THEME_NAMES: ThemeName[] = ['dark', 'light', 'teal', 'custom']

// cb page · cs surface (cards, bars) · cp panel · cr borders · ca accent · ca2 accent tint · ct text · cm muted text
// ce inset (inputs) · pt text on an accent button · sel / sel2 selected rows · ct2 secondary text · border2 stronger border
// error / success status colours
export interface Tokens {
  cb: string; cs: string; cp: string; cr: string; ca: string; ca2: string; ct: string; cm: string; ce: string
  pt: string; sel: string; sel2: string; ct2: string; border2: string; error: string; success: string
}

export const DARK: Tokens = {
  cb: '#0d1525', cs: '#131e30', cp: '#0f1a28', cr: '#1e2f45', ca: '#e8a83a', ca2: 'rgba(232,168,58,.13)', ct: '#e0e8f0', cm: '#6a7f96', ce: '#0a1220',
  pt: '#0d1525', sel: '#1a2740', sel2: '#233451', ct2: '#99aabb', border2: '#33425c', error: '#e0555a', success: '#2ec97a'
}
const LIGHT: Tokens = {
  cb: '#eef0f5', cs: '#ffffff', cp: '#f4f6fb', cr: '#dde2ec', ca: '#1c3a6e', ca2: 'rgba(28,58,110,.07)', ct: '#1a2234', cm: '#7a8a9d', ce: '#fafbfe',
  pt: '#ffffff', sel: '#e3e9f4', sel2: '#d5deee', ct2: '#46546a', border2: '#c0ccd8', error: '#d03a40', success: '#1f9d62'
}
const TEAL: Tokens = {
  cb: '#090e14', cs: '#0d1820', cp: '#0b1218', cr: '#182432', ca: '#00c2a8', ca2: 'rgba(0,194,168,.1)', ct: '#c8d8e8', cm: '#486070', ce: '#060c12',
  pt: '#090e14', sel: '#102430', sel2: '#163240', ct2: '#8aa8b8', border2: '#1c3048', error: '#e0555a', success: '#2ec97a'
}

const hex = (h: string): [number, number, number] | null => {
  const m = h.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return null
  const v = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]
}
const toHex = (c: number[]): string => '#' + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')

// '#abc' / 'abc' / '#aabbcc' → '#aabbcc', or null when it isn't a colour
export const normalizeHex = (h: string): string | null => { const c = hex(h); return c ? toHex(c) : null }

const mix = (a: number[], b: number[], t: number): number[] => a.map((x, i) => x + (b[i] - x) * t)

// WCAG relative luminance and contrast ratio
const lum = (c: number[]): number => { const [r, g, b] = c.map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a: string, b: string): number => { const x = lum(hex(a) ?? [0, 0, 0]), y = lum(hex(b) ?? [0, 0, 0]); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

// light text or dark text, whichever reads better on this background (so a mid-grey page still gets the better of the two)
export const isDarkBackground = (bg: string): boolean => contrast('#e0e8f0', bg) >= contrast('#1a2234', bg)

// A whole theme from a background and an accent colour (anything that isn't a colour falls back to the Dark values).
export function customTokens(bgHex: string, accentHex: string): Tokens {
  const bg = hex(bgHex), ac = hex(accentHex)
  if (!bg || !ac) return DARK
  const dark = isDarkBackground(bgHex)
  // text colour: the designed soft ink, or pure black / white when the background is a mid-tone the soft ink can't read on
  const soft = dark ? [224, 232, 240] : [26, 34, 52]
  const ink = contrast(toHex(soft), toHex(bg)) >= 7 ? soft : dark ? [255, 255, 255] : [0, 0, 0]
  const pole = dark ? [255, 255, 255] : [0, 0, 0]         // the direction surfaces move away from the page
  const accent = toHex(ac)
  return {
    cb: toHex(bg), cs: toHex(mix(bg, pole, dark ? 0.05 : 0.0)), cp: toHex(mix(bg, pole, dark ? 0.025 : 0.02)), cr: toHex(mix(bg, ink, 0.14)),
    ca: accent, ca2: `rgba(${ac[0]},${ac[1]},${ac[2]},.13)`, ct: toHex(ink), cm: toHex(mix(bg, ink, 0.55)), ce: toHex(mix(bg, dark ? [0, 0, 0] : [255, 255, 255], dark ? 0.25 : 0.6)),
    // pt: whichever of white and the dark ink reads better on the accent
    pt: contrast('#ffffff', accent) >= contrast('#0d1525', accent) ? '#ffffff' : '#0d1525', sel: toHex(mix(bg, ac, 0.16)), sel2: toHex(mix(bg, ac, 0.26)), ct2: toHex(mix(bg, ink, 0.75)), border2: toHex(mix(bg, ink, 0.24)),
    error: dark ? '#e0555a' : '#d03a40', success: dark ? '#2ec97a' : '#1f9d62'
  }
}

export const DEFAULT_CUSTOM = { bg: '#0d1525', accent: '#e8a83a' }
export function themeTokens(name: ThemeName, custom = DEFAULT_CUSTOM): Tokens {
  return name === 'light' ? LIGHT : name === 'teal' ? TEAL : name === 'custom' ? customTokens(custom.bg, custom.accent) : DARK
}

// The base the code editor's own theme builds on.
export const monacoBase = (name: ThemeName, custom = DEFAULT_CUSTOM): 'vs' | 'vs-dark' =>
  name === 'light' ? 'vs' : name === 'custom' ? (isDarkBackground(custom.bg) ? 'vs-dark' : 'vs') : 'vs-dark'
