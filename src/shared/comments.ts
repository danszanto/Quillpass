// Review comments, stored in the paper's own repo. Designed so two collaborators can never conflict in git:
// every comment, reply, resolve and reopen is its own small immutable file,
//   .quillpass/comments/<thread id>/<event id>.json   (.gitpaper/comments/ in papers from GitPaper, still read)
// and a thread's state is computed by replaying those events in time order. Concurrent activity only ever adds
// different files. Nothing is edited or deleted in place; "deleting" a comment adds a `delete` event that hides it
// (its text stays in git history). Anyone with access to the paper can delete.

import { locate } from './textmap.ts'
import { DATA_DIR, OLD_DATA_DIR } from './names.ts'

export type EventKind = 'comment' | 'reply' | 'resolve' | 'reopen' | 'delete' | 'move' | 'edit'

// Where a comment is attached, in the *source* (the PDF position is derived on demand from SyncTeX, since it moves
// with every edit). `quote` is the selected text, kept so the anchor can be found again after the file changes.
export interface Anchor {
  file: string          // repo-relative, forward slashes
  line: number          // 1-based line when the comment was made
  quote: string         // the selected text; '' when the comment is on a whole line
}

export interface CommentEvent {
  id: string
  thread: string        // id of the thread's first ('comment') event
  kind: EventKind
  author: string        // GitHub login
  at: string            // ISO timestamp
  body?: string         // comment / reply text
  anchor?: Anchor       // on the thread's first event; on a 'move' event only anchor.file matters (the file was renamed)
  target?: string       // delete / edit: the reply it applies to; absent = the thread's own comment
}

export interface Reply { id: string; author: string; at: string; body: string; editedAt?: string }

export interface Thread {
  id: string
  anchor: Anchor
  author: string
  at: string
  body: string
  editedAt?: string     // set when the author changed the text
  replies: Reply[]
  resolved: boolean
  resolvedBy?: string
  resolvedAt?: string
}

export const COMMENTS_DIR = `${DATA_DIR}/comments`
export const OLD_COMMENTS_DIR = `${OLD_DATA_DIR}/comments` // GitPaper's: still read, moved on Save & push
export const eventPath = (e: Pick<CommentEvent, 'thread' | 'id'>): string => `${COMMENTS_DIR}/${e.thread}/${e.id}.json`

// Sortable, unique across machines: time first, then a random tail.
export function newId(now = Date.now(), rand = Math.random()): string {
  return `${now.toString(36).padStart(9, '0')}-${Math.floor(rand * 36 ** 4).toString(36).padStart(4, '0')}`
}

const KINDS: EventKind[] = ['comment', 'reply', 'resolve', 'reopen', 'delete', 'move', 'edit']
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/

// What a file may hold. Anything else (a hand-edited or half-merged file) is ignored rather than trusted.
export function isEvent(x: unknown): x is CommentEvent {
  const e = x as Partial<CommentEvent> | null
  if (!e || typeof e !== 'object') return false
  if (!SAFE_ID.test(e.id ?? '') || !SAFE_ID.test(e.thread ?? '')) return false
  if (!KINDS.includes(e.kind as EventKind) || typeof e.author !== 'string' || !e.author) return false
  if (typeof e.at !== 'string' || Number.isNaN(Date.parse(e.at))) return false
  if ((e.kind === 'comment' || e.kind === 'reply' || e.kind === 'edit') && (typeof e.body !== 'string' || !e.body.trim())) return false
  if (e.target !== undefined && ((e.kind !== 'delete' && e.kind !== 'edit') || !SAFE_ID.test(e.target))) return false
  if (e.kind === 'comment' || e.kind === 'move') {
    const a = e.anchor
    if (!a || typeof a.file !== 'string' || !a.file || typeof a.line !== 'number' || typeof a.quote !== 'string') return false
    if (e.kind === 'comment' && e.thread !== e.id) return false // a thread is named after its first event
  }
  return true
}

// Replays events (any order, any duplicates) into threads, oldest first. Events for a thread that has no first
// comment are dropped; resolve/reopen flip the state in time order, so the latest one wins.
export function foldThreads(events: CommentEvent[]): Thread[] {
  const sorted = [...events].sort((a, b) => (a.at === b.at ? a.id.localeCompare(b.id) : a.at.localeCompare(b.at)))
  const threads = new Map<string, Thread>()
  const seen = new Set<string>()
  for (const e of sorted) {
    if (seen.has(e.id)) continue
    seen.add(e.id)
    if (e.kind === 'comment' && e.anchor) {
      threads.set(e.thread, { id: e.thread, anchor: e.anchor, author: e.author, at: e.at, body: e.body ?? '', replies: [], resolved: false })
      continue
    }
    const t = threads.get(e.thread)
    if (!t) continue
    if (e.kind === 'reply') t.replies.push({ id: e.id, author: e.author, at: e.at, body: e.body ?? '' })
    // anyone can delete a comment or a reply
    else if (e.kind === 'delete') {
      if (!e.target) threads.delete(e.thread)
      else t.replies = t.replies.filter((r) => r.id !== e.target)
    }
    // only the author can change their own text (a hand-made event from someone else is ignored); the latest edit wins
    else if (e.kind === 'edit') {
      const r = e.target ? t.replies.find((x) => x.id === e.target) : undefined
      if (e.target && r && r.author === e.author) { r.body = e.body ?? r.body; r.editedAt = e.at }
      else if (!e.target && t.author === e.author) { t.body = e.body ?? t.body; t.editedAt = e.at }
    }
    else if (e.kind === 'move' && e.anchor) t.anchor = { ...t.anchor, file: e.anchor.file } // the file was renamed; the latest move wins
    else if (e.kind === 'resolve') { t.resolved = true; t.resolvedBy = e.author; t.resolvedAt = e.at }
    else if (e.kind === 'reopen') { t.resolved = false; t.resolvedBy = undefined; t.resolvedAt = undefined }
  }
  return [...threads.values()].sort((a, b) => (a.at === b.at ? a.id.localeCompare(b.id) : a.at.localeCompare(b.at)))
}

// Where a thread's anchor is *now*, in the current text of its file: the quote is searched for near its original
// line (the closest match to that line wins; lines move as text is added above). A whole-line comment follows
// its line number. null = the commented text has changed or gone — the thread is shown as "text changed".
export function currentAnchor(source: string, anchor: Anchor, near?: number): { line: number; start: number; end: number } | null {
  const lines = source.split('\n')
  const lineStart = (n: number): number => lines.slice(0, n - 1).reduce((sum, l) => sum + l.length + 1, 0)
  if (!anchor.quote.trim()) {
    const n = Math.min(Math.max(anchor.line, 1), lines.length)
    return { line: n, start: lineStart(n), end: lineStart(n) + (lines[n - 1]?.length ?? 0) }
  }
  // with several matches, the one nearest `near` (an offset where the text is known to be now) or else the saved line
  const hit = locate(source, anchor.quote, { from: 0, to: source.length }, near ?? lineStart(Math.min(Math.max(anchor.line, 1), lines.length)))
  if (!hit) return null
  return { line: source.slice(0, hit.start).split('\n').length, start: hit.start, end: hit.end }
}
