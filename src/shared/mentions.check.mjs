// Run: node --no-warnings src/shared/mentions.check.mjs
import assert from 'node:assert/strict'
import { mentionsOf, newForMe, pendingMention, splitMentions } from './mentions.ts'

assert.deepEqual(mentionsOf('hi @Bob and @ann-lee, see a@b.com and @@x'), ['bob', 'ann-lee'])
assert.deepEqual(mentionsOf('no mentions here, 5 @ 6'), [])
assert.deepEqual(splitMentions('ok @bob, thanks'), [{ text: 'ok ' }, { text: '@bob', mention: true }, { text: ', thanks' }])
assert.deepEqual(splitMentions('@bob'), [{ text: '@bob', mention: true }])
assert.deepEqual(splitMentions('plain'), [{ text: 'plain' }])
assert.deepEqual(pendingMention('thanks @bo'), { start: 7, prefix: 'bo' })
assert.deepEqual(pendingMention('@'), { start: 0, prefix: '' })
assert.equal(pendingMention('mail me@bo'), null, 'an e-mail address is not a mention')
assert.equal(pendingMention('done @bob '), null, 'a finished mention is not pending')

const at = (m) => new Date(Date.UTC(2026, 9, 4, 12, m)).toISOString()
const thread = (id, author, m, body, replies = []) => ({ id, anchor: { file: 'a.tex', line: 1, quote: '' }, author, at: at(m), body, replies: replies.map(([a, mm, b], i) => ({ id: id + i, author: a, at: at(mm), body: b })), resolved: false })
const since = at(10)
const threads = [
  thread('t1', 'ann', 20, 'Can @me look at this?'),                         // mention in a new comment
  thread('t2', 'ann', 5, 'old thread', [['bob', 30, 'reply to nobody of mine']]), // not mine
  thread('t3', 'me', 1, 'my thread', [['ann', 40, 'I agree']]),               // new reply in my thread
  thread('t4', 'ann', 1, 'theirs', [['me', 3, 'I replied'], ['bob', 50, 'later reply']]), // reply in a thread I took part in
  thread('t5', 'ann', 1, 'old mention @me', []),                             // before `since`
  thread('t6', 'me', 15, 'my own', [['me', 60, 'talking to myself @me']]),   // my own words never count
  thread('t7', 'me', 1, 'mine', [['ann', 70, 'plain reply'], ['bob', 80, 'cc @ME']])  // a mention beats a plain reply
]
const got = newForMe(threads, 'me', since)
assert.deepEqual(got, [
  { thread: 't1', reason: 'mention' }, { thread: 't3', reason: 'reply' }, { thread: 't4', reason: 'reply' }, { thread: 't7', reason: 'mention' }
])
console.log('mentions.check: ok')
