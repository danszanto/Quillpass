// Run: node --no-warnings src/main/blame.check.mjs
import assert from 'node:assert/strict'
import { blameLines, UNCOMMITTED } from './blame.ts'
import { lineMap, countChanges } from './linediff.ts'

// lineMap / countChanges
assert.deepEqual(lineMap(['a', 'b', 'c'], ['a', 'x', 'b', 'c']), [0, -1, 1, 2])
assert.deepEqual(lineMap(['a', 'b', 'c'], ['a', 'c']), [0, 2])
assert.deepEqual(lineMap([], ['a']), [-1])
assert.deepEqual(countChanges(['a', 'b'], ['a', 'x', 'y']), { add: 2, del: 1 })

// history: c1 (ann) "one\ntwo" ← c2 (bob) adds "three" ← c3 (ann) edits "two" → "TWO"
const texts = { c1: 'one\ntwo', c2: 'one\ntwo\nthree', c3: 'one\nTWO\nthree' }
const linear = [{ oid: 'c1', parents: [] }, { oid: 'c2', parents: ['c1'] }, { oid: 'c3', parents: ['c2'] }]
const get = (o) => texts[o] ?? null
assert.deepEqual(blameLines(get, linear, 'c3', null), ['c1', 'c3', 'c2'])
// uncommitted edits: a new first line and a changed last line
assert.deepEqual(blameLines(get, linear, 'c3', 'new\none\nTWO\nthree!'), [UNCOMMITTED, 'c1', 'c3', UNCOMMITTED])

// a merge: base m0 "a\nb"; ann (a1) changes "a"→"A"; bob (b1) appends "c"; merge mm has both, made by ann
const t2 = { m0: 'a\nb', a1: 'A\nb', b1: 'a\nb\nc', mm: 'A\nb\nc' }
const graph = [{ oid: 'm0', parents: [] }, { oid: 'a1', parents: ['m0'] }, { oid: 'b1', parents: ['m0'] }, { oid: 'mm', parents: ['a1', 'b1'] }]
assert.deepEqual(blameLines((o) => t2[o] ?? null, graph, 'mm', null), ['a1', 'm0', 'b1'], "bob's line from the other branch is credited to bob's commit, not the merge")

// file didn't exist before: everything belongs to the commit that created it
assert.deepEqual(blameLines((o) => (o === 'n2' ? 'x\ny' : null), [{ oid: 'n1', parents: [] }, { oid: 'n2', parents: ['n1'] }], 'n2', null), ['n2', 'n2'])
// a history cut off (shallow): lines credited to the oldest commit we have
assert.deepEqual(blameLines((o) => (o === 's1' ? 'q' : null), [{ oid: 's1', parents: ['gone'] }], 's1', null), ['s1'])
console.log('blame.check: ok')
