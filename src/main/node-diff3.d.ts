// node-diff3 ships types, but not where this tsconfig's module resolution looks for them.
declare module 'node-diff3' {
  export interface Diff3Part {
    ok?: string[]
    conflict?: { a: string[]; aIndex: number; o: string[]; oIndex: number; b: string[]; bIndex: number }
  }
  export function diff3Merge(a: string[], o: string[], b: string[], options?: { excludeFalseConflicts?: boolean }): Diff3Part[]
  // the mismatched chunks between two sequences: [offset, length] in each
  export function diffIndices<T>(a: T[], b: T[]): { buffer1: [number, number]; buffer1Content: T[]; buffer2: [number, number]; buffer2Content: T[] }[]
}
