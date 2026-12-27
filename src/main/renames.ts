// Git doesn't record renames; it guesses them afterwards: a file that disappeared and a file that appeared in the same
// change are the same file if their content is identical, or mostly the same. This is that guess, for History and
// Authors (isomorphic-git has none). Pure, so renames.check.mjs can run it.
import { countChanges, toLines } from './linediff.ts'

export interface FileRef { path: string; oid: string; text: string | null } // text: null for a binary file

const SIMILAR = 0.5            // at least half of the lines in common, like git's default
const MAX_PAIRS = 2500         // ponytail: past this many deleted × added combinations only identical files are paired

// 0..1: how much of the two texts is the same, by lines.
export function similarity(a: string, b: string): number {
  const x = toLines(a.replace(/\n$/, '')), y = toLines(b.replace(/\n$/, ''))
  if (!a.trim() || !b.trim()) return 0
  const { del } = countChanges(x, y)
  return (2 * (x.length - del)) / (x.length + y.length)
}

// added path → the deleted path it came from. Identical content first, then the most similar remaining pair.
export function pairRenames(deleted: FileRef[], added: FileRef[]): Map<string, string> {
  const out = new Map<string, string>()
  const free = new Set(deleted.map((d) => d.path))
  const byPath = new Map(deleted.map((d) => [d.path, d]))
  for (const a of added) {
    const same = deleted.find((d) => free.has(d.path) && d.oid === a.oid)
    if (same) { out.set(a.path, same.path); free.delete(same.path) }
  }
  const rest = added.filter((a) => !out.has(a.path) && a.text !== null)
  if (rest.length * free.size > MAX_PAIRS) return out
  const scored: { a: string; d: string; s: number }[] = []
  for (const a of rest) for (const d of free) { const t = byPath.get(d)!.text; if (t !== null) { const s = similarity(t, a.text as string); if (s >= SIMILAR) scored.push({ a: a.path, d, s }) } }
  for (const { a, d } of scored.sort((p, q) => q.s - p.s)) if (!out.has(a) && free.has(d)) { out.set(a, d); free.delete(d) }
  return out
}
