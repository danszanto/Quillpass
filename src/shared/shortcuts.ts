// Every keyboard shortcut of Quillpass's own, in one list, so Settings can show and change them and the screens read the
// key from here instead of hard-coding it. Standard keys (Escape and Enter in dialogs, copy / paste, the editor's own
// editing keys) are not in it, and neither is the developer shortcut that replays the welcome (Ctrl + Alt + Shift + W).
//
// A shortcut is written as a combo: modifiers in a fixed order, then the key — "Ctrl+Shift+K", "Ctrl+Enter", "F5".
// "Ctrl" also matches ⌘ on a Mac. '' = no shortcut.

// Where a shortcut works. Two shortcuts clash only where their scopes meet: 'app' is everywhere, the others only in
// their own place, so Ctrl+Enter can post a comment in a comment box and insert the equation in the equation dialog.
export type ShortcutScope = 'app' | 'editor' | 'comment' | 'equation'
export interface ShortcutAction { id: string; label: string; scope: ShortcutScope; key: string }

export const SHORTCUTS: ShortcutAction[] = [
  { id: 'compile', label: 'Compile the paper', scope: 'app', key: 'Ctrl+S' },
  { id: 'comment.post', label: 'Post a comment, reply or edit', scope: 'comment', key: 'Ctrl+Enter' },
  { id: 'equation.insert', label: 'Insert the equation', scope: 'equation', key: 'Ctrl+Enter' },
  { id: 'editor.addComment', label: 'Add a comment on the selection', scope: 'editor', key: '' },
  { id: 'editor.insertEquation', label: 'Insert or modify an equation', scope: 'editor', key: '' },
  { id: 'editor.newFigure', label: 'New figure', scope: 'editor', key: '' },
  { id: 'editor.newTable', label: 'New table', scope: 'editor', key: '' },
  { id: 'editor.figureRef', label: 'Insert a figure reference', scope: 'editor', key: '' },
  { id: 'editor.equationRef', label: 'Insert an equation reference', scope: 'editor', key: '' }
]
export const SCOPE_LABEL: Record<ShortcutScope, string> = { app: 'Anywhere', editor: 'In the editor', comment: 'In a comment box', equation: 'In the equation dialog' }

// Keys the editor or the system already uses: a shortcut set to one of these in the app or the editor is warned about.
export const TAKEN: Record<string, string> = {
  'Ctrl+C': 'Copy', 'Ctrl+X': 'Cut', 'Ctrl+V': 'Paste', 'Ctrl+Z': 'Undo', 'Ctrl+Y': 'Redo', 'Ctrl+Shift+Z': 'Redo', 'Ctrl+A': 'Select all',
  'Ctrl+F': 'Find', 'Ctrl+H': 'Replace', 'Ctrl+D': 'Add the next match to the selection', 'Ctrl+/': 'Comment out the line',
  'Ctrl+]': 'Indent', 'Ctrl+[': 'Outdent', 'Ctrl+Space': 'Suggestions', 'Ctrl+Enter': 'Insert a line below', 'F1': 'Command palette'
}

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'OS'])
const NAMES: Record<string, string> = { ' ': 'Space', Esc: 'Escape', Del: 'Delete', Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown' }

type KeyLike = { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }
// The combo a key press makes, or null for a modifier on its own. Letters and digits come from the physical key
// (e.code), so Shift+1 is "Shift+1" and not "!", whatever the keyboard layout.
export function comboOf(e: KeyLike): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null
  const code = e.code ?? ''
  const key = /^Key[A-Z]$/.test(code) ? code.slice(3)
    : /^Digit\d$/.test(code) ? code.slice(5)
      : NAMES[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key)
  const mods = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : ''].filter(Boolean)
  return [...mods, key].join('+')
}

// A bare letter, digit or symbol would fire while typing: a shortcut needs Ctrl or Alt, unless it is a function key.
export const usable = (combo: string): boolean => combo === '' || /(^|\+)F([1-9]|1[0-9]|2[0-4])$/.test(combo) || /^(Ctrl|Alt)\+/.test(combo)

// The key in use for each action: the default, unless the user's choices say otherwise.
export function effective(overrides: Record<string, string>): Record<string, string> {
  return Object.fromEntries(SHORTCUTS.map((a) => [a.id, a.id in overrides ? overrides[a.id] : a.key]))
}

const meet = (a: ShortcutScope, b: ShortcutScope): boolean => a === b || a === 'app' || b === 'app'
// What else a key would clash with, for the warning next to `id`: other actions where the scopes meet, and keys the
// editor or the system already has (for shortcuts that work in the app or the editor).
export function clashes(id: string, combo: string, keys: Record<string, string>): string[] {
  if (!combo) return []
  const me = SHORTCUTS.find((a) => a.id === id)
  if (!me) return []
  const out = SHORTCUTS.filter((a) => a.id !== id && keys[a.id] === combo && meet(a.scope, me.scope)).map((a) => a.label)
  if (TAKEN[combo] && (me.scope === 'app' || me.scope === 'editor')) out.push(`${TAKEN[combo]} (built in)`)
  return out
}

// Does this key press trigger `id`?
export const matches = (e: KeyLike, id: string, keys: Record<string, string>): boolean => !!keys[id] && comboOf(e) === keys[id]

// For showing a combo: "Ctrl+Shift+K" → "Ctrl + Shift + K", '' → "—".
export const display = (combo: string): string => (combo ? combo.split('+').join(' + ') : '—')
