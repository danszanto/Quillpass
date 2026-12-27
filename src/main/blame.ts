// Who wrote each line of a file: the algorithm behind `git blame`, over the commit graph. Starting from the lines of
// the file as it is now (including uncommitted edits), each line is handed back to a parent commit that already had it
// (matched by a line diff); a line no parent had was introduced by the commit being looked at. Merges hand lines to
// whichever parent has them, so work that arrived from a collaborator's branch is credited to them, not to the merge.
import { lineMap, toLines } from './linediff.ts'

export interface GraphCommit { oid: string; parents: string[] }
export const UNCOMMITTED = 'uncommitted'

// getText(oid) → the file's text in that commit, or null if it didn't exist. commits: any order, must include head.
// Returns, for each line of `working` (or of the head's version when working is null), the oid that introduced it.
export function blameLines(
  getText: (oid: string) => string | null, commits: GraphCommit[], head: string, working: string | null
): string[] {
  const byOid = new Map(commits.map((c) => [c.oid, c]))
  const lineCache = new Map<string, string[] | null>()
  const linesOf = (oid: string): string[] | null => {
    if (!lineCache.has(oid)) { const t = getText(oid); lineCache.set(oid, t === null ? null : toLines(t)) }
    return lineCache.get(oid) as string[] | null
  }

  type Entry = { line: number; idx: number } // idx: where the line sits in the commit's version
  const pending = new Map<string, Entry[]>()
  const give = (oid: string, e: Entry): void => { const l = pending.get(oid); if (l) l.push(e); else pending.set(oid, [e]) }

  const headLines = linesOf(head) ?? []
  const result: string[] = []
  if (working === null) {
    headLines.forEach((_, i) => give(head, { line: i, idx: i }))
  } else {
    const w = toLines(working)
    lineMap(headLines, w).forEach((m, i) => { if (m >= 0) give(head, { line: i, idx: m }); else result[i] = UNCOMMITTED })
  }

  // children before parents, so a commit has every line handed to it before it hands any on
  const children = new Map<string, number>()
  for (const c of commits) for (const p of c.parents) if (byOid.has(p)) children.set(p, (children.get(p) ?? 0) + 1)
  const ready = commits.filter((c) => !children.get(c.oid)).map((c) => c.oid)
  while (ready.length) {
    const oid = ready.pop() as string
    const c = byOid.get(oid) as GraphCommit
    let rest = pending.get(oid) ?? []
    const mine = linesOf(oid)
    if (mine) {
      for (const p of c.parents) {
        if (!rest.length) break
        const theirs = linesOf(p)
        if (!theirs) continue
        const map = lineMap(theirs, mine)
        const keep: Entry[] = []
        for (const e of rest) { if (map[e.idx] >= 0) give(p, { line: e.line, idx: map[e.idx] }); else keep.push(e) }
        rest = keep
      }
    }
    for (const e of rest) result[e.line] = oid
    pending.delete(oid)
    for (const p of c.parents) {
      if (!byOid.has(p)) continue
      const left = (children.get(p) ?? 1) - 1
      children.set(p, left)
      if (left === 0) ready.push(p)
    }
  }
  // lines handed to commits outside the history we have (a shallow clone's edge) are credited to that commit
  for (const [oid, list] of pending) for (const e of list) if (result[e.line] === undefined) result[e.line] = oid
  return result
}
