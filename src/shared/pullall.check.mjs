// Run: node --no-warnings src/shared/pullall.check.mjs
import assert from 'node:assert/strict'
import { summarizePullAll } from './pullall.ts'

const it = (name, status, extra = {}) => ({ fullName: `me/${name}`, status, ...extra })
assert.equal(summarizePullAll([]), 'No downloaded papers to pull.')
assert.equal(summarizePullAll([it('a', 'up-to-date'), it('b', 'up-to-date')]), 'All 2 papers up to date.')
assert.equal(summarizePullAll([it('a', 'up-to-date')]), 'All 1 paper up to date.')
assert.equal(summarizePullAll([it('a', 'updated', { commits: 1 }), it('b', 'updated', { commits: 3 }), it('c', 'up-to-date')]), 'Pulled 2 papers (4 new commits).')
assert.equal(summarizePullAll([it('a', 'updated', { commits: 1 })]), 'Pulled 1 paper (1 new commit).')
const mixed = summarizePullAll([it('a', 'updated', { commits: 2 }), it('b', 'dirty'), it('c', 'diverged'), it('d', 'error', { error: 'x' })])
assert.ok(mixed.includes('Pulled 1 paper') && mixed.includes('Skipped b: unsaved changes') && mixed.includes('c changed in both places') && mixed.includes("Couldn't pull d"), mixed)
assert.ok(summarizePullAll(['p', 'q', 'r', 's', 't'].map((n) => it(n, 'dirty'))).includes('p, q, r and 2 more'))
console.log('pullall.check: ok')
