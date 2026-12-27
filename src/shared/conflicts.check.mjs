// Run: node src/shared/conflicts.check.mjs   (Node 24+ strips the TS types)
import assert from 'node:assert/strict'
import { parseConflicts, resolveText, hasConflicts, findBlocks, pickLines } from './conflicts.ts'

// Real isomorphic-git output: two conflicts, the second glued because "ours" has no trailing newline.
const text = 'one\n<<<<<<< main\nTWO-local\n=======\nTWO-remote\n>>>>>>> origin/main\nthree\nfour\nfive\n<<<<<<< main\nSIX-local\nseven=======\nSIX-remote\nseven\n>>>>>>> origin/main\n'
const segs = parseConflicts(text)
const hunks = segs.filter((s) => s.type === 'conflict')
assert.equal(hunks.length, 2)
assert.deepEqual([hunks[0].ours, hunks[0].theirs, hunks[0].line], ['TWO-local\n', 'TWO-remote\n', 2])
assert.deepEqual([hunks[1].ours, hunks[1].theirs], ['SIX-local\nseven', 'SIX-remote\nseven\n'])
assert.equal(resolveText(segs, { 0: 'TWO-local\n', 1: 'SIX-remote\nseven\n' }), 'one\nTWO-local\nthree\nfour\nfive\nSIX-remote\nseven\n')

// base section (diff3 style) is dropped; CRLF survives; clean text has no conflicts
const diff3 = 'a\r\n<<<<<<< ours\r\nX\r\n||||||| base\r\nB\r\n=======\r\nY\r\n>>>>>>> theirs\r\nz\r\n'
const d = parseConflicts(diff3).find((s) => s.type === 'conflict')
assert.deepEqual([d.ours, d.theirs], ['X\r\n', 'Y\r\n'])
assert.equal(hasConflicts('plain\ntext\n'), false)
assert.equal(resolveText(parseConflicts('plain\ntext\n'), {}), 'plain\ntext\n')

// unterminated block stays as text and round-trips
const broken = 'a\n<<<<<<< x\nb\n'
assert.equal(hasConflicts(broken), false)
assert.equal(resolveText(parseConflicts(broken), {}), broken)
// block positions for the editor-style resolver
const doc = 'a\n<<<<<<< main\nX\nY\n=======\nZ\n>>>>>>> origin/main\nb\n<<<<<<< main\n=======\nW\n>>>>>>> origin/main\n'
const blocks = findBlocks(doc)
assert.deepEqual(blocks, [{ start: 2, mid: 5, end: 7 }, { start: 9, mid: 10, end: 12 }])
const dl = doc.split('\n')
assert.deepEqual(pickLines(dl, blocks[0], 'ours'), ['X', 'Y'])
assert.deepEqual(pickLines(dl, blocks[0], 'theirs'), ['Z'])
assert.deepEqual(pickLines(dl, blocks[0], 'both'), ['X', 'Y', 'Z'])
assert.deepEqual(pickLines(dl, blocks[1], 'ours'), [])
assert.deepEqual(findBlocks('a\r\n<<<<<<< x\r\nq\r\n=======\r\nr\r\n>>>>>>> y\r\n'), [{ start: 2, mid: 4, end: 6 }])
console.log('conflicts.check: ok')
