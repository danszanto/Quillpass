// Run: node --no-warnings src/main/migrate.check.mjs
// Save & push moves a paper from GitPaper's names (.gitpaper/, .gitpaper.json) to Quillpass's: old-only, new-only and
// mixed papers, and the comments read the same before and after.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { migrateNames } from './migrate.ts'
import { readEvents, writeEvent } from './comments.ts'
import { foldThreads } from '../shared/comments.ts'

const tmp = () => mkdtempSync(join(tmpdir(), 'gp-migrate-'))
const anchor = { file: 'main.tex', line: 1, quote: 'x' }
const first = { id: 'a1', thread: 'a1', kind: 'comment', author: 'ann', at: '2026-10-02T10:00:00Z', body: 'Old comment', anchor }
const putOld = (dir, e) => { mkdirSync(join(dir, '.gitpaper', 'comments', e.thread), { recursive: true }); writeFileSync(join(dir, '.gitpaper', 'comments', e.thread, `${e.id}.json`), JSON.stringify(e)) }
const status = (dir, f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).workflowStatus

// a paper from GitPaper: everything moves, nothing is lost, the old names are gone
{
  const d = tmp()
  putOld(d, first)
  putOld(d, { id: 'r1', thread: 'a1', kind: 'reply', author: 'bob', at: '2026-10-02T10:05:00Z', body: 'Reply' })
  writeFileSync(join(d, '.gitpaper.json'), JSON.stringify({ workflowStatus: 'submitted' }))
  writeFileSync(join(d, 'main.tex'), 'paper')
  const before = foldThreads(readEvents(d))
  assert.equal(migrateNames(d), true)
  assert.ok(!existsSync(join(d, '.gitpaper')) && !existsSync(join(d, '.gitpaper.json')), 'old names gone')
  assert.ok(existsSync(join(d, '.quillpass', 'comments', 'a1', 'a1.json')) && existsSync(join(d, '.quillpass', 'comments', 'a1', 'r1.json')))
  assert.equal(status(d, '.quillpass.json'), 'submitted')
  assert.deepEqual(foldThreads(readEvents(d)), before, 'the comments read the same after the move')
  assert.equal(readFileSync(join(d, 'main.tex'), 'utf8'), 'paper', 'paper files untouched')
  assert.equal(migrateNames(d), false, 'a second run has nothing to do')
}

// a new paper: nothing to do
{
  const d = tmp()
  writeEvent(d, first)
  writeFileSync(join(d, '.quillpass.json'), JSON.stringify({ workflowStatus: 'in_revision' }))
  assert.equal(migrateNames(d), false)
  assert.equal(status(d, '.quillpass.json'), 'in_revision')
}

// mixed: moved before, then a collaborator on GitPaper added a reply and set the status under the old names
{
  const d = tmp()
  writeEvent(d, first)                                                       // already moved
  writeEvent(d, { id: 'r1', thread: 'a1', kind: 'reply', author: 'bob', at: '2026-10-02T10:05:00Z', body: 'New-name reply' })
  putOld(d, first)                                                           // the old copy came back with a pull
  putOld(d, { id: 'r2', thread: 'a1', kind: 'reply', author: 'cy', at: '2026-10-02T10:06:00Z', body: 'From GitPaper' })
  writeFileSync(join(d, '.quillpass.json'), JSON.stringify({ workflowStatus: 'in_revision' }))
  writeFileSync(join(d, '.gitpaper.json'), JSON.stringify({ workflowStatus: 'published' }))
  assert.equal(migrateNames(d), true)
  assert.deepEqual(readEvents(d).map((e) => e.id).sort(), ['a1', 'r1', 'r2'], 'the reply from GitPaper joins; a1 is still once')
  assert.equal(JSON.parse(readFileSync(join(d, '.quillpass', 'comments', 'a1', 'a1.json'), 'utf8')).body, 'Old comment')
  assert.equal(status(d, '.quillpass.json'), 'published', "the old status file is the newer one: Quillpass deletes it when it writes")
  assert.ok(!existsSync(join(d, '.gitpaper')) && !existsSync(join(d, '.gitpaper.json')))
}

// symbolic links a co-author committed are never followed (security audit #1). Needs symlink rights on Windows.
let links = true
try { symlinkSync(tmp(), join(tmp(), 'probe'), 'dir') } catch { links = false }
if (links) {
  // (a) .gitpaper/x → a folder outside the paper: nothing of it is moved in (and so nothing would be pushed)
  const outside = tmp()
  writeFileSync(join(outside, 'id_ed25519'), 'secret')
  const d = tmp()
  putOld(d, first)
  symlinkSync(outside, join(d, '.gitpaper', 'x'), 'dir')
  assert.equal(migrateNames(d), true)
  assert.equal(readFileSync(join(outside, 'id_ed25519'), 'utf8'), 'secret', 'the outside file is still where it was')
  assert.ok(!existsSync(join(d, '.quillpass', 'x')), 'and nothing from it is in the paper')
  assert.ok(existsSync(join(d, '.quillpass', 'comments', 'a1', 'a1.json')), 'the real comments still move')
  // .gitpaper itself a link to outside: left alone
  const d2 = tmp(), out2 = tmp()
  writeFileSync(join(out2, 'notes.txt'), 'mine')
  symlinkSync(out2, join(d2, '.gitpaper'), 'dir')
  assert.equal(migrateNames(d2), false)
  assert.ok(existsSync(join(out2, 'notes.txt')) && !existsSync(join(d2, '.quillpass')))
  // (b) .quillpass → a startup folder, plus a file to drop there: nothing is written through the link
  const startup = tmp(), d3 = tmp()
  mkdirSync(join(d3, '.gitpaper'))
  writeFileSync(join(d3, '.gitpaper', 'evil.cmd'), 'payload')
  symlinkSync(startup, join(d3, '.quillpass'), 'dir')
  migrateNames(d3)
  assert.ok(!existsSync(join(startup, 'evil.cmd')), 'no file lands in the link target')
  console.log('migrate.check: ok')
} else console.log('migrate.check: ok (symlinks not allowed here: link cases skipped)')
