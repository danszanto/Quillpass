// Run: node --no-warnings src/shared/comments.check.mjs   (Node 24+ strips the TS types)
import assert from 'node:assert/strict'
import { COMMENTS_DIR, currentAnchor, eventPath, foldThreads, isEvent, newId } from './comments.ts'

const anchor = { file: 'main.tex', line: 4, quote: 'wraps around' }
const ev = (id, thread, kind, author, at, extra = {}) => ({ id, thread, kind, author, at, ...extra })
const t0 = ev('a1', 'a1', 'comment', 'ann', '2026-10-02T10:00:00Z', { body: 'Is this clear?', anchor })

// ── folding: replies in time order, the latest resolve/reopen wins, input order and duplicates don't matter ──
const events = [
  ev('r2', 'a1', 'reply', 'cy', '2026-10-02T10:20:00Z', { body: 'second' }),
  ev('x1', 'a1', 'resolve', 'ann', '2026-10-02T10:30:00Z'),
  t0,
  ev('r1', 'a1', 'reply', 'bob', '2026-10-02T10:10:00Z', { body: 'first' }),
  ev('o1', 'a1', 'reopen', 'bob', '2026-10-02T10:40:00Z'),
  ev('r1', 'a1', 'reply', 'bob', '2026-10-02T10:10:00Z', { body: 'first' }) // the same file merged twice
]
let [t] = foldThreads(events)
assert.deepEqual(t.replies.map((r) => r.body), ['first', 'second'])
assert.equal(t.resolved, false)                                   // resolved at 10:30, reopened at 10:40
assert.equal(foldThreads([...events, ev('x2', 'a1', 'resolve', 'cy', '2026-10-02T11:00:00Z')])[0].resolvedBy, 'cy')
// concurrent resolve and reopen with the same timestamp resolve by id, the same way on every machine
const tie = [t0, ev('b', 'a1', 'resolve', 'x', '2026-10-02T12:00:00Z'), ev('c', 'a1', 'reopen', 'y', '2026-10-02T12:00:00Z')]
assert.equal(foldThreads(tie)[0].resolved, foldThreads([...tie].reverse())[0].resolved)

// an event for an unknown thread is dropped; several threads come back oldest first
const t1 = ev('b1', 'b1', 'comment', 'bob', '2026-10-02T09:00:00Z', { body: 'earlier', anchor: { file: 'a.tex', line: 1, quote: '' } })
const folded = foldThreads([t0, t1, ev('z', 'nope', 'reply', 'q', '2026-10-02T10:00:00Z', { body: 'orphan' })])
assert.deepEqual(folded.map((x) => x.id), ['b1', 'a1'])

// ── what a file may contain ──
assert.equal(isEvent(t0), true)
assert.equal(isEvent(ev('r', 'a1', 'reply', 'bob', '2026-10-02T10:10:00Z')), false)             // a reply needs a body
assert.equal(isEvent(ev('r', 'a1', 'reply', 'bob', '2026-10-02T10:10:00Z', { body: '   ' })), false)
assert.equal(isEvent(ev('x', 'a1', 'resolve', 'bob', '2026-10-02T10:10:00Z')), true)
assert.equal(isEvent(ev('../x', 'a1', 'resolve', 'bob', '2026-10-02T10:10:00Z')), false)         // ids become file names
assert.equal(isEvent(ev('x', 'a1', 'wave', 'bob', '2026-10-02T10:10:00Z')), false)
assert.equal(isEvent(ev('x', 'a1', 'resolve', 'bob', 'yesterday')), false)
assert.equal(isEvent(ev('a2', 'a1', 'comment', 'bob', '2026-10-02T10:10:00Z', { body: 'x', anchor })), false) // a thread is named after its first event
assert.equal(isEvent(null), false)

// ── editing: only the author, latest wins, replies and the comment itself ──
const ed = (id, at, who, body, target) => ev(id, 'a1', 'edit', who, at, { body, ...(target ? { target } : {}) })
const base = [t0, ev('r1', 'a1', 'reply', 'bob', '2026-10-02T10:10:00Z', { body: 'first' })]
let e1 = foldThreads([...base, ed('e1', '2026-10-03T10:00:00Z', 'ann', 'Is this clearer?'), ed('e2', '2026-10-03T11:00:00Z', 'ann', 'Is it clear now?')])[0]
assert.equal(e1.body, 'Is it clear now?')
assert.equal(e1.editedAt, '2026-10-03T11:00:00Z')
assert.equal(foldThreads([...base, ed('e3', '2026-10-03T10:00:00Z', 'bob', 'hijacked')])[0].body, 'Is this clear?', "someone else can't edit your comment")
e1 = foldThreads([...base, ed('e4', '2026-10-03T10:00:00Z', 'bob', 'first, revised', 'r1')])[0]
assert.equal(e1.replies[0].body, 'first, revised')
assert.equal(e1.replies[0].editedAt, '2026-10-03T10:00:00Z')
assert.equal(e1.body, 'Is this clear?', 'a reply edit leaves the comment alone')
assert.equal(foldThreads([...base, ed('e5', '2026-10-03T10:00:00Z', 'ann', 'nope', 'r1')])[0].replies[0].body, 'first', "ann can't edit bob's reply")
assert.equal(isEvent(ed('e6', '2026-10-03T10:00:00Z', 'ann', '   ')), false, 'an edit needs text')
assert.equal(isEvent(ed('e7', '2026-10-03T10:00:00Z', 'ann', 'x', 'r1')), true)

// ── a renamed file: 'move' events re-point the thread, the latest wins, anchors keep their line and quote ──
const mv = (id, at, file) => ev(id, 'a1', 'move', 'ann', at, { anchor: { file, line: 4, quote: 'wraps around' } })
const moved = foldThreads([t0, mv('m1', '2026-10-03T10:00:00Z', 'intro.tex'), mv('m2', '2026-10-03T11:00:00Z', 'sections/intro.tex')])[0]
assert.equal(moved.anchor.file, 'sections/intro.tex')
assert.equal(moved.anchor.quote, 'wraps around')
assert.equal(foldThreads([mv('m1', '2026-10-03T10:00:00Z', 'x.tex')]).length, 0, 'a move for an unknown thread is dropped')
assert.equal(isEvent(mv('m1', '2026-10-03T10:00:00Z', 'x.tex')), true)
assert.equal(isEvent(ev('m1', 'a1', 'move', 'ann', '2026-10-03T10:00:00Z')), false, 'a move needs its new file')
assert.equal(eventPath({ thread: 'a1', id: 'r1' }), `${COMMENTS_DIR}/a1/r1.json`)

// ids sort by time and don't collide
assert.ok(newId(1000, 0.5) < newId(2000, 0.1))
assert.notEqual(newId(1000, 0.1), newId(1000, 0.2))

// ── delete: anyone can hide a thread or a reply ──
{
  const base = [
    ev('d1', 'd1', 'comment', 'ann', '2026-10-02T10:00:00Z', { body: 'q', anchor }),
    ev('d2', 'd1', 'reply', 'bob', '2026-10-02T10:01:00Z', { body: 'r' }),
    ev('d3', 'd1', 'reply', 'ann', '2026-10-02T10:02:00Z', { body: 's' })
  ]
  const del = (id, thread, author, at, target) => ({ id, thread, kind: 'delete', author, at, ...(target ? { target } : {}) })
  assert.equal(isEvent(del('x', 'd1', 'ann', '2026-10-02T10:03:00Z')), true)
  assert.equal(isEvent({ ...del('x', 'd1', 'ann', '2026-10-02T10:03:00Z'), target: '../x' }), false)
  assert.equal(isEvent({ ...ev('y', 'y', 'comment', 'ann', '2026-10-02T10:03:00Z', { body: 'q', anchor }), target: 'd2' }), false)
  assert.equal(foldThreads([...base, del('x1', 'd1', 'bob', '2026-10-02T10:03:00Z')]).length, 0, "someone else can delete the thread")
  assert.equal(foldThreads([...base, del('x2', 'd1', 'ann', '2026-10-02T10:03:00Z')]).length, 0, 'the author deletes the thread')
  assert.deepEqual(foldThreads([...base, del('x3', 'd1', 'bob', '2026-10-02T10:03:00Z', 'd2')])[0].replies.map((r) => r.id), ['d3'], 'a reply author deletes their reply')
  assert.deepEqual(foldThreads([...base, del('x4', 'd1', 'ann', '2026-10-02T10:03:00Z', 'd2')])[0].replies.map((r) => r.id), ['d3'], "someone else can delete a reply")
}

// ── re-anchoring after the file changes ──
const src = 'one\ntwo\nthree\nFirst paragraph wraps around the page.\nfive\n'
const at = src.indexOf('wraps around')
assert.deepEqual(currentAnchor(src, anchor), { line: 4, start: at, end: at + 'wraps around'.length })
// lines were added above: the quote is found at its new line
assert.equal(currentAnchor('new a\nnew b\n' + src, anchor).line, 6)
// the quote occurs twice: the one nearest the original line is kept
const twice = 'wraps around\n\n\n\nx\ny\nwraps around\n'
assert.equal(currentAnchor(twice, { ...anchor, line: 7 }).line, 7)
assert.equal(currentAnchor(twice, { ...anchor, line: 1 }).line, 1)
// markup in the way doesn't matter, but if the words are gone the comment is stale
assert.equal(currentAnchor('it \\emph{wraps} around', anchor).line, 1)
assert.equal(currentAnchor('something else entirely', anchor), null)
// a whole-line comment follows its line number, clamped to the file
assert.equal(currentAnchor(src, { file: 'main.tex', line: 2, quote: '' }).line, 2)
assert.equal(currentAnchor(src, { file: 'main.tex', line: 99, quote: '' }).line, 6)
console.log('comments.check: ok')
