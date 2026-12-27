// Run: node --no-warnings src/shared/textmap.check.mjs   (Node 24+ strips the TS types)
import assert from 'node:assert/strict'
import { fold, foldSource, locate } from './textmap.ts'

const find = (source, selected, prefer) => {
  const hit = locate(source, selected, { from: 0, to: source.length }, prefer)
  return hit && source.slice(hit.start, hit.end)
}

// markup between the words doesn't matter; the match runs from the first selected character to the last
assert.equal(find('Hello \\textbf{brave} new world', 'brave new'), 'brave} new')
assert.equal(find('Alpha \\label{x} beta', 'Alpha beta'), 'Alpha \\label{x} beta')       // a non-typeset argument is skipped
assert.equal(find('see \\emph{very} \\cite{key,other} and more', 'very and more'), 'very} \\cite{key,other} and more')

// comments are not typeset, so a word inside one never matches
assert.equal(find('foo % brave\nbar brave', 'brave'), 'brave')
assert.equal(locate('foo % brave\nbar brave', 'brave', { from: 0, to: 21 }).start, 16)    // the second one, not the comment
assert.equal(find('% only a comment', 'comment'), null)
assert.equal(find('100\\% sure', '100 sure'), '100\\% sure')                              // \% is a character, not a comment

// PDF text is normalised: ligatures, curly quotes, dashes, line breaks and hyphenation at a line end
assert.equal(find('the final flow', 'the ﬁnal ﬂow'), 'the final flow')
assert.equal(find("he said ``quoted'' text", '“quoted” text'), "quoted'' text")
assert.equal(find('an international effort', 'inter-\nnational effort'), 'international effort')
assert.equal(find('well-known fact', 'well – known fact'), 'well-known fact')
assert.equal(find('caf\\\'e au lait', 'café au lait'), "caf\\'e au lait")                  // accents fold away

// several matches: the one closest to the hint wins; with no hint, the first
const src = 'the cat and the cat sat'
assert.equal(locate(src, 'cat', { from: 0, to: src.length }, 17).start, 16)
assert.equal(locate(src, 'cat', { from: 0, to: src.length }, 2).start, 4)
assert.equal(locate(src, 'cat', { from: 0, to: src.length }).start, 4)
// the search window limits where it looks
assert.equal(locate(src, 'cat', { from: 10, to: src.length }).start, 16)

// text that isn't in the source verbatim (a cited number, an equation) → null, so the caller falls back to whole lines
assert.equal(find('as shown in \\cite{smith} we find', 'as shown in [1] we find'), null)
assert.equal(find('anything', ''), null)
assert.equal(find('anything', '— ? !'), null)

assert.deepEqual(fold('Ab-1é'), { s: 'ab1e', map: [0, 1, 3, 4] })
assert.equal(foldSource('\\textbf{a}~b').s, 'ab')
console.log('textmap.check: ok')
