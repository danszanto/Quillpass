// Where the changes are on the typeset pages: for the Diff pane's PDF view. The changed source lines of each file (the same
// line diff the text view shows) are looked up in the SyncTeX data of the build of each side, which gives the typeset line
// each one landed on. Lines that typeset to nothing (comments, blank lines, \begin) are skipped, not guessed.
import fs from 'fs'
import { join } from 'path'
import { diffIndices } from 'node-diff3'
import { changedFiles, fileVersions, workingFiles, workingVersions } from './history.ts'
import { forward, parseSynctex } from './synctex.ts'
import { checkRev } from './revisionpdf.ts'
import type { Rect, SynctexData } from './synctex.ts'
import type { ChangedFile } from '../shared/history'

export interface Mark { page: number; rect: Rect }   // bp from the page's top-left
export interface Marks { older: Mark[]; newer: Mark[] }

// Changed line numbers (1-based) on each side: lines only the older has / lines only the newer has.
export function changedLines(a: string, b: string): { older: number[]; newer: number[] } {
  const older: number[] = [], newer: number[] = []
  for (const c of diffIndices(a.split('\n'), b.split('\n'))) {
    for (let i = 0; i < c.buffer1[1]; i++) older.push(c.buffer1[0] + i + 1)
    for (let i = 0; i < c.buffer2[1]; i++) newer.push(c.buffer2[0] + i + 1)
  }
  return { older, newer }
}

function load(buildDir: string, job: string): SynctexData | null {
  const file = join(buildDir, `${job}.synctex.gz`)
  return fs.existsSync(file) ? parseSynctex(fs.readFileSync(file)) : null
}

function marksFor(data: SynctexData | null, buildDir: string, file: string, lines: number[]): Mark[] {
  if (!data) return []
  const out: Mark[] = [], seen = new Set<string>()
  for (const line of lines) {
    const f = forward(data, buildDir, file, line, true)
    if (!f) continue
    for (const rect of f.rects) {
      const key = `${f.page}|${rect.x}|${rect.y}|${rect.w}|${rect.h}`
      if (!seen.has(key)) { seen.add(key); out.push({ page: f.page, rect }) }
    }
  }
  return out
}

export interface MarkOptions {
  repoDir: string
  cacheRoot: string        // where revisionPdf keeps its builds
  from: string
  to: string               // a commit id, or 'working'
  mainFile: string
}

export async function diffMarks(o: MarkOptions): Promise<Marks> {
  checkRev(o.from); checkRev(o.to)
  const job = o.mainFile.replace(/\.tex$/i, '')
  const dirOf = (rev: string): string => join(o.cacheRoot, rev, 'build')
  const olderDir = dirOf(o.from), newerDir = dirOf(o.to)
  const olderData = load(olderDir, job), newerData = load(newerDir, job)
  const dir = o.repoDir
  const working = o.to === 'working'
  const files: ChangedFile[] = working ? await workingFiles(dir, o.from) : await changedFiles(dir, o.from, o.to)

  const out: Marks = { older: [], newer: [] }
  for (const f of files) {
    if (f.binary || !/\.(tex|sty|cls|bib)$/i.test(f.path)) continue
    const v = working ? await workingVersions(dir, f.path, f.from, o.from) : await fileVersions(dir, o.from, o.to, f.path, f.from)
    if (v.binary) continue
    const { older, newer } = changedLines(v.original, v.modified)
    out.older.push(...marksFor(olderData, olderDir, f.from ?? f.path, older))
    out.newer.push(...marksFor(newerData, newerDir, f.path, newer))
  }
  return out
}
