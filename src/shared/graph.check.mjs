// Run: node --no-warnings src/shared/graph.check.mjs
import assert from 'node:assert/strict'
import { layoutGraph } from './graph.ts'

const c = (oid, ...parents) => ({ oid, parents })

// a straight line: one lane, every parent straight down
let rows = layoutGraph([c('c', 'b'), c('b', 'a'), c('a')])
assert.deepEqual(rows.map((r) => r.lane), [0, 0, 0])
assert.deepEqual(rows.map((r) => r.parents), [[0], [0], []], 'the root has no parent line')
assert.ok(rows.every((r) => r.through.length === 0 && r.joining.length === 0))

// a branch and a merge:   m(b1,b2) ← b2 ← base,  b1 ← base       (newest first: m, b2, b1, base)
rows = layoutGraph([c('m', 'b1', 'b2'), c('b2', 'base'), c('b1', 'base'), c('base')])
assert.equal(rows[0].lane, 0)
assert.deepEqual(rows[0].parents, [0, 1], 'the merge continues in lane 0 and opens lane 1 for its second parent')
assert.equal(rows[1].lane, 1, 'the merged branch sits in its own lane')
assert.deepEqual(rows[1].through, [0], 'while lane 0 runs past it')
assert.equal(rows[2].lane, 0)
assert.deepEqual(rows[2].through, [1], 'and lane 1 runs past b1')
assert.equal(rows[3].lane, 0)
assert.deepEqual(rows[3].joining, [1], 'both branches meet again at the base commit')
assert.equal(rows[3].lanes, 2)

// a lane is reused once it has closed
rows = layoutGraph([c('m', 'b1', 'b2'), c('b2', 'base'), c('b1', 'base'), c('base', 'old'), c('old', 'older')])
assert.deepEqual(rows.slice(3).map((r) => r.lane), [0, 0])
assert.equal(rows[4].through.length, 0)

// a merge whose second parent is already being waited for joins that lane instead of opening a new one
rows = layoutGraph([c('x', 'a', 'b'), c('y', 'b'), c('a', 'r'), c('b', 'r'), c('r')])
assert.ok(rows[0].parents.length === 2 && rows[0].parents[1] >= 1)
assert.equal(rows.at(-1).oid, 'r')

// every row says how wide the graph is there, and every referenced lane fits
for (const r of layoutGraph([c('m', 'b1', 'b2'), c('b2', 'base'), c('b1', 'base'), c('base')])) {
  for (const l of [r.lane, ...r.through, ...r.joining, ...r.parents]) assert.ok(l < r.lanes, `lane ${l} fits in ${r.lanes}`)
}
// an empty history is fine
assert.deepEqual(layoutGraph([]), [])
// the newest commit has nothing above it; everything that is reached from a child does
assert.deepEqual(layoutGraph([c('c', 'b'), c('b', 'a'), c('a')]).map((r) => r.top), [false, true, true])
console.log('graph.check: ok')
