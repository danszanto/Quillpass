// Run: node --no-warnings src/main/versions.check.mjs
// Named versions under both prefixes: qp/ (Quillpass) and gp/ (GitPaper). Listed, named and deleted alike; a move that
// can't reach GitHub leaves the old tag as it was.
import assert from 'node:assert/strict'
import fs, { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { remote } from './gitauth.ts'
import { clonePaper, fetchPaper } from './branch.ts'
import { fakeGitHub } from './fixtures/github.mjs'
import { createVersionLocal, deleteVersionLocal, deleteVersionRemote, listVersions, migrateVersionTags } from './versions.ts'

const dir = mkdtempSync(join(tmpdir(), 'gp-versions-'))
const offline = { ...remote('token', 'ann/p'), http: { request: async () => { throw new Error('offline') } } }
const ann = { name: 'Ann', email: 'ann@users.noreply.github.com' }
await git.init({ fs, dir, defaultBranch: 'main' })
writeFileSync(join(dir, 'main.tex'), 'x')
await git.add({ fs, dir, filepath: 'main.tex' })
const head = await git.commit({ fs, dir, message: 'Start', author: { ...ann, timestamp: 1_700_000_000 } })

// a version saved by GitPaper
await git.annotatedTag({ fs, dir, ref: 'gp/submitted', message: 'Submitted', object: head, tagger: { ...ann, timestamp: 1_700_000_100, timezoneOffset: 0 } })
let v = await listVersions(dir)
assert.deepEqual(v.map((x) => [x.name, x.label, x.oid, x.by]), [['submitted', 'Submitted', head, 'ann']], 'a gp/ version is listed')

// a new one is a qp/ tag, and doesn't reuse a slug taken under gp/
const made = await createVersionLocal(dir, 'Submitted', ann, true)
assert.equal(made.name, 'submitted-2')
assert.ok((await git.listTags({ fs, dir })).includes('qp/submitted-2'))
assert.deepEqual((await listVersions(dir)).map((x) => x.name).sort(), ['submitted', 'submitted-2'])

// no GitHub copy to push to: nothing moves, nothing is lost, and no unpushed qp/ copy is left behind
assert.equal(await migrateVersionTags(dir, offline), 0)
assert.deepEqual((await git.listTags({ fs, dir })).sort(), ['gp/submitted', 'qp/submitted-2'])

// the same slug under both prefixes (a collaborator moved it; a pull brought the new tag) is one version, and the next
// move only has the old local tag left to remove
await git.annotatedTag({ fs, dir, ref: 'qp/submitted', message: 'Submitted', object: head, tagger: { ...ann, timestamp: 1_700_000_100, timezoneOffset: 0 } })
assert.equal((await listVersions(dir)).filter((x) => x.name === 'submitted').length, 1)
assert.equal(await migrateVersionTags(dir, offline), 1)
assert.deepEqual((await git.listTags({ fs, dir })).sort(), ['qp/submitted', 'qp/submitted-2'])

// a lightweight gp/ tag (made by hand, not by Quillpass) is never moved or deleted, even beside a qp/ one
await git.tag({ fs, dir, ref: 'gp/handmade', object: head })
await git.annotatedTag({ fs, dir, ref: 'qp/handmade', message: 'Handmade', object: head, tagger: { ...ann, timestamp: 1_700_000_200, timezoneOffset: 0 } })
assert.equal(await migrateVersionTags(dir, offline), 0)
await deleteVersionLocal(dir, 'handmade') // nor when that version is removed (security audit #67)
assert.deepEqual((await git.listTags({ fs, dir })).filter((t) => t.endsWith('/handmade')), ['gp/handmade'], 'the lightweight tag is still there')
await git.deleteTag({ fs, dir, ref: 'gp/handmade' })

// deleting removes it under either name
await git.annotatedTag({ fs, dir, ref: 'gp/old', message: 'Old', object: head, tagger: { ...ann, timestamp: 1_700_000_050, timezoneOffset: 0 } })
await deleteVersionLocal(dir, 'old')
await deleteVersionLocal(dir, 'submitted')
assert.deepEqual((await git.listTags({ fs, dir })).sort(), ['qp/submitted-2'])

// ── against a real git server (git's own http-backend, standing in for GitHub) ──
const gh = await fakeGitHub()
if (gh) {
  const { sh, net } = gh
  const at = (n) => ({ ...ann, timestamp: 1_700_000_000 + n, timezoneOffset: 0 })
  const tag = (d, name, n) => git.annotatedTag({ fs, dir: d, ref: name, message: name, object: head, tagger: at(n), force: true })
  const push = (d, ref) => git.push({ fs, dir: d, remote: 'origin', ref, remoteRef: ref, force: true, ...net })

  for (const t of await git.listTags({ fs, dir })) await git.deleteTag({ fs, dir, ref: t })
  await push(dir, 'refs/heads/main')
  for (const [i, n] of ['moves', 'remade', 'removed'].entries()) { await tag(dir, `gp/${n}`, i); await push(dir, `refs/tags/gp/${n}`) }

  // named versions reach a co-author: with the download, and with a later pull
  const bob = mkdtempSync(join(tmpdir(), 'gp-bob-'))
  await clonePaper(bob, net)
  assert.equal((await listVersions(bob)).length, 3, 'a download brings the versions')
  await tag(dir, 'qp/later', 9); await push(dir, 'refs/tags/qp/later')
  await fetchPaper(bob, net)
  assert.ok((await listVersions(bob)).some((x) => x.name === 'later'), 'a pull brings a new one')

  // Bob makes one again under the same name and removes another; Ann's move leaves both alone (security audit #47)
  await git.push({ fs, dir: bob, remote: 'origin', remoteRef: 'refs/tags/gp/removed', delete: true, ...net })
  await tag(bob, 'gp/remade', 50); await push(bob, 'refs/tags/gp/remade')
  const remade = sh('rev-parse', 'refs/tags/gp/remade')
  assert.equal(await migrateVersionTags(dir, net), 1)
  assert.deepEqual(sh('tag').split('\n').sort(), ['gp/remade', 'qp/later', 'qp/moves'], 'only the unchanged one moved')
  assert.equal(sh('rev-parse', 'refs/tags/gp/remade'), remade)
  assert.deepEqual((await git.listTags({ fs, dir })).sort(), ['gp/remade', 'gp/removed', 'qp/later', 'qp/moves'])

  // removing a version: under both names if they are the same version; not a tag made by hand, another version, one a
  // co-author made again, nor (without an error) one that is gone there (security audit #67)
  for (const [n, at1, at2] of [['both', 20, 20], ['other', 21, 22]]) {
    for (const [p, at0] of [['gp', at1], ['qp', at2]]) { await git.annotatedTag({ fs, dir, ref: `${p}/${n}`, message: n, object: head, tagger: at(at0) }); await push(dir, `refs/tags/${p}/${n}`) }
  }
  await git.tag({ fs, dir, ref: 'gp/later', object: head }); await push(dir, 'refs/tags/gp/later')
  for (const n of ['both', 'other', 'later', 'moves', 'remade', 'removed']) await deleteVersionRemote(dir, n, net)
  assert.deepEqual(sh('tag').split('\n').sort(), ['gp/later', 'gp/other', 'gp/remade'])
  assert.equal(sh('rev-parse', 'refs/tags/gp/remade'), remade)
  gh.close()
}
console.log(`versions.check (main): ok${gh ? '' : ' (git not installed: the server part was skipped)'}`)
