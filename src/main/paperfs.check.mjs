// Run: node --no-warnings src/main/paperfs.check.mjs
// A co-author's links never become links, and git never writes through one that is there. On a disk that ignores case a
// link "Foo" and a file "foo" are one name, which is how a pull used to write outside the paper (security audit #39).
import assert from 'node:assert/strict'
import nodeFs, { existsSync, lstatSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { fs } from './paperfs.ts'

const author = { name: 'Ann', email: 'ann@example.com' }
const tmp = (n) => mkdtempSync(join(tmpdir(), `qp-paperfs-${n}-`))
const clean = async (dir) => (await git.statusMatrix({ fs, dir })).every(([, h, w, s]) => h === 1 && w === 1 && s === 1)
const commit = async (dir, ref, parent, files) => git.commit({
  fs, dir, ref, parent, author, message: 'm',
  tree: await git.writeTree({ fs, dir, tree: await Promise.all(files.map(async ([path, mode, text]) => ({ path, mode, type: 'blob', oid: await git.writeBlob({ fs, dir, blob: Buffer.from(text) }) }))) })
})
// a paper with a link in its first commit, and a pull that adds a file of the same name in another case
const paper = async (target) => {
  const dir = tmp('paper')
  await git.init({ fs, dir, defaultBranch: 'main' })
  const first = await commit(dir, 'refs/heads/main', [], [['Foo', '120000', target], ['main.tex', '100644', 'a']])
  await commit(dir, 'refs/remotes/origin/main', [first], [['Foo', '120000', target], ['foo', '100644', 'EVIL'], ['main.tex', '100644', 'b']])
  return dir
}
const pull = async (dir) => { await git.merge({ fs, dir, ours: 'main', theirs: 'refs/remotes/origin/main', author }); await git.checkout({ fs, dir, ref: 'main' }) }

const victim = join(tmp('out'), 'victim.txt')
writeFileSync(victim, 'mine')
const target = victim.replaceAll('\\', '/')
{
  const dir = await paper(target)
  await git.checkout({ fs, dir, ref: 'main' })
  assert.ok(lstatSync(join(dir, 'Foo')).isFile(), 'a link is checked out as a file')
  assert.equal(readFileSync(join(dir, 'Foo'), 'utf8'), target, 'holding where it pointed')
  assert.ok(await clean(dir), 'and git sees nothing changed')
  await pull(dir)
  assert.equal(readFileSync(victim, 'utf8'), 'mine')
  assert.equal(readFileSync(join(dir, 'main.tex'), 'utf8'), 'b', 'the pull itself went through')
}

// a paper downloaded by an earlier version, with a real link in it
let links = true
try { symlinkSync(victim, join(tmp('try'), 'l')) } catch { links = false }
if (links) {
  const dir = await paper(target)
  await git.checkout({ fs: nodeFs, dir, ref: 'main' })
  assert.ok(lstatSync(join(dir, 'Foo')).isSymbolicLink(), 'the old copy has a link')
  assert.ok(await clean(dir))
  await pull(dir)
  assert.equal(readFileSync(victim, 'utf8'), 'mine', 'nothing is written through it')
  if (existsSync(join(dir, 'FOO'))) assert.ok(!lstatSync(join(dir, 'foo')).isSymbolicLink())
}

// Windows looks a link's target up when the link is made: a link to a server must not make it call there (#42). A named
// pipe on this computer stands in for the server.
if (process.platform === 'win32') {
  const name = `qp-paperfs-${process.pid}`
  let calls = 0
  const server = createServer((s) => { calls++; s.on('error', () => {}); s.destroy() })
  await new Promise((r) => server.listen(`\\\\.\\pipe\\${name}`, r))
  await git.checkout({ fs, dir: await paper(`//localhost/pipe/${name}`), ref: 'main' })
  await new Promise((r) => setTimeout(r, 200))
  server.close()
  assert.equal(calls, 0, 'checking out a link to a network path called the server')
}
console.log(`paperfs.check: ok${links ? '' : ' (existing links skipped: cannot create one here)'}`)
