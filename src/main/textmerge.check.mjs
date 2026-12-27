// Run: node --no-warnings src/main/textmerge.check.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mergeText } from './textmerge.ts'

const f = (n) => readFileSync(new URL(`./fixtures/merge/${n}.tex`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const [base, ours, theirs] = [f('base'), f('ours'), f('theirs')]

// The real case that exposed the old behaviour: ours added lines among blank lines, theirs edited nearby lines.
const r = mergeText(base, ours, theirs, 'main', 'origin/main')
assert.equal(r.cleanMerge, false)
const hunks = [...r.mergedText.matchAll(/<<<<<<< main\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> origin\/main\n/g)]
assert.equal(hunks.length, 1, 'one hunk, not two')
assert.ok(hunks[0][2].includes('teesting. Doc. com.'), "theirs' edit is shown on theirs' side")
assert.ok(hunks[0][1].includes('teesting') && hunks[0][1].includes('test '), "ours' version is shown whole")
assert.ok(!hunks[0][2].match(/^$/) && hunks[0][2].trim() !== '', "theirs' side isn't empty")
// outside the hunk nothing is lost or doubled
const outside = r.mergedText.replace(hunks[0][0], '')
assert.equal((outside.match(/teesting/g) ?? []).length, 0)
assert.ok(outside.includes('Whatup this is a test') && outside.includes('\end{document}'))

// plain cases
assert.deepEqual(mergeText('a\nb\nc\n', 'a\nB\nc\n', 'a\nb\nc\n', 'o', 't'), { cleanMerge: true, mergedText: 'a\nB\nc\n' })
assert.deepEqual(mergeText('a\nb\nc\n', 'A\nb\nc\n', 'a\nb\nC\n', 'o', 't'), { cleanMerge: true, mergedText: 'A\nb\nC\n' })
const c = mergeText('a\nb\nc\n', 'a\nX\nc\n', 'a\nY\nc\n', 'o', 't')
assert.equal(c.cleanMerge, false)
assert.equal(c.mergedText, 'a\n<<<<<<< o\nX\n=======\nY\n>>>>>>> t\nc\n')
// a side that deletes the lines
const d = mergeText('a\nb\nc\n', 'a\nX\nc\n', 'a\nc\n', 'o', 't')
assert.equal(d.mergedText, 'a\n<<<<<<< o\nX\n=======\n>>>>>>> t\nc\n')
console.log('textmerge.check: ok')
