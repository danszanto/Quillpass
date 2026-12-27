// Run: node --no-warnings src/main/textmerge-git.check.mjs
// The merge driver inside a real isomorphic-git merge, on the three versions that once produced a broken conflict.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { linksIn, mergeWithMarkers } from './mergemarkers.ts'
import { mergeText } from './textmerge.ts'

const v = (n) => readFileSync(new URL(`./fixtures/merge/${n}.tex`, import.meta.url), 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'gp-tm-'))
const who = { name: 'x', email: 'x@example.com' }
const commit = async (text, message) => { writeFileSync(join(dir, 'main.tex'), text); await git.add({ fs, dir, filepath: 'main.tex' }); return git.commit({ fs, dir, message, author: who }) }
await git.init({ fs, dir, defaultBranch: 'main' })
await commit(v('base'), 'base')
await git.branch({ fs, dir, ref: 'theirs' })
await commit(v('ours'), 'ours')
await git.checkout({ fs, dir, ref: 'theirs' })
await commit(v('theirs'), 'theirs')
await git.checkout({ fs, dir, ref: 'main' })
const mergeDriver = ({ branches, contents }) => mergeText(contents[0], contents[1], contents[2], branches[1], branches[2])
await assert.rejects(git.merge({ fs, dir, ours: 'main', theirs: 'theirs', author: who, mergeDriver }), (e) => e.code === 'MergeConflictError')
const opts = { fs, dir, ours: 'main', theirs: 'theirs', author: who, mergeDriver }
// a paper with a symbolic link isn't merged at all: the merge writes every file, and would write through it (audit #27)
const outside = mkdtempSync(join(tmpdir(), 'gp-tm-out-'))
writeFileSync(join(outside, 'main.tex'), 'mine')
let links = true
try { rmSync(join(dir, 'main.tex')); symlinkSync(join(outside, 'main.tex'), join(dir, 'main.tex')); mkdirSync(join(dir, 'a')); symlinkSync(outside, join(dir, 'a', 'b'), 'dir') } catch { links = false }
if (links) {
  assert.deepEqual(linksIn(dir).sort(), ['a/b', 'main.tex'])
  assert.deepEqual((await mergeWithMarkers(opts)).sort(), ['a/b', 'main.tex'])
  assert.equal(readFileSync(join(outside, 'main.tex'), 'utf8'), 'mine', 'nothing written through the link')
} else console.log('(symlinks not allowed here: link case skipped)')
rmSync(join(dir, 'main.tex'), { force: true }); rmSync(join(dir, 'a'), { recursive: true, force: true })
writeFileSync(join(dir, 'main.tex'), v('ours'))
assert.deepEqual(await mergeWithMarkers(opts), [])
const text = readFileSync(join(dir, 'main.tex'), 'utf8')
assert.equal((text.match(/<<<<<<< /g) ?? []).length, 1, 'one conflict hunk in the working file')
assert.ok(text.includes('teesting. Doc. com.\n\n>>>>>>>'), "theirs' edit is inside the conflict, on theirs' side")
console.log('textmerge-git.check: ok')
