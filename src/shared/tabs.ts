// The editor's file tabs: the files you have opened in a paper, in the order you opened them. Only opening a file adds
// it; renaming follows it; deleting drops it. Kept per paper on this device (the editor stores the list).
import { movedPath } from './paths.ts'

export const openTab = (tabs: string[], path: string): string[] => (tabs.includes(path) ? tabs : [...tabs, path])

// Closing `path`: the tabs left, and the file to show next when it was the one showing (its right-hand neighbour,
// else the left; null when no tab is left). `next` is undefined when the closed tab wasn't the active one.
export function closeTab(tabs: string[], path: string, active: string | null): { tabs: string[]; next?: string | null } {
  const i = tabs.indexOf(path)
  if (i < 0) return { tabs }
  const left = tabs.filter((t) => t !== path)
  return path === active ? { tabs: left, next: left[Math.min(i, left.length - 1)] ?? null } : { tabs: left }
}

// A file or folder renamed from `from` to `to`: tabs on it (or inside it) follow.
export const renameTabs = (tabs: string[], from: string, to: string): string[] => tabs.map((t) => movedPath(t, from, to) ?? t)

// Drops tabs whose file is gone; returns the same array when nothing changed (so React state doesn't churn).
export function pruneTabs(tabs: string[], exists: (path: string) => boolean): string[] {
  const kept = tabs.filter(exists)
  return kept.length === tabs.length ? tabs : kept
}

// What each tab says: the file name, plus enough of its folder to tell apart two files of the same name.
export function tabLabels(tabs: string[]): Record<string, string> {
  const base = (p: string): string => p.slice(p.lastIndexOf('/') + 1)
  const out: Record<string, string> = {}
  for (const t of tabs) {
    const same = tabs.filter((u) => base(u) === base(t))
    if (same.length === 1) { out[t] = base(t); continue }
    const dir = t.includes('/') ? t.slice(0, t.lastIndexOf('/')) : ''
    out[t] = `${base(t)} — ${dir.slice(dir.lastIndexOf('/') + 1) || 'top level'}`
  }
  return out
}

// The saved list, read back defensively (it lives in localStorage and may be missing or damaged).
export function readTabs(saved: string | null): string[] {
  try {
    const v = JSON.parse(saved ?? '[]') as unknown
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0))] : []
  } catch { return [] }
}
