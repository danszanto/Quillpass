// Line-level comparison of two versions of a text, built on node-diff3's LCS (the same library the merge uses).
import { diffIndices } from 'node-diff3'

export const toLines = (text: string): string[] => text.split('\n')

// For each line of `b`: the index of the matching line in `a`, or -1 if the line is new in `b`.
export function lineMap(a: string[], b: string[]): number[] {
  const map = new Array<number>(b.length).fill(-1)
  let ai = 0
  let bi = 0
  for (const c of diffIndices(a, b)) {
    const [ao, al] = c.buffer1
    const [bo, bl] = c.buffer2
    while (bi < bo) map[bi++] = ai++
    ai = ao + al
    bi = bo + bl
  }
  while (bi < b.length && ai < a.length) map[bi++] = ai++
  return map
}

// How many lines went in and out between two versions.
export function countChanges(a: string[], b: string[]): { add: number; del: number } {
  let add = 0
  let del = 0
  for (const c of diffIndices(a, b)) { del += c.buffer1[1]; add += c.buffer2[1] }
  return { add, del }
}
