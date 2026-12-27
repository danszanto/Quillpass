// Run: node --no-warnings src/shared/shortcuts.check.mjs
import assert from 'node:assert/strict'
import { SHORTCUTS, clashes, comboOf, display, effective, matches, usable } from './shortcuts.ts'

const ev = (key, code, mods = {}) => ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods })

// a key press as a combo: fixed modifier order, letters and digits from the physical key, ⌘ counts as Ctrl
assert.equal(comboOf(ev('s', 'KeyS', { ctrlKey: true })), 'Ctrl+S')
assert.equal(comboOf(ev('S', 'KeyS', { metaKey: true, shiftKey: true })), 'Ctrl+Shift+S')
assert.equal(comboOf(ev('!', 'Digit1', { shiftKey: true, altKey: true })), 'Alt+Shift+1', 'the digit, not the symbol Shift makes')
assert.equal(comboOf(ev('й', 'KeyQ', { ctrlKey: true })), 'Ctrl+Q', 'another layout: the physical key')
assert.equal(comboOf(ev('Enter', 'Enter', { ctrlKey: true })), 'Ctrl+Enter')
assert.equal(comboOf(ev('F5', 'F5')), 'F5')
assert.equal(comboOf(ev('/', 'Slash', { ctrlKey: true })), 'Ctrl+/')
assert.equal(comboOf(ev(' ', 'Space', { ctrlKey: true })), 'Ctrl+Space')
assert.equal(comboOf(ev('Control', 'ControlLeft', { ctrlKey: true })), null, 'a modifier alone is not a combo yet')
assert.equal(comboOf(ev('Shift', 'ShiftLeft', { shiftKey: true })), null)

// usable: needs Ctrl or Alt, or is a function key (a bare letter would fire while typing)
for (const c of ['', 'Ctrl+S', 'Alt+Shift+1', 'F5', 'Shift+F10', 'Ctrl+Enter']) assert.ok(usable(c), c)
for (const c of ['S', 'Shift+S', 'Enter', 'Shift+Enter', 'Escape']) assert.ok(!usable(c), c)

// defaults, and the user's choices on top ('' = turned off)
const keys = effective({ compile: 'Ctrl+K', 'editor.newFigure': 'Alt+F' })
assert.equal(keys.compile, 'Ctrl+K')
assert.equal(keys['editor.newFigure'], 'Alt+F')
assert.equal(keys['comment.post'], 'Ctrl+Enter', 'untouched ones keep their default')
assert.equal(effective({ compile: '' }).compile, '', 'turned off')
assert.equal(new Set(SHORTCUTS.map((a) => a.id)).size, SHORTCUTS.length, 'ids are unique')
assert.ok(SHORTCUTS.every((a) => usable(a.key)), 'every default is usable')

// clashes: only where scopes meet; 'app' meets everything
const base = effective({})
assert.deepEqual(clashes('comment.post', 'Ctrl+Enter', base), [], 'Ctrl+Enter in a comment box and in the equation dialog: different places')
assert.deepEqual(clashes('editor.newFigure', 'Ctrl+S', base), ['Compile the paper'], 'the app-wide one reaches the editor')
assert.deepEqual(clashes('editor.newTable', 'Alt+F', effective({ 'editor.newFigure': 'Alt+F' })), ['New figure'])
assert.deepEqual(clashes('editor.newTable', 'Ctrl+F', base), ['Find (built in)'], "the editor's own keys")
assert.deepEqual(clashes('comment.post', 'Ctrl+F', base), [], "a comment box isn't the editor")
assert.deepEqual(clashes('compile', '', base), [], 'no key, no clash')
// matching a key press
assert.ok(matches(ev('s', 'KeyS', { ctrlKey: true }), 'compile', base))
assert.ok(!matches(ev('s', 'KeyS', { ctrlKey: true, shiftKey: true }), 'compile', base), 'extra modifiers: not the same combo')
assert.ok(!matches(ev('s', 'KeyS', { ctrlKey: true }), 'compile', effective({ compile: '' })), 'turned off: nothing matches')
assert.ok(!matches(ev('a', 'KeyA'), 'editor.newFigure', base), 'no key: nothing matches')
assert.equal(display('Ctrl+Shift+K'), 'Ctrl + Shift + K')
assert.equal(display(''), '—')
console.log('shortcuts.check: ok')
