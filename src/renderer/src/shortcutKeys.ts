// The keyboard shortcuts in effect in this window: the defaults (shared/shortcuts.ts) with the user's choices from
// Settings on top. Loaded once at start; Settings changes them through setOverrides, and every screen sees the change
// at its next key press (useShortcutKeys re-renders what shows a key).
import { useEffect, useState } from 'react'
import { effective, matches } from '../../shared/shortcuts'

let overrides: Record<string, string> = {}
let keys = effective({})
const listeners = new Set<() => void>()
const apply = (o: Record<string, string>): void => { overrides = o; keys = effective(o); listeners.forEach((f) => f()) }
// loaded on first use, not at import (window.api may not be there yet when this module is first evaluated)
let loaded = false
const ensure = (): void => { if (!loaded && window.api) { loaded = true; window.api.store.getShortcuts().then(apply).catch(() => {}) } }

export const keyFor = (id: string): string => { ensure(); return keys[id] ?? '' }
// For a hint in the text ("press Ctrl+S to compile"): the key, or `instead` when the shortcut is turned off.
export const keyHint = (id: string, instead: string): string => keyFor(id) || instead
export const isShortcut = (e: Parameters<typeof matches>[0], id: string): boolean => { ensure(); return matches(e, id, keys) }
export const getOverrides = (): Record<string, string> => { ensure(); return overrides }
export function setOverrides(o: Record<string, string>): Promise<void> {
  apply(o)
  return window.api.store.setShortcuts(o)
}
// The keys in effect, re-rendering when they change.
export function useShortcutKeys(): Record<string, string> {
  const [, bump] = useState(0)
  ensure()
  useEffect(() => { const f = (): void => bump((n) => n + 1); listeners.add(f); return () => { listeners.delete(f) } }, [])
  return keys
}
