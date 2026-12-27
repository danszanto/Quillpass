// Run: node --no-warnings src/main/inpaper.check.mjs
// inPaper refuses paths that leave the paper, are symbolic links, or pass through one. Creating symlinks needs
// Developer Mode or admin rights on Windows; without them the link cases are skipped (and so is the attack).
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { remote } from './gitauth.ts'
import { fs } from './paperfs.ts'
import { clearLinks, inPaper, isLink, isTaken } from './inpaper.ts'

const root = mkdtempSync(join(tmpdir(), 'gp-inpaper-'))
const outside = mkdtempSync(join(tmpdir(), 'gp-outside-'))
mkdirSync(join(root, 'sections'))
writeFileSync(join(root, 'sections', 'a.tex'), 'x')

// ordinary paths, existing or not
assert.equal(inPaper(root, 'sections/a.tex'), join(root, 'sections', 'a.tex'))
assert.equal(inPaper(root, 'figures/new/b.png'), join(root, 'figures', 'new', 'b.png'), 'parts that do not exist yet are fine')
assert.equal(inPaper(root, ''), root)
// leaving the paper
for (const bad of ['../x', 'sections/../../x', '..', join(outside, 'x')]) assert.throws(() => inPaper(root, bad), /OUTSIDE_PAPER/, bad)

// another drive or a network share, on Windows (security audit #44): refused for reading and for Restore's writes
if (process.platform === 'win32') {
  for (const bad of ['Q:/x', 'Q:x', '//server/share/x', String.raw`\\server\share\x`, String.raw`\\?\C:\x`, String.raw`\\.\pipe\x`]) {
    assert.throws(() => inPaper(root, bad), /OUTSIDE_PAPER/, bad)
    assert.throws(() => clearLinks(root, bad), /OUTSIDE_PAPER/, bad)
  }
}

// git's own folder, under any name the disk accepts for it (a name that doesn't exist here is just a new file)
mkdirSync(join(root, '.git')); writeFileSync(join(root, '.git', 'config'), 'c')
let aliases = 0
for (const name of ['.git', '.GIT', 'GIT~1', '.git::$INDEX_ALLOCATION']) {
  if (!existsSync(join(root, name, 'config'))) continue
  aliases++
  assert.throws(() => inPaper(root, name + '/config'), /GIT_DIR/, name)
}
assert.ok(aliases >= 1)
// the token goes to the paper's own address on github.com only
const { onAuth } = remote('t', 'a/b')
assert.deepEqual(onAuth('https://github.com/a/b.git'), { username: 't' })
for (const url of ['https://github.com/a/c.git', 'https://github.co%6d/a/b.git', 'https://evil.example/a/b.git', 'http://github.com/a/b.git', 'https://github.com.evil.example/x', 'https://github.com' + '@evil.example/x', 'nonsense']) assert.deepEqual(onAuth(url), { cancel: true }, url)
for (const name of ['a', '../a/b', 'a/b/c', 'a/..', 'a:b/c']) assert.throws(() => remote('t', name), /BAD_PAPER_NAME/, name)

// and neither a proxy nor an address in the paper's settings is ever used: it would get the token (security audit #43, #58)
{
  const dir = mkdtempSync(join(tmpdir(), 'gp-proxy-'))
  await git.init({ fs, dir, defaultBranch: 'main' })
  await git.addRemote({ fs, dir, remote: 'origin', url: 'https://github.co%6d/a/b.git' })
  await git.setConfig({ fs, dir, path: 'http.corsProxy', value: 'http://127.0.0.1:1' })
  await git.commit({ fs, dir, message: 'm', author: { name: 'a', email: 'a@example.com' } })
  const asked = []
  const net = { ...remote('t', 'a/b'), http: { request: async ({ url }) => { asked.push(url); throw new Error('stop') } } }
  await git.fetch({ fs, dir, remote: 'origin', ref: 'main', ...net }).catch(() => {})
  await git.push({ fs, dir, remote: 'origin', ref: 'main', ...net }).catch(() => {})
  assert.equal(asked.length, 2)
  for (const url of asked) assert.ok(url.startsWith('https://github.com/a/b.git/'), url)
}

let links = true
try {
  symlinkSync(outside, join(root, 'out'), 'dir')        // a folder link to outside the paper
  symlinkSync(join(outside, 'f'), join(root, 'f.tex'))  // a file link (its target needn't exist)
} catch { links = false }
if (links) {
  assert.throws(() => inPaper(root, 'out'), /SYMLINK/, 'the link itself')
  assert.throws(() => inPaper(root, 'out/secret'), /SYMLINK/, 'a path through it')
  assert.throws(() => inPaper(root, 'out/new/x.cmd'), /SYMLINK/, 'a new file through it')
  assert.throws(() => inPaper(root, 'f.tex'), /SYMLINK/, 'a file link')
  assert.ok(isLink(join(root, 'out')) && isLink(join(root, 'f.tex')) && !isLink(join(root, 'sections')))
  assert.ok(isTaken(join(root, 'f.tex')) && !existsSync(join(root, 'f.tex')), 'a link to nowhere still takes the name')
  // clearLinks (Restore): a link in the way is removed, its target untouched, and the path is then safe
  writeFileSync(join(outside, 'f'), 'outside file')
  writeFileSync(join(outside, 'keep'), 'outside folder file')
  assert.equal(clearLinks(root, 'f.tex'), join(root, 'f.tex'))
  assert.ok(!isLink(join(root, 'f.tex')) && readFileSync(join(outside, 'f'), 'utf8') === 'outside file', 'the file link is gone, its target is not')
  assert.equal(clearLinks(root, 'out/new.tex'), join(root, 'out', 'new.tex'))
  assert.ok(!existsSync(join(root, 'out')) && existsSync(join(outside, 'keep')), 'the folder link is gone, its folder is not')
  assert.throws(() => clearLinks(root, '../x'), /OUTSIDE_PAPER/)
  console.log(`inpaper.check: ok (${aliases} name(s) for .git)`)
} else console.log('inpaper.check: ok (symlinks not allowed here: link cases skipped)')
