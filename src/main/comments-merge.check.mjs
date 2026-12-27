// Run: node --no-warnings src/main/comments-merge.check.mjs   (Node 24+ strips the TS types)
// The design claim: comment events are separate files, so collaborators working at the same time never produce a
// merge conflict. Tested with real git (isomorphic-git, the same library the app uses) on a throwaway repo.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { foldThreads } from '../shared/comments.ts'
import { readEvents, writeEvent } from './comments.ts'

const dir = mkdtempSync(join(tmpdir(), 'gp-merge-'))
const ann = { name: 'ann', email: 'ann@example.com' }
const bob = { name: 'bob', email: 'bob@example.com' }
const commitAll = async (message, author) => {
  for (const [file, head, workdir] of await git.statusMatrix({ fs, dir })) {
    if (head === 1 && workdir === 1) continue
    if (workdir === 0) await git.remove({ fs, dir, filepath: file }); else await git.add({ fs, dir, filepath: file })
  }
  return git.commit({ fs, dir, message, author })
}
const anchor = { file: 'main.tex', line: 4, quote: 'wraps around' }

// base: a paper and one comment thread by ann
await git.init({ fs, dir, defaultBranch: 'main' })
writeFileSync(join(dir, 'main.tex'), 'hello\n')
writeEvent(dir, { id: 't1', thread: 't1', kind: 'comment', author: 'ann', at: '2026-10-02T10:00:00Z', body: 'Is this clear?', anchor })
await commitAll('base', ann)

// ann and bob each work on their own copy of the same state, at the same time
await git.branch({ fs, dir, ref: 'bob' })
writeEvent(dir, { id: 'r-ann', thread: 't1', kind: 'reply', author: 'ann', at: '2026-10-02T10:10:00Z', body: 'I will reword it.' })
writeEvent(dir, { id: 'c-ann', thread: 'c-ann', kind: 'comment', author: 'ann', at: '2026-10-02T10:11:00Z', body: 'New thread from ann', anchor: { ...anchor, line: 9, quote: '' } })
await commitAll('ann comments', ann)

await git.checkout({ fs, dir, ref: 'bob' })
writeEvent(dir, { id: 'r-bob', thread: 't1', kind: 'reply', author: 'bob', at: '2026-10-02T10:12:00Z', body: 'Looks fine to me.' })
writeEvent(dir, { id: 'x-bob', thread: 't1', kind: 'resolve', author: 'bob', at: '2026-10-02T10:13:00Z' })
writeEvent(dir, { id: 'c-bob', thread: 'c-bob', kind: 'comment', author: 'bob', at: '2026-10-02T10:14:00Z', body: 'New thread from bob', anchor: { ...anchor, line: 2, quote: '' } })
await commitAll('bob comments', bob)

// merging ann's branch into bob's: git's default is to ABORT on any conflict (it throws), so a clean return is the proof
const result = await git.merge({ fs, dir, ours: 'bob', theirs: 'main', author: bob })
assert.ok(result.oid || result.alreadyMerged, 'merge returned')
await git.checkout({ fs, dir, ref: 'bob', force: true })

const threads = foldThreads(readEvents(dir))
assert.deepEqual(threads.map((t) => t.id).sort(), ['c-ann', 'c-bob', 't1'], 'every thread from both collaborators survives')
const t1 = threads.find((t) => t.id === 't1')
assert.deepEqual(t1.replies.map((r) => `${r.author}: ${r.body}`), ['ann: I will reword it.', 'bob: Looks fine to me.'], 'both replies on the shared thread, in time order')
assert.equal(t1.resolved, true)                                         // bob's resolve came through
assert.equal(t1.resolvedBy, 'bob')
console.log('comments-merge.check: ok (a real git merge of concurrent activity on the same thread had no conflict)')
