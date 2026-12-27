// Run: node --no-warnings src/shared/ping.check.mjs
import assert from 'node:assert/strict'
import { PING_MESSAGE_MAX, cleanPingMessage, pingBody } from './ping.ts'

assert.equal(pingBody('bob', 'Ann Lee'), '@bob — Ann Lee is pinging you from Quillpass.')
assert.equal(pingBody('bob', 'Ann Lee', '   '), '@bob — Ann Lee is pinging you from Quillpass.', 'a blank message adds nothing')
assert.equal(pingBody('bob', 'Ann', 'Your turn on section 3!'), '@bob — Ann is pinging you from Quillpass.\n\n> Your turn on section 3!')
assert.equal(pingBody('bob', '', 'hi'), '@bob — a collaborator is pinging you from Quillpass.\n\n> hi')

// one line, capped
assert.equal(cleanPingMessage('line one\n\nline   two\t!'), 'line one line two !')
assert.equal(cleanPingMessage('x'.repeat(1000)).length, PING_MESSAGE_MAX)

// it can't mention anyone else or link an issue
const sneaky = cleanPingMessage('cc @octocat and @everyone, see #12 and issue#5')
assert.ok(!/@[A-Za-z]/.test(sneaky), 'no live @mention survives: ' + JSON.stringify(sneaky))
assert.ok(!/(^|\s)#\d/.test(sneaky), 'no live #12 reference survives')
assert.ok(sneaky.includes('octocat') && sneaky.includes('#​12'), 'the words stay readable')
assert.ok(pingBody('bob', 'Ann', 'hey @carol').startsWith('@bob'), 'only the addressee is mentioned')
assert.equal((pingBody('bob', 'Ann', 'hey @carol').match(/@[A-Za-z]/g) ?? []).length, 1)
console.log('ping.check: ok')
