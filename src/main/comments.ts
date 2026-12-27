import { dirname, join } from 'path'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { COMMENTS_DIR, OLD_COMMENTS_DIR, eventPath, isEvent } from '../shared/comments.ts'
import type { CommentEvent } from '../shared/comments.ts'
import { inPaper } from './inpaper.ts'

// Reads and writes the comment event files in a paper's working tree (see shared/comments.ts for the layout and why
// every event is its own file). Pure Node, so comments.check.mjs can run it on a temp folder.

// Every well-formed event in the tree. Files that aren't valid events, or whose name or folder doesn't match what's
// inside (a hand edit, a half-finished merge), are skipped rather than trusted.
// Both folders are read, Quillpass's and GitPaper's (until Save & push moves the old one, or when a collaborator on
// GitPaper adds to it); an event in both is the same event, kept once.
export function readEvents(root: string): CommentEvent[] {
  const out = new Map<string, CommentEvent>()
  for (const dir of [COMMENTS_DIR, OLD_COMMENTS_DIR]) {
    let base: string
    try { base = inPaper(root, dir) } catch { continue } // the folder is a symbolic link: not read (see inpaper.ts)
    if (!existsSync(base)) continue
    for (const thread of readdirSync(base, { withFileTypes: true })) {
      if (!thread.isDirectory()) continue
      for (const f of readdirSync(join(base, thread.name), { withFileTypes: true })) {
        const file = f.name
        if (!f.isFile() || !file.endsWith('.json')) continue // a link is not a file here
        try {
          const e: unknown = JSON.parse(readFileSync(join(base, thread.name, file), 'utf8'))
          if (isEvent(e) && e.thread === thread.name && `${e.id}.json` === file && !out.has(e.id)) out.set(e.id, e)
        } catch { /* unreadable or half-merged: ignore */ }
      }
    }
  }
  return [...out.values()]
}

// Writes one new event file. Never overwrites ('wx'): an event is immutable once it exists.
export function writeEvent(root: string, e: CommentEvent): void {
  if (!isEvent(e)) throw new Error('INVALID_EVENT')
  const file = inPaper(root, eventPath(e)) // never written through a symbolic link
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(e, null, 2) + '\n', { flag: 'wx' })
}
