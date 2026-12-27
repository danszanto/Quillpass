// Run: node --no-warnings src/shared/grammar.check.mjs
import assert from 'node:assert/strict'
import { grammarIssues } from './grammar.ts'

const R = String.raw
// [the flagged text, the first suggestion] for each issue
const found = (t) => grammarIssues(t).map((i) => [t.slice(i.start, i.end), i.replacements[0]])
const none = (t, why) => assert.deepEqual(found(t), [], why + ': ' + JSON.stringify(found(t)))

// repeated words
assert.deepEqual(found('We measured the the field.'), [[' the', '']])
assert.deepEqual(found('We measured the\nthe field.'), [['\nthe', '']], 'across a line break')
none('We know that that works and they had had enough.', 'doubles that are English')
none('the\n\nthe', 'not across a paragraph')
none(R`the \textbf{the}`, 'not when something sits between them')

// a / an
assert.deepEqual(found('This is a example and an test.'), [['a', 'an'], ['an', 'a']])
assert.deepEqual(found('A apple. An pear.'), [['A', 'An'], ['An', 'A']], 'keeps the capital')
none('a unique result, a user, a European grant, a one-off, an hour, an honest error, an umbrella, an unusual case', 'the usual exceptions')
none('an MRI scan and a NASA probe', 'acronyms are left alone')
none('a 3D model and an 8-bit value', 'numbers are left alone')

// sentence capitals
assert.deepEqual(found('It works. the field is weak.'), [['t', 'T']])
assert.deepEqual(found('Does it? yes.'), [['y', 'Y']])
none('See e.g. the field, i.e. the strong one, and Smith et al. found it in Fig. 3. later in Sec. 2 too.', 'abbreviations')
none(R`as shown in \cite{x}. the`, 'something between them: not sure, so silent')
none('in 2020. the', 'after a number')
none(R`where $x$. the`, 'after maths')

// spacing
assert.deepEqual(found('red,green and blue'), [[',', ', ']])
none('1,000 samples and x,y and e.g.,', 'numbers, single letters')
assert.deepEqual(found('the results , which'), [[' ,', ',']])
assert.deepEqual(found('the end .'), [])
assert.deepEqual(found('the end . Next'), [[' .', '.']])
none(R`see Fig.~3 and Sec.\ 2`, 'LaTeX spacing')
none('wait ... then', 'an ellipsis')
assert.deepEqual(found('red,, green'), [[',,', ',']])

// confusions
assert.deepEqual(found('We could of known.'), [['of', 'have']])
assert.deepEqual(found('It is larger then expected.'), [['then', 'than']])
none('We waited and then measured.', 'then about time')

// nothing in LaTeX code, maths or comments
none(R`\begin{equation} a a \end{equation} % the the` + '\n' + R`\cite{a,b} \label{an apple}`, 'not code')
console.log('grammar.check: ok')
