import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import type { DraftMeta, LocalPaperMeta, WorkflowStatus } from '../shared/types'

const STORE_PATH = join(app.getPath('userData'), 'store.json')

interface Store {
  paperMeta: Record<string, LocalPaperMeta>    // keyed by full_name
  removedRepos: string[]                         // full_names delisted from Quillpass
  customTemplates: CustomTemplate[]
  defaultTemplateKey: string
  staleLimitMinutes: number
  prefaceSeen: boolean                           // the one-time welcome and privacy note have been clicked through
  onboarded: boolean                             // the first-launch walkthrough has been finished or skipped
  syncSelections: boolean                        // selections/cursor follow between the editor and the PDF (off by default)
  pullAllOnStartup: boolean                      // bring every downloaded paper up to date when Quillpass starts (off by default)
  shortcuts: Record<string, string>              // keyboard shortcuts changed in Settings: action id → combo ('' = none); see shared/shortcuts.ts
  drafts: DraftMeta[]                            // local-only papers awaiting first push
  trusted: Record<string, boolean | 'own'>       // papers (lower case) that may be compiled: true = the user said so, 'own' = made here and nothing has come in from GitHub yet; anything else = ask
  texFolder: string                              // the TinyTeX folder outside the user's own that was checked and closed to others (texfolder.ts)
  example: { created_at: string; title?: string } | null // the example paper exists on this computer; its title (none = made before 0.11, the crab paper)
  examplePending: boolean                        // a new installation: put the example paper in My Papers the first time it is shown
}

interface CustomTemplate {
  key: string
  label: string
  repoUrl: string
}

const DEFAULTS: Store = {
  paperMeta: {},
  removedRepos: [],
  customTemplates: [],
  defaultTemplateKey: 'blank',
  staleLimitMinutes: 1440,
  syncSelections: false,
  pullAllOnStartup: false,
  shortcuts: {},
  prefaceSeen: false,
  onboarded: false,
  drafts: [],
  trusted: {},
  texFolder: '',
  example: null,
  examplePending: false
}

function load(): Store {
  if (!existsSync(STORE_PATH)) return { ...DEFAULTS }
  try {
    return { ...DEFAULTS, ...JSON.parse(readFileSync(STORE_PATH, 'utf8')) }
  } catch {
    return { ...DEFAULTS }
  }
}

function save(store: Store): void {
  writeFileSync(STORE_PATH, JSON.stringify(store, null, 2))
}

// ── Public API ────────────────────────────────────────────────────────────────

export function getPaperMeta(fullName: string): LocalPaperMeta {
  const s = load()
  return s.paperMeta[fullName] ?? {
    full_name: fullName,
    workflowStatus: 'in_revision',
    lastSyncedAt: null
  }
}

export function setPaperWorkflow(fullName: string, status: WorkflowStatus): void {
  const s = load()
  s.paperMeta[fullName] = { ...getPaperMeta(fullName), workflowStatus: status }
  save(s)
}

// Local cache of when this device last verified (or updated) its copy against GitHub.
export function setLastSynced(fullName: string): void {
  const s = load()
  s.paperMeta[fullName] = { ...getPaperMeta(fullName), lastSyncedAt: new Date().toISOString() }
  save(s)
}

export function getRemovedRepos(): string[] {
  return load().removedRepos
}

export function removeRepo(fullName: string): void {
  const s = load()
  if (!s.removedRepos.includes(fullName)) s.removedRepos.push(fullName)
  save(s)
}

export function restoreRepo(fullName: string): void {
  const s = load()
  s.removedRepos = s.removedRepos.filter((r) => r !== fullName)
  save(s)
}

export function getCustomTemplates(): CustomTemplate[] {
  return load().customTemplates
}

export function addCustomTemplate(tpl: Omit<CustomTemplate, 'key'>): CustomTemplate {
  const s = load()
  const t: CustomTemplate = { key: `custom-${Date.now()}`, ...tpl }
  s.customTemplates.push(t)
  save(s)
  return t
}

export function getDefaultTemplateKey(): string {
  return load().defaultTemplateKey
}

export function setDefaultTemplateKey(key: string): void {
  const s = load()
  s.defaultTemplateKey = key
  save(s)
}

// Someone who already has papers on this device has no need for the walkthrough, even if it was never marked done.
export function getOnboarded(): boolean {
  const s = load()
  return s.onboarded || s.drafts.length > 0 || Object.keys(s.paperMeta).length > 0
}

// A new installation sees the welcome once. Anyone who already used Quillpass before it existed is not shown it.
export function getPrefaceSeen(): boolean {
  const s = load()
  return s.prefaceSeen || getOnboarded()
}

// fresh: this is the click-through on a new installation, which also queues the example paper
export function setPrefaceSeen(done: boolean, fresh = false): void {
  const s = load()
  s.prefaceSeen = done
  if (done && fresh) s.examplePending = true
  save(s)
}

export const getExample = (): { created_at: string; title?: string } | null => load().example ?? null
export function setExample(e: { created_at: string; title?: string } | null): void { const s = load(); s.example = e; save(s) }
export const getExamplePending = (): boolean => !!load().examplePending
export function setExamplePending(b: boolean): void { const s = load(); s.examplePending = b; save(s) }

export function setOnboarded(done: boolean): void {
  const s = load()
  s.onboarded = done
  save(s)
}

export function getSyncSelections(): boolean {
  return load().syncSelections
}

export function setSyncSelections(on: boolean): void {
  const s = load()
  s.syncSelections = on
  save(s)
}

export function getPullAllOnStartup(): boolean {
  return load().pullAllOnStartup
}

export function setPullAllOnStartup(on: boolean): void {
  const s = load()
  s.pullAllOnStartup = on
  save(s)
}

// Only strings are kept, for ids the app knows: a hand-edited store.json can't inject anything else.
export function getShortcuts(): Record<string, string> {
  const s = load().shortcuts
  return s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v === 'string')) : {}
}

export function setShortcuts(overrides: Record<string, string>): void {
  const s = load()
  s.shortcuts = Object.fromEntries(Object.entries(overrides ?? {}).filter(([k, v]) => typeof k === 'string' && typeof v === 'string' && v.length < 40))
  save(s)
}

export function getStaleLimitMinutes(): number {
  return load().staleLimitMinutes
}

export function setStaleLimitMinutes(minutes: number): void {
  const s = load()
  s.staleLimitMinutes = minutes
  save(s)
}

// May this paper be compiled without asking? (security audit #41, #53)
export const getTrusted = (fullName: string): boolean => !!load().trusted[fullName.toLowerCase()]
export const getTexFolder = (): string => load().texFolder
export function setTexFolder(dir: string): void { const s = load(); s.texFolder = dir; save(s) }
// Someone else's text may be coming in: "made here" no longer counts, only the user's own answer does.
export function othersChanged(fullName: string): void { if (load().trusted[fullName.toLowerCase()] === 'own') setTrusted(fullName, false) }
export function setTrusted(fullName: string, yes: boolean | 'own'): void { const s = load(); s.trusted = { ...s.trusted, [fullName.toLowerCase()]: yes }; save(s) }

// ── Drafts ────────────────────────────────────────────────────────────────────

export function getDrafts(): DraftMeta[] {
  return load().drafts
}

export function getDraft(fullName: string): DraftMeta | undefined {
  return load().drafts.find((d) => d.full_name === fullName)
}

export function addDraft(draft: DraftMeta): void {
  const s = load()
  s.drafts.push(draft)
  save(s)
}

export function updateDraft(fullName: string, patch: Partial<DraftMeta>): void {
  const s = load()
  s.drafts = s.drafts.map((d) => (d.full_name === fullName ? { ...d, ...patch } : d))
  save(s)
}

export function removeDraft(fullName: string): void {
  const s = load()
  s.drafts = s.drafts.filter((d) => d.full_name !== fullName)
  save(s)
}
