// Three-way text merge used for pulls (passed to isomorphic-git as its merge driver). isomorphic-git's own diff3 can
// line things up badly when blank lines repeat — it once produced a conflict whose "theirs" side was empty while
// theirs' edit sat above it outside the conflict — so conflicts that are only a few lines apart are joined into one
// hunk, each side showing its whole version of the region.
import { diff3Merge } from 'node-diff3'

const LINES = /^.*(\r?\n|$)/gm
const JOIN_WITHIN = 3 // conflicts separated by this many lines or fewer become one

export function mergeText(base: string, ours: string, theirs: string, ourName: string, theirName: string): { cleanMerge: boolean; mergedText: string } {
  const A = ours.match(LINES) ?? []
  const B = theirs.match(LINES) ?? []
  const parts = diff3Merge(A, base.match(LINES) ?? [], B, { excludeFalseConflicts: true })

  // Pass 1: where each part sits in ours and theirs, so joined conflicts can quote whole regions of each side.
  type Hunk = { a: [number, number]; b: [number, number] } // [start, end) line ranges
  const items: ({ ok: string[] } | { conflict: Hunk })[] = []
  for (const p of parts) {
    if (p.ok) items.push({ ok: p.ok })
    else if (p.conflict) {
      const c = p.conflict
      items.push({ conflict: { a: [c.aIndex, c.aIndex + c.a.length], b: [c.bIndex, c.bIndex + c.b.length] } })
    }
  }
  // Pass 2: join conflicts with only a short stretch between them.
  const out: typeof items = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const next = items[i + 1]
    const last = out[out.length - 1]
    if ('conflict' in it) out.push({ conflict: { a: [...it.conflict.a], b: [...it.conflict.b] } })
    else if (last && 'conflict' in last && next && 'conflict' in next && it.ok.length <= JOIN_WITHIN) {
      last.conflict.a[1] = next.conflict.a[1]
      last.conflict.b[1] = next.conflict.b[1]
      i++ // the next conflict is absorbed into this one
    } else out.push(it)
  }

  let mergedText = ''
  let cleanMerge = true
  for (const it of out) {
    if ('ok' in it) mergedText += it.ok.join('')
    else {
      cleanMerge = false
      const a = A.slice(it.conflict.a[0], it.conflict.a[1]).join('')
      const b = B.slice(it.conflict.b[0], it.conflict.b[1]).join('')
      mergedText += `<<<<<<< ${ourName}\n${a}${a && !a.endsWith('\n') ? '\n' : ''}=======\n${b}${b && !b.endsWith('\n') ? '\n' : ''}>>>>>>> ${theirName}\n`
    }
  }
  return { cleanMerge, mergedText }
}
