// Run: node --no-warnings src/main/history.check.mjs
// The git-facing half of history, on a real throwaway repo with two authors, a branch and a merge.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { mergeText } from './textmerge.ts'
import { blameFile, changedFiles, commitsBetween, fileVersions, listCommits, loginOf } from './history.ts'

assert.equal(loginOf('Ann Lee', '12345+ann@users.noreply.github.com'), 'ann')
assert.equal(loginOf('Ann Lee', 'ann@users.noreply.github.com'), 'ann')
assert.equal(loginOf('Bob', 'bob@example.com'), 'Bob')

const dir = mkdtempSync(join(tmpdir(), 'gp-hist-'))
const ann = { name: 'Ann Lee', email: '1+ann@users.noreply.github.com' }
const bob = { name: 'Bob', email: '2+bob@users.noreply.github.com' }
const write = (p, t) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), t) }
const commit = async (msg, who) => { for (const [f, h, w] of await git.statusMatrix({ fs, dir })) { if (h === 1 && w === 1) continue; if (w === 0) await git.remove({ fs, dir, filepath: f }); else await git.add({ fs, dir, filepath: f }) } return git.commit({ fs, dir, message: msg, author: who }) }

await git.init({ fs, dir, defaultBranch: 'main' })
write('main.tex', 'one\ntwo\nthree\n'); write('.gitpaper/comments/t/x.json', '{}')
const c1 = await commit('Start paper', ann)
await git.branch({ fs, dir, ref: 'bob' })
write('main.tex', 'ONE!\ntwo\nthree\n'); const c2 = await commit('Ann capitalises', ann)
await git.checkout({ fs, dir, ref: 'bob' })
write('main.tex', 'one\ntwo\nthree\nfour from bob\n'); write('refs.bib', '@book{x}\n'); const c3 = await commit('Bob adds a line and refs', bob)
await git.checkout({ fs, dir, ref: 'main' })
await git.merge({ fs, dir, ours: 'main', theirs: 'bob', author: ann, mergeDriver: ({ branches, contents }) => mergeText(contents[0], contents[1], contents[2], branches[1], branches[2]) }) // the app's merge driver
const head = await git.resolveRef({ fs, dir, ref: 'HEAD' })

const commits = await listCommits(dir)
assert.equal(commits.length, 4)
assert.deepEqual(commits.map((c) => c.login).sort(), ['Bob', 'ann', 'ann', 'ann'].map((s) => (s === 'Bob' ? 'bob' : s)).sort().map((s) => s).sort(), 'commit authors come from the noreply email')

// what Bob's commit changed: main.tex +1, refs.bib new; the internal comment folder is hidden
const files = await changedFiles(dir, c1, c3)
assert.deepEqual(files.map((f) => [f.path, f.status, f.add, f.del]), [['main.tex', 'modified', 1, 0], ['refs.bib', 'added', 1, 0]])
assert.deepEqual((await changedFiles(dir, null, c1)).map((f) => f.path), ['main.tex'], 'first commit: everything is new, internal files hidden')
// a range spanning the merge
const range = await changedFiles(dir, c1, head)
assert.deepEqual(range.map((f) => f.path), ['main.tex', 'refs.bib'])
const v = await fileVersions(dir, c1, c3, 'main.tex')
assert.equal(v.original, 'one\ntwo\nthree\n'); assert.equal(v.modified, 'one\ntwo\nthree\nfour from bob\n')
// commits a pull would bring in
assert.deepEqual((await commitsBetween(dir, c2, head)).map((c) => c.oid).sort(), [c3, head].sort())

// blame: after the merge Ann's capital ONE, Ann's original two/three, and Bob's added line
const b = await blameFile(dir, 'main.tex', null)
const who = (i) => b.commits[b.lines[i]]?.login
assert.deepEqual([who(0), who(1), who(2), who(3)], ['ann', 'ann', 'ann', 'bob'])
assert.equal(b.commits[b.lines[3]].message, 'Bob adds a line and refs', "Bob's line is credited to Bob's commit, not the merge")
assert.equal(b.lines[0], c2, 'ONE belongs to the commit that capitalised it')
// uncommitted edit on screen
const w = await blameFile(dir, 'main.tex', 'ONE!\ntwo!\nthree\nfour from bob\n')
assert.equal(w.lines[1], 'uncommitted'); assert.equal(w.commits[w.lines[3]].login, 'bob')
// blame as of an older commit (the History diff colours lines by who wrote them at the newer side of the diff)
const atC3 = await blameFile(dir, 'main.tex', null, c3)
assert.deepEqual(atC3.lines, [c1, c1, c1, c3, c1], "as of Bob's commit: three original lines, Bob's line, and the trailing empty line")
assert.equal(atC3.commits[c3].login, 'bob')
const atC2 = await blameFile(dir, 'main.tex', null, c2)
assert.equal(atC2.lines[0], c2); assert.equal(atC2.commits[c2].login, 'ann')
// ── renamed files: History shows a move, Authors keeps the original authors ──
import { rmSync } from 'node:fs'
await git.checkout({ fs, dir, ref: 'main', force: true }) // the merge above only moved the branch; bring the folder up to it, as the app does
const mv = (from, to) => { write(to, fs.readFileSync(join(dir, from), 'utf8')); rmSync(join(dir, from)) }
const before = await git.resolveRef({ fs, dir, ref: 'HEAD' })
mv('main.tex', 'sections/intro.tex')
const moveCommit = await commit('Bob moves main.tex into sections', bob)
const moved = await changedFiles(dir, before, moveCommit)
assert.deepEqual(moved.map((f) => [f.path, f.status, f.from, f.add, f.del]), [['sections/intro.tex', 'renamed', 'main.tex', 0, 0]], 'a pure move is one renamed file, not a delete and an add')
const mvb = await blameFile(dir, 'sections/intro.tex', null)
assert.deepEqual([0, 1, 2, 3].map((i) => mvb.commits[mvb.lines[i]]?.login), ['ann', 'ann', 'ann', 'bob'], 'the moved file keeps its original authors')
assert.equal(mvb.lines[0], c2, 'and the original commits, not the move')
const vv = await fileVersions(dir, before, moveCommit, 'sections/intro.tex', 'main.tex')
assert.equal(vv.original, vv.modified, 'the diff of a pure move is empty (old text is read from the old path)')

// moved and edited in one commit
mv('sections/intro.tex', 'intro2.tex')
write('intro2.tex', fs.readFileSync(join(dir, 'intro2.tex'), 'utf8').replace('two', 'TWO edited'))
const editMove = await commit('Ann moves it again and edits a line', ann)
const em = await changedFiles(dir, moveCommit, editMove)
assert.deepEqual(em.map((f) => [f.path, f.status, f.from, f.add, f.del]), [['intro2.tex', 'renamed', 'sections/intro.tex', 1, 1]])
const emb = await blameFile(dir, 'intro2.tex', null)
assert.deepEqual([0, 1, 2, 3].map((i) => emb.commits[emb.lines[i]]?.login + ':' + emb.commits[emb.lines[i]]?.message.slice(0, 8)), ['ann:Ann capi', 'ann:Ann move', 'ann:Start pa', 'bob:Bob adds'], 'two moves back, the edited line is the mover\'s, the rest keep their origin')
assert.equal(emb.commits[emb.lines[1]].oid, editMove)

// a file that was rewritten completely is not a rename
write('rewritten.tex', 'nothing\nin common\nwith the old\ntext at all\nreally\n'); rmSync(join(dir, 'intro2.tex'))
const rewrite = await commit('Replace intro2 with something else', ann)
assert.deepEqual((await changedFiles(dir, editMove, rewrite)).map((f) => [f.path, f.status]), [['intro2.tex', 'deleted'], ['rewritten.tex', 'added']])

// renamed in the folder but not saved yet: Authors on the new name still sees the old history
write('refs.bib', '@book{x}\n')
const bibBefore = await blameFile(dir, 'refs.bib', null)
mv('refs.bib', 'bib/refs.bib')
const unsaved = await blameFile(dir, 'bib/refs.bib', '@book{x}\n')
assert.equal(unsaved.commits[unsaved.lines[0]]?.login, bibBefore.commits[bibBefore.lines[0]]?.login, 'an unsaved rename keeps the authors')
assert.notEqual(unsaved.lines[0], 'uncommitted')
console.log('history.check (renames): ok')
console.log('history.check: ok')

// ── named versions (the local half: listing, creating, refusing when not pushed) ──
import { createVersionLocal, deleteVersionLocal, listVersions } from './versions.ts'
{
  await commit('Tidy up before versioning', bob) // the unsaved rename from the section above
  const here = await git.resolveRef({ fs, dir, ref: 'HEAD' })
  await assert.rejects(createVersionLocal(dir, 'Too early', ann), /UNPUSHED/, 'no remote branch yet: not pushed')
  await git.writeRef({ fs, dir, ref: 'refs/remotes/origin/main', value: here, force: true }) // as if pushed
  write('wip.tex', 'unsaved\n')
  await assert.rejects(createVersionLocal(dir, 'Too early', ann), /DIRTY/, 'unsaved work refuses')
  rmSync(join(dir, 'wip.tex'))
  await assert.rejects(createVersionLocal(dir, '   ', ann), /name/)
  const v1 = await createVersionLocal(dir, 'Submitted to ICML 2026', ann)
  assert.deepEqual([v1.name, v1.label, v1.oid, v1.by], ['submitted-to-icml-2026', 'Submitted to ICML 2026', here, 'ann'])
  const v2 = await createVersionLocal(dir, 'Submitted to ICML 2026', bob)
  assert.equal(v2.name, 'submitted-to-icml-2026-2', 'the same label twice gets a fresh name')
  await git.tag({ fs, dir, ref: 'someone-elses-tag' }) // not ours: ignored
  assert.deepEqual((await listVersions(dir)).map((v) => v.name).sort(), ['submitted-to-icml-2026', 'submitted-to-icml-2026-2'])
  await deleteVersionLocal(dir, v2.name)
  assert.deepEqual((await listVersions(dir)).map((v) => v.name), ['submitted-to-icml-2026'])
  console.log('history.check (versions): ok')
}

// ── restore: an old version becomes a new commit on top; comments are left alone ──
import { restoreVersion } from './restore.ts'
{
  const rd = mkdtempSync(join(tmpdir(), 'gp-restore-'))
  let tick = 1_700_000_000 // explicit, increasing commit times: commits made in the same second would otherwise tie and log order could vary
  const who = (a) => ({ ...a, timestamp: (tick += 10) })
  const put = (p, t) => { mkdirSync(join(rd, p, '..'), { recursive: true }); writeFileSync(join(rd, p), t) }
  const save = async (msg) => { for (const [f, h, w] of await git.statusMatrix({ fs, dir: rd })) { if (h === 1 && w === 1) continue; if (w === 0) await git.remove({ fs, dir: rd, filepath: f }); else await git.add({ fs, dir: rd, filepath: f }) } return git.commit({ fs, dir: rd, message: msg, author: who(ann) }) }
  await git.init({ fs, dir: rd, defaultBranch: 'main' })
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 255])
  put('a.tex', 'one\n'); put('b.tex', 'keep me\n'); put('img/p.png', png); put('.gitpaper/comments/t/x.json', '{}')
  const vA = await save('Version A')
  put('a.tex', 'two\n'); rmSync(join(rd, 'b.tex')); put('c.tex', 'new file\n'); put('.gitpaper/comments/t/y.json', '{"later":true}')
  await save('Version B')
  const before = (await git.log({ fs, dir: rd })).length

  put('unsaved.tex', 'not saved yet\n') // a new file, not an edit rewritten back: rewriting a file to its old content within a few ms can fool git's stat cache
  await assert.rejects(restoreVersion(rd, vA, who(bob), 'Restore'), /DIRTY/, 'unsaved work is never overwritten')
  rmSync(join(rd, 'unsaved.tex'))

  assert.equal(await restoreVersion(rd, vA, who(bob), 'Restore "Version A"'), true)
  assert.equal(fs.readFileSync(join(rd, 'a.tex'), 'utf8'), 'one\n', 'changed file is back')
  assert.equal(fs.readFileSync(join(rd, 'b.tex'), 'utf8'), 'keep me\n', 'deleted file is back')
  assert.equal(fs.existsSync(join(rd, 'c.tex')), false, 'a file the old version did not have is removed')
  assert.deepEqual([...fs.readFileSync(join(rd, 'img/p.png'))], [...png], 'binary files come back byte for byte')
  assert.ok(fs.existsSync(join(rd, '.gitpaper/comments/t/y.json')), 'a comment made after that version survives')
  const log = await git.log({ fs, dir: rd })
  assert.equal(log.length, before + 1, 'one new commit on top; nothing rewritten')
  assert.equal(log[0].commit.message.trim(), 'Restore "Version A"')
  assert.equal(log[0].commit.author.name, 'Bob')
  assert.equal(log[2].oid, vA, 'the old commits are still there')
  assert.equal(await restoreVersion(rd, vA, who(bob), 'Again'), false, 'already identical: nothing to commit')
  assert.equal((await git.log({ fs, dir: rd })).length, before + 1)
  console.log('history.check (restore): ok')
}

// ── unsaved changes against the last save ──
import { workingFiles, workingVersions } from './history.ts'
{
  const wd = mkdtempSync(join(tmpdir(), 'gp-working-'))
  const put = (p, t) => { mkdirSync(join(wd, p, '..'), { recursive: true }); writeFileSync(join(wd, p), t) }
  await git.init({ fs, dir: wd, defaultBranch: 'main' })
  const body = (n) => Array.from({ length: n }, (_, i) => `line ${i} of the paper`).join('\n') + '\n'
  put('main.tex', 'one\ntwo\nthree\n'); put('gone.tex', 'bye\n'); put('intro.tex', body(8)); put('.gitpaper/comments/t/x.json', '{}')
  for (const f of ['main.tex', 'gone.tex', 'intro.tex', '.gitpaper/comments/t/x.json']) await git.add({ fs, dir: wd, filepath: f })
  await git.commit({ fs, dir: wd, message: 'Start', author: { ...ann, timestamp: 1_700_000_000 } })
  assert.deepEqual(await workingFiles(wd), [], 'a clean folder has no unsaved changes')

  put('main.tex', 'one\nTWO\nthree\nfour\n')             // edited: +2 −1
  put('new.tex', 'a new file\n')                          // added
  rmSync(join(wd, 'gone.tex'))                            // deleted
  rmSync(join(wd, 'intro.tex')); put('sections/intro.tex', body(8).replace('line 3', 'edited 3')) // moved and edited
  put('.gitpaper/comments/t/y.json', '{}')                // comments are not "changes to the paper"
  put('.quillpass/comments/t/z.json', '{}'); put('.quillpass.json', '{}') // under the new names neither
  const files = await workingFiles(wd)
  assert.deepEqual(files.map((f) => [f.path, f.status, f.from ?? null, f.add, f.del]), [
    ['gone.tex', 'deleted', null, 0, 1],
    ['main.tex', 'modified', null, 2, 1],
    ['new.tex', 'added', null, 1, 0],
    ['sections/intro.tex', 'renamed', 'intro.tex', 1, 1]
  ])
  const v = await workingVersions(wd, 'main.tex')
  assert.equal(v.original, 'one\ntwo\nthree\n'); assert.equal(v.modified, 'one\nTWO\nthree\nfour\n')
  const moved = await workingVersions(wd, 'sections/intro.tex', 'intro.tex')
  assert.equal(moved.original, body(8), 'a moved file is compared with its old text'); assert.ok(moved.modified.includes('edited 3'))
  assert.equal((await workingVersions(wd, 'gone.tex')).modified, '', 'a deleted file has nothing on the new side')
  console.log('history.check (working copy): ok')
}

// ── the folder against an OLDER point, not just the last save ──
{
  const wd = mkdtempSync(join(tmpdir(), 'gp-working2-'))
  const put = (p, t) => { mkdirSync(join(wd, p, '..'), { recursive: true }); writeFileSync(join(wd, p), t) }
  await git.init({ fs, dir: wd, defaultBranch: 'main' })
  put('main.tex', 'a\nb\n')
  await git.add({ fs, dir: wd, filepath: 'main.tex' })
  const c1 = await git.commit({ fs, dir: wd, message: 'one', author: { ...ann, timestamp: 1_700_000_000 } })
  put('main.tex', 'a\nB\n'); put('other.tex', 'o\n')
  for (const f of ['main.tex', 'other.tex']) await git.add({ fs, dir: wd, filepath: f })
  const c2 = await git.commit({ fs, dir: wd, message: 'two', author: { ...ann, timestamp: 1_700_000_100 } })
  put('main.tex', 'a\nB\nc\n') // unsaved
  const rows = (list) => list.map((f) => [f.path, f.status, f.add, f.del])
  assert.deepEqual(rows(await workingFiles(wd)), [['main.tex', 'modified', 1, 0]], 'against the last save: just the unsaved line')
  assert.deepEqual(rows(await workingFiles(wd, c2)), [['main.tex', 'modified', 1, 0]], 'naming the last save changes nothing')
  assert.deepEqual(rows(await workingFiles(wd, c1)), [['main.tex', 'modified', 2, 1], ['other.tex', 'added', 1, 0]], 'against an older commit: everything since')
  const v = await workingVersions(wd, 'main.tex', undefined, c1)
  assert.equal(v.original, 'a\nb\n'); assert.equal(v.modified, 'a\nB\nc\n')
  assert.equal((await workingVersions(wd, 'main.tex')).original, 'a\nB\n', 'without an older point it is still the last save')
  console.log('history.check (working copy vs older point): ok')
}
