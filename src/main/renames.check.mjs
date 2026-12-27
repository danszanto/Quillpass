// Run: node --no-warnings src/main/renames.check.mjs
import assert from 'node:assert/strict'
import { pairRenames, similarity } from './renames.ts'

const f = (path, oid, text) => ({ path, oid, text })
const para = (n) => Array.from({ length: n }, (_, i) => `line number ${i} of the paper`).join('\n') + '\n'

assert.equal(similarity(para(10), para(10)), 1)
assert.ok(similarity(para(10), para(10).replace('line number 3 of the paper', 'changed')) > 0.85)
assert.ok(similarity(para(10), para(4) + 'x\ny\nz\nw\nv\nu\n') < 0.6 && similarity('', 'x') === 0)

// identical content: a plain move
let m = pairRenames([f('intro.tex', 'o1', para(5))], [f('sections/intro.tex', 'o1', para(5))])
assert.deepEqual([...m], [['sections/intro.tex', 'intro.tex']])
// moved and edited a little
m = pairRenames([f('a.tex', 'o1', para(10))], [f('b.tex', 'o2', para(10).replace('line number 3', 'edited 3'))])
assert.deepEqual([...m], [['b.tex', 'a.tex']])
// moved and rewritten: not a rename
assert.equal(pairRenames([f('a.tex', 'o1', para(10))], [f('b.tex', 'o2', 'completely\ndifferent\ntext\n')]).size, 0)
// two files, each paired with its own twin, regardless of order; a new file with no twin stays new
m = pairRenames(
  [f('x.tex', 'ox', para(6)), f('y.tex', 'oy', para(6).replace(/number/g, 'figure'))],
  [f('new/y.tex', 'oy2', para(6).replace(/number/g, 'figure') + 'extra\n'), f('new/x.tex', 'ox', para(6)), f('fresh.tex', 'of', 'nothing like the others\n')])
assert.deepEqual([...m].sort(), [['new/x.tex', 'x.tex'], ['new/y.tex', 'y.tex']])
// binary files (text null) pair only when identical
assert.equal(pairRenames([f('a.png', 'p1', null)], [f('img/a.png', 'p1', null)]).get('img/a.png'), 'a.png')
assert.equal(pairRenames([f('a.png', 'p1', null)], [f('img/a.png', 'p2', null)]).size, 0)
// one deleted file can't be the source of two added ones
assert.equal(pairRenames([f('a.tex', 'o1', para(5))], [f('b.tex', 'o1', para(5)), f('c.tex', 'o1', para(5))]).size, 1)
console.log('renames.check: ok')
