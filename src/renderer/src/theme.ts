// The current colour theme: kept in localStorage, written into CSS variables on the page (so every screen re-colours at
// once, with no reload) and into the code editor's own theme. See shared/theme.ts for the colours themselves.
import { useSyncExternalStore } from 'react'
import * as monaco from './monacoApi'
import { DEFAULT_CUSTOM, THEME_NAMES, monacoBase, normalizeHex, themeTokens } from '../../shared/theme'
import type { ThemeName } from '../../shared/theme'

export type { ThemeName }
export interface ThemeState { name: ThemeName; custom: { bg: string; accent: string }; monaco: string }

const KEY = 'gp.theme'
const CUSTOM_KEY = 'gp.themeCustom'

const read = (key: string): string | null => { try { return window.localStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string | null): void => { try { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value) } catch { /* the choice just isn't remembered */ } }

function monacoName(name: ThemeName): string { return name === 'dark' ? 'vs-dark' : 'gp-theme' }

function load(): ThemeState {
  const saved = read(KEY)
  const name = THEME_NAMES.includes(saved as ThemeName) ? (saved as ThemeName) : 'dark'
  let custom = DEFAULT_CUSTOM
  try { const c = JSON.parse(read(CUSTOM_KEY) ?? 'null'); const bg = normalizeHex(c?.bg ?? ''), accent = normalizeHex(c?.accent ?? ''); if (bg && accent) custom = { bg, accent } } catch { /* default colours */ }
  return { name, custom, monaco: monacoName(name) }
}

let state: ThemeState = load()
const listeners = new Set<() => void>()

// Writes the theme into the page and the code editor.
export function applyTheme(): void {
  const t = themeTokens(state.name, state.custom)
  for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty(`--${k}`, v)
  document.documentElement.style.colorScheme = monacoBase(state.name, state.custom) === 'vs' ? 'light' : 'dark'
  if (state.name !== 'dark') {
    monaco.editor.defineTheme('gp-theme', {
      base: monacoBase(state.name, state.custom), inherit: true, rules: [],
      colors: {
        'editor.background': t.cp, 'editor.foreground': t.ct, 'editorLineNumber.foreground': t.cm, 'editorLineNumber.activeForeground': t.ct2,
        'editorCursor.foreground': t.ca, 'editor.selectionBackground': t.sel2, 'editor.lineHighlightBackground': t.sel,
        'editorWidget.background': t.cs, 'editorWidget.border': t.cr, 'editorGutter.background': t.cp
      }
    })
  }
  monaco.editor.setTheme(state.monaco)
}

function commit(next: Omit<ThemeState, 'monaco'>): void {
  state = { ...next, monaco: monacoName(next.name) }
  write(KEY, state.name)
  write(CUSTOM_KEY, JSON.stringify(state.custom))
  applyTheme()
  listeners.forEach((l) => l())
}

export const getTheme = (): ThemeState => state
export const setThemeName = (name: ThemeName): void => commit({ name, custom: state.custom })
// ignores a colour that isn't one (a half-typed hex), so the page never turns into something unreadable
export function setCustomColors(bg: string, accent: string): void {
  const b = normalizeHex(bg), a = normalizeHex(accent)
  if (b && a) commit({ name: 'custom', custom: { bg: b, accent: a } })
}
export function resetAppearance(): void { commit({ name: 'dark', custom: DEFAULT_CUSTOM }) }
// Dark → Light → Teal → Dark (a Custom theme goes to Dark)
export function cycleTheme(): void { const order: ThemeName[] = ['dark', 'light', 'teal']; setThemeName(order[(order.indexOf(state.name) + 1) % order.length]) }

const subscribe = (cb: () => void): (() => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }
export const useTheme = (): ThemeState => useSyncExternalStore(subscribe, getTheme)
