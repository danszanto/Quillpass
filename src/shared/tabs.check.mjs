// Run: node --no-warnings src/shared/tabs.check.mjs
import assert from 'node:assert/strict'
import { closeTab, openTab, pruneTabs, readTabs, renameTabs, tabLabels } from './tabs.ts'

// opening adds once, at the end
assert.deepEqual(openTab([], 'main.tex'), ['main.tex'])
assert.deepEqual(openTab(['main.tex', 'refs.bib'], 'main.tex'), ['main.tex', 'refs.bib'], 'already open: unchanged')
assert.deepEqual(openTab(['main.tex'], 'sections/intro.tex'), ['main.tex', 'sections/intro.tex'])

// closing
const t = ['a.tex', 'b.tex', 'c.tex']
assert.deepEqual(closeTab(t, 'b.tex', 'b.tex'), { tabs: ['a.tex', 'c.tex'], next: 'c.tex' }, 'the active one: show its right neighbour')
assert.deepEqual(closeTab(t, 'c.tex', 'c.tex'), { tabs: ['a.tex', 'b.tex'], next: 'b.tex' }, 'the last one: show the left neighbour')
assert.deepEqual(closeTab(['a.tex'], 'a.tex', 'a.tex'), { tabs: [], next: null }, 'the only one: nothing left to show')
assert.deepEqual(closeTab(t, 'a.tex', 'c.tex'), { tabs: ['b.tex', 'c.tex'] }, 'another one: what shows stays')
assert.deepEqual(closeTab(t, 'x.tex', 'a.tex'), { tabs: t }, 'not a tab: nothing')

// renames and deletions
assert.deepEqual(renameTabs(['main.tex', 'sections/intro.tex', 'refs.bib'], 'sections', 'chapters'), ['main.tex', 'chapters/intro.tex', 'refs.bib'], 'a folder rename moves the tabs inside it')
assert.deepEqual(renameTabs(['main.tex'], 'main.tex', 'paper.tex'), ['paper.tex'])
const kept = ['a.tex', 'b.tex']
assert.equal(pruneTabs(kept, () => true), kept, 'nothing gone: the same array')
assert.deepEqual(pruneTabs(['a.tex', 'gone.tex', 'b.tex'], (p) => p !== 'gone.tex'), ['a.tex', 'b.tex'])

// labels
assert.deepEqual(tabLabels(['main.tex', 'sections/intro.tex']), { 'main.tex': 'main.tex', 'sections/intro.tex': 'intro.tex' })
assert.deepEqual(tabLabels(['intro.tex', 'old/intro.tex', 'a/b/intro.tex']), { 'intro.tex': 'intro.tex — top level', 'old/intro.tex': 'intro.tex — old', 'a/b/intro.tex': 'intro.tex — b' }, 'same names: their folders tell them apart')

// the saved list
assert.deepEqual(readTabs('["a.tex","b.tex","a.tex"]'), ['a.tex', 'b.tex'])
assert.deepEqual(readTabs(null), [])
assert.deepEqual(readTabs('not json'), [])
assert.deepEqual(readTabs('{"a":1}'), [])
assert.deepEqual(readTabs('["a.tex", 3, ""]'), ['a.tex'])
console.log('tabs.check: ok')
