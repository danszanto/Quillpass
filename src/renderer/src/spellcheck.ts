import SpellWorker from './spellWorker?worker'

// Spell check for LaTeX text. The checking itself happens in a worker (spellWorker.ts); this keeps the settings (on/off,
// English variant, your personal dictionary — stored on this device) and talks to the worker.

const KEY_ON = 'gp.spell'
const KEY_LANG = 'gp.spellLang'
const KEY_DICT = 'gp.userDict'
const KEY_GRAMMAR = 'gp.grammar'

const get = (k: string): string | null => { try { return window.localStorage.getItem(k) } catch { return null } }
const set = (k: string, v: string): void => { try { window.localStorage.setItem(k, v) } catch { /* settings just won't persist */ } }

export type SpellLang = 'en' | 'en-GB'
export const spellEnabled = (): boolean => get(KEY_ON) !== '0'
export const setSpellEnabled = (on: boolean): void => set(KEY_ON, on ? '1' : '0')
export const spellLanguage = (): SpellLang => (get(KEY_LANG) === 'en-GB' ? 'en-GB' : 'en')
export const setSpellLanguage = (l: SpellLang): void => { set(KEY_LANG, l); changed() }
// the grammar check (shared/grammar.ts: offline rules) has its own switch; it tells the same listeners
export const grammarEnabled = (): boolean => get(KEY_GRAMMAR) !== '0'
export const setGrammarEnabled = (on: boolean): void => { set(KEY_GRAMMAR, on ? '1' : '0'); listeners.forEach((cb) => cb()) }
export const personalWords = (): string[] => { try { return JSON.parse(get(KEY_DICT) ?? '[]') as string[] } catch { return [] } }
export function addPersonalWord(w: string): void { const list = personalWords(); if (!list.includes(w)) set(KEY_DICT, JSON.stringify([...list, w].sort((a, b) => a.localeCompare(b)))); changed() }
export function removePersonalWord(w: string): void { set(KEY_DICT, JSON.stringify(personalWords().filter((x) => x !== w))); changed() }

// anyone showing spelling (an open editor) re-checks when the language or dictionary changes
const listeners = new Set<() => void>()
export const onSpellSettingsChange = (cb: () => void): (() => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }
function changed(): void { initialised = false; cache.clear(); listeners.forEach((cb) => cb()) }

let worker: Worker | null = null
let nextId = 1
const waiting = new Map<number, (m: { bad?: string[]; suggestions?: string[] }) => void>()
let initialised = false
const cache = new Map<string, boolean>() // word → misspelled

function ask<T>(msg: object): Promise<T> {
  if (!worker) {
    worker = new SpellWorker()
    worker.onmessage = (e: MessageEvent) => { const done = waiting.get(e.data.id); if (done) { waiting.delete(e.data.id); done(e.data) } }
  }
  const id = nextId++
  return new Promise<T>((resolve) => { waiting.set(id, resolve as never); worker?.postMessage({ ...msg, id }) })
}

async function ready(): Promise<void> {
  if (initialised) return
  initialised = true
  await ask({ type: 'init', lang: spellLanguage(), personal: personalWords() })
}

// Which of these words are misspelled?
export async function misspelled(words: string[]): Promise<Set<string>> {
  await ready()
  const unknown = [...new Set(words)].filter((w) => !cache.has(w))
  if (unknown.length) {
    const r = await ask<{ bad: string[] }>({ type: 'check', words: unknown })
    const bad = new Set(r.bad)
    for (const w of unknown) cache.set(w, bad.has(w))
  }
  return new Set(words.filter((w) => cache.get(w)))
}

export async function suggestionsFor(word: string): Promise<string[]> {
  await ready()
  return (await ask<{ suggestions: string[] }>({ type: 'suggest', word })).suggestions
}
