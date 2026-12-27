// Run: node --no-warnings src/shared/todos.check.mjs
import assert from 'node:assert/strict'
import { todosIn } from './todos.ts'

const R = String.raw

// .tex: % TODO / % FIXME comments (any case, after code too), todonotes' \todo{}, not an escaped \%
assert.deepEqual(todosIn([
  '% TODO: write the lit review',
  R`Some text. %FIXME check this number`,
  '%% todo - tighten the abstract',
  R`50\% TODO is not a comment here`,
  R`A claim.\todo[inline]{cite something} More.`,
  R`% \todo{commented out, but the TODO comment rule does not match it}`,
  '% TODOS are not a tag',
  'plain line'
].join('\n'), 'tex'), [
  { line: 1, tag: 'TODO', text: 'write the lit review' },
  { line: 2, tag: 'FIXME', text: 'check this number' },
  { line: 3, tag: 'TODO', text: 'tighten the abstract' },
  { line: 5, tag: 'todo', text: 'cite something' }
])
// a bare % TODO still counts, with no text
assert.deepEqual(todosIn('% TODO', 'tex'), [{ line: 1, tag: 'TODO', text: '' }])

// notes.md: unchecked items only, with -, * or +, indented too; Windows line ends
assert.deepEqual(todosIn('# Notes\r\n- [ ] Write the intro\r\n- [x] Done already\r\n  * [ ] Nested item\r\n+ [ ]   \r\nText - [ ] not an item', 'md'), [
  { line: 2, tag: 'note', text: 'Write the intro' },
  { line: 4, tag: 'note', text: 'Nested item' }
])
console.log('todos.check: ok')
