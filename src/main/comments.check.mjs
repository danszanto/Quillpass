// Run: node --no-warnings src/main/comments.check.mjs   (Node 24+ strips the TS types)
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { foldThreads } from '../shared/comments.ts'
import { readEvents, writeEvent } from './comments.ts'

const root = mkdtempSync(join(tmpdir(), 'gp-comments-'))
const anchor = { file: 'main.tex', line: 4, quote: 'wraps around' }
const first = { id: 'a1', thread: 'a1', kind: 'comment', author: 'ann', at: '2026-10-02T10:00:00Z', body: 'Is this clear?', anchor }

assert.deepEqual(readEvents(root), [])                                     // no comments folder yet
writeEvent(root, first)
writeEvent(root, { id: 'r1', thread: 'a1', kind: 'reply', author: 'bob', at: '2026-10-02T10:05:00Z', body: 'Yes.' })
const file = join(root, '.quillpass', 'comments', 'a1', 'a1.json')
assert.equal(existsSync(file), true)
assert.match(readFileSync(file, 'utf8'), /\n$/)                              // tidy, newline-terminated, one event per file

// an event is immutable: writing the same id again refuses instead of overwriting
assert.throws(() => writeEvent(root, { ...first, body: 'changed' }), /EEXIST/)
assert.equal(readFileSync(file, 'utf8').includes('changed'), false)
// invalid events never reach disk
assert.throws(() => writeEvent(root, { ...first, id: '../evil', thread: '../evil' }), /INVALID_EVENT/)

// two "collaborators" add different files at the same time and a merge is just the union — no conflict possible
const other = mkdtempSync(join(tmpdir(), 'gp-comments-other-'))
writeEvent(other, { id: 'r9', thread: 'a1', kind: 'reply', author: 'cy', at: '2026-10-02T10:06:00Z', body: 'Agree.' })
mkdirSync(join(root, '.quillpass', 'comments', 'a1'), { recursive: true })
writeFileSync(join(root, '.quillpass', 'comments', 'a1', 'r9.json'), readFileSync(join(other, '.quillpass', 'comments', 'a1', 'r9.json')))
const [thread] = foldThreads(readEvents(root))
assert.deepEqual(thread.replies.map((r) => `${r.author}: ${r.body}`), ['bob: Yes.', 'cy: Agree.'])

// junk in the folder is ignored: not JSON, a stray file, a file filed under the wrong thread or name
writeFileSync(join(root, '.quillpass', 'comments', 'a1', 'broken.json'), '{ not json')
writeFileSync(join(root, '.quillpass', 'comments', 'a1', 'notes.txt'), 'hello')
mkdirSync(join(root, '.quillpass', 'comments', 'zz'), { recursive: true })
writeFileSync(join(root, '.quillpass', 'comments', 'zz', 'r1.json'), JSON.stringify({ id: 'r1', thread: 'a1', kind: 'reply', author: 'x', at: '2026-10-02T10:07:00Z', body: 'misfiled' }))
writeFileSync(join(root, '.quillpass', 'comments', 'a1', 'renamed.json'), JSON.stringify({ id: 'r1', thread: 'a1', kind: 'reply', author: 'x', at: '2026-10-02T10:07:00Z', body: 'wrong name' }))
assert.equal(readEvents(root).length, 3)
// a renamed file: the move event is written to disk, read back, and re-points the thread
const root2 = mkdtempSync(join(tmpdir(), 'gp-comments-move-'))
writeEvent(root2, first)
writeEvent(root2, { id: 'm1', thread: 'a1', kind: 'move', author: 'bob', at: '2026-10-03T10:00:00Z', anchor: { ...anchor, file: 'sections/intro.tex' } })
assert.equal(foldThreads(readEvents(root2))[0].anchor.file, 'sections/intro.tex')

// a paper from GitPaper: events under .gitpaper/comments are read too, and one in both folders counts once
const root3 = mkdtempSync(join(tmpdir(), 'gp-comments-old-'))
const putOld = (e) => { mkdirSync(join(root3, '.gitpaper', 'comments', e.thread), { recursive: true }); writeFileSync(join(root3, '.gitpaper', 'comments', e.thread, `${e.id}.json`), JSON.stringify(e)) }
putOld(first)
putOld({ id: 'r1', thread: 'a1', kind: 'reply', author: 'bob', at: '2026-10-02T10:05:00Z', body: 'Old folder.' })
writeEvent(root3, { id: 'r2', thread: 'a1', kind: 'reply', author: 'cy', at: '2026-10-02T10:06:00Z', body: 'New folder.' })
writeEvent(root3, first)                                                     // the same event in both folders
assert.ok(existsSync(join(root3, '.quillpass', 'comments', 'a1', 'r2.json')), 'new events go to .quillpass')
assert.deepEqual(readEvents(root3).map((e) => e.id).sort(), ['a1', 'r1', 'r2'], 'both folders, a1 once')
assert.deepEqual(foldThreads(readEvents(root3))[0].replies.map((r) => r.body), ['Old folder.', 'New folder.'])
console.log('comments.check (main): ok')
