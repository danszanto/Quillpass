// Run: node --no-warnings src/main/branch.check.mjs
// Clone, fetch, push and checkout with a co-author's tag named like the branch (security audit #55), against git's own server.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { branchOf, checkoutPaper, clonePaper, fetchPaper, localRef, pushPaper, trackingRef } from './branch.ts'
import { fs } from './paperfs.ts'
import { fakeGitHub } from './fixtures/github.mjs'

const gh = await fakeGitHub()
if (gh) {
  const { sh, net } = gh
  const author = { name: 'Ann', email: 'ann@users.noreply.github.com' }
  const folder = (n) => mkdtempSync(join(tmpdir(), `gp-${n}-`))
  const text = (dir) => readFileSync(join(dir, 'main.tex'), 'utf8')
  const commit = async (dir, t) => { writeFileSync(join(dir, 'main.tex'), t); await git.add({ fs, dir, filepath: 'main.tex' }); return git.commit({ fs, dir, message: t, author }) }
  const onGitHub = () => sh('show', 'refs/heads/main:main.tex')

  // a new paper: the first push makes the branch on an empty repository. The address in its settings is never used (#58)
  const ann = folder('ann')
  await git.init({ fs, dir: ann, defaultBranch: 'main' }); await git.addRemote({ fs, dir: ann, remote: 'origin', url: 'https://github.co%6d/ann/other.git' })
  await commit(ann, 'one'); await pushPaper(ann, net)
  assert.equal(onGitHub(), 'one')

  // the tag arrives after the download
  const bob = folder('bob')
  await clonePaper(bob, net)
  sh('tag', 'main', 'refs/heads/main'); await fetchPaper(bob, net)
  assert.ok((await git.listTags({ fs, dir: bob })).includes('main'))
  await commit(bob, 'two'); await pushPaper(bob, net)
  assert.equal(onGitHub(), 'two', 'the save reached GitHub')

  // a pull brings it in, and the folder stays on the branch
  await fetchPaper(ann, net)
  await git.merge({ fs, dir: ann, ours: localRef('main'), theirs: trackingRef('main'), author }); await checkoutPaper(ann)
  assert.equal(text(ann), 'two'); assert.equal(await branchOf(ann), 'main'); assert.equal(await git.currentBranch({ fs, dir: ann }), 'main')
  writeFileSync(join(ann, 'main.tex'), 'half a merge'); await checkoutPaper(ann, true)
  assert.equal(text(ann), 'two', 'undoing a merge goes back to the branch, not to the tag')

  // the tag was there before the download
  const cleo = folder('cleo')
  await clonePaper(cleo, net)
  assert.equal(text(cleo), 'two'); assert.equal(await git.currentBranch({ fs, dir: cleo }), 'main'); assert.ok((await git.listTags({ fs, dir: cleo })).includes('main'))
  await commit(cleo, 'three'); await pushPaper(cleo, net)
  assert.equal(onGitHub(), 'three')

  // a folder that isn't on its branch (an older copy could end up so) never says "pushed"
  await git.writeRef({ fs, dir: cleo, ref: 'HEAD', value: await git.resolveRef({ fs, dir: cleo, ref: 'HEAD' }), force: true })
  await commit(cleo, 'lost')
  await assert.rejects(pushPaper(cleo, net), /NOT_PUSHED/)
  assert.equal(onGitHub(), 'three')
  // someone else pushed first
  await commit(bob, 'late'); await assert.rejects(pushPaper(bob, net), (e) => e.code === 'PushRejectedError')
  gh.close()
}
console.log(`branch.check: ok${gh ? '' : ' (skipped: git not installed)'}`)
