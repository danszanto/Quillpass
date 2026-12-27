// Run: node --no-warnings src/shared/paths.check.mjs   (Node 24+ strips the TS types)
import assert from 'node:assert/strict'
import { isFullName, isUserName, isGitName, isWebLink, cleanRename, movedPath, moveTarget, cleanExistingPath, cleanNewFolder, cleanNewPath, copyName, cleanImagePath } from './paths.ts'

// ".tex" is added when there's no extension; other extensions are kept; separators are normalised
assert.equal(cleanNewPath('intro'), 'intro.tex')
assert.equal(cleanNewPath('sections/intro'), 'sections/intro.tex')
assert.equal(cleanNewPath('  sections\\methods  '), 'sections/methods.tex')
assert.equal(cleanNewPath('./figures/plot.png'), 'figures/plot.png')
assert.equal(cleanNewPath('refs2.bib'), 'refs2.bib')
assert.equal(cleanNewPath('notes.v2'), 'notes.v2')           // a dotted name already has an "extension"
assert.equal(cleanNewPath('.gitignore'), '.gitignore')       // leading dot = a dotfile, not an extension-less name

// anything that could escape the paper or break on Windows is refused with a readable reason
for (const bad of ['', '   ', '/abs/file.tex', 'C:/x.tex', 'C:\\x.tex', '../escape.tex', 'a/../b.tex', 'a//b.tex', 'sections/',
  '.git/config', 'sub/.GIT/x', 'a<b.tex', 'a:b.tex', 'q?.tex', 'trailing.', 'trailing /x.tex', 'x'.repeat(201)]) {
  assert.throws(() => cleanNewPath(bad), Error, `should reject ${JSON.stringify(bad)}`)
}
assert.throws(() => cleanNewPath('../escape.tex'), /'\.\.'/)
// folders: no extension added, trailing slash fine, same safety rules
assert.equal(cleanNewFolder('figures'), 'figures')
assert.equal(cleanNewFolder('figures/plots/'), 'figures/plots')
assert.equal(cleanNewFolder('.\\a\\b'), 'a/b')
for (const bad of ['', '  ', '/abs', 'C:/x', '../x', 'a/../b', 'a//b', '.git', 'x/.GIT', 'a:b', 'trail.']) assert.throws(() => cleanNewFolder(bad), Error, `should reject ${JSON.stringify(bad)}`)
// existing paths (delete / add-into): the root is '', anything leaving the paper or touching git is refused
assert.equal(cleanExistingPath(''), '')
assert.equal(cleanExistingPath('figures/'), 'figures')
assert.equal(cleanExistingPath('.\\a\\b.tex'), 'a/b.tex')
for (const bad of ['/abs', 'C:/x', '../x', 'a/../b', 'a//b', '.git', 'x/.GIT/y', '.gitpaper', '.gitpaper/comments', '.quillpass', '.quillpass/comments']) assert.throws(() => cleanExistingPath(bad), Error, `should reject ${JSON.stringify(bad)}`)
// renaming
assert.equal(cleanRename('a.tex', 'sections\\intro.tex'), 'sections/intro.tex')
assert.equal(cleanRename('refs.bib', 'refs'), 'refs', 'no extension is added')
for (const [from, to] of [['a.tex', 'a.tex'], ['figs', 'figs/old'], ['a.tex', '.gitpaper/x'], ['a.tex', '.quillpass/x'], ['a.tex', '../x'], ['a.tex', '']]) assert.throws(() => cleanRename(from, to), Error, 'should reject ' + to)
assert.equal(movedPath('a.tex', 'a.tex', 'b.tex'), 'b.tex')
assert.equal(movedPath('figs/x.png', 'figs', 'img/figs'), 'img/figs/x.png')
assert.equal(movedPath('figs2/x.png', 'figs', 'img'), null, 'a sibling that shares a prefix is not inside')
assert.equal(movedPath('b.tex', 'a.tex', 'c.tex'), null)
// drag and drop
assert.equal(moveTarget('main.tex', 'sections'), 'sections/main.tex')
assert.equal(moveTarget('sections/intro.tex', ''), 'intro.tex', 'out to the top level')
assert.equal(moveTarget('sections/intro.tex', 'figures'), 'figures/intro.tex')
assert.equal(moveTarget('main.tex', ''), null, 'already at the top level')
assert.equal(moveTarget('sections/intro.tex', 'sections'), null, 'already in that folder')
assert.equal(moveTarget('figs', 'figs'), null, 'a folder onto itself')
assert.equal(moveTarget('figs', 'figs/old'), null, 'a folder into its own subfolder')
assert.equal(moveTarget('figs', 'figs2'), 'figs2/figs', 'a sibling that merely shares a prefix is fine')
assert.equal(moveTarget('a/b', 'c/d'), 'c/d/b')
// duplicate
const none = () => false
assert.equal(copyName('main.tex', none), 'main_copy.tex')
assert.equal(copyName('sections/intro.tex', none), 'sections/intro_copy.tex')
assert.equal(copyName('figs.v2/plot', none), 'figs.v2/plot_copy', 'a dot in a folder name is not an extension')
assert.equal(copyName('.latexmkrc', none), '.latexmkrc_copy')
const taken = new Set(['main_copy.tex', 'main_copy2.tex'])
assert.equal(copyName('main.tex', (p) => taken.has(p)), 'main_copy3.tex')
// a pasted image's name
assert.equal(cleanImagePath('figures/plot'), 'figures/plot.png', '.png is added')
assert.equal(cleanImagePath(' figures/Plot.PNG '), 'figures/Plot.PNG')
assert.equal(cleanImagePath('a.b/shot'), 'a.b/shot.png', 'a dot in a folder is not an extension')
assert.throws(() => cleanImagePath('figures/plot.jpg'), /PNG/, 'another extension is refused')
assert.throws(() => cleanImagePath('../x'), /empty parts/, 'the usual path rules')
assert.throws(() => cleanImagePath(''), /file name/)
assert.throws(() => cleanImagePath('figures/'), /folder/, 'a folder alone is not a name')
// git's own folder under the other names a disk accepts for it, and ".." with a tail (security audit #28)
for (const bad of ['.git', '.GIT/config', 'GIT~1/config', 'git~12', '.git::$INDEX_ALLOCATION/config', '.git./x', '.git /x', '.g\u200cit/config', 'a/git~1/x']) {
  assert.throws(() => cleanExistingPath(bad), /reserved/, bad)
  assert.throws(() => cleanNewFolder(bad), Error, bad)
  assert.throws(() => cleanNewPath(bad + '/x.tex'), Error, bad)
}
for (const bad of ['.. /x', '..:x/y', '...', '.quillpass./comments/x', '.Quillpass/x', '.gitpaper::$INDEX_ALLOCATION/x']) assert.throws(() => cleanExistingPath(bad), Error, bad)
for (const ok of ['.gitignore', 'git/notes.tex', 'legit~1.tex', 'a.git', 'fig: 1.png', '.github/x']) assert.equal(cleanExistingPath(ok), ok)
assert.ok(isGitName('GIT~1') && !isGitName('.gitignore'))
// a paper's owner/repo name becomes a folder name: only what GitHub allows gets through (security audit #6)
for (const ok of ['gitpaper-example/Example-Paper', 'a/b', 'me/my.paper_v2', 'x-y/.hidden', 'me_corp/paper']) assert.ok(isFullName(ok), ok)
for (const bad of ['../x', 'a/..', 'a/.', 'a/b/c', 'a', '/b', 'a/', 'a b/c', '-a/b', 'a/b c', 'a\\b', 'a/b\\..', 'a/..\\x', '', null, 42]) assert.ok(!isFullName(bad), String(bad))
// only web and mail links are opened outside the app (security audit #5)
for (const ok of ['https://github.com/a', 'http://example.org/x', 'mailto:someone@example.org']) assert.ok(isWebLink(ok), ok)
for (const bad of ['file:///C:/Windows/System32/calc.exe', 'javascript:alert(1)', 'ms-settings:', 'vscode://x', 'smb://host/share', 'not a url', '', null]) assert.ok(!isWebLink(bad), String(bad))
for (const n of ['ann', 'Ann-1', 'ann_company']) assert.ok(isUserName(n), n)
for (const n of ['..', '', '-a', 'a/b', 'a b', 'claude[bot]', 'a'.repeat(40), null]) assert.ok(!isUserName(n), String(n))
console.log('paths.check: ok')
