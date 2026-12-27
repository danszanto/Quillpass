// Run: node --no-warnings src/main/texfolder.check.mjs
// Which TinyTeX folder is used, and (on Windows) closing one to other users: only folders this check makes are touched.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { findTexFolder, secureFolder } from './texfolder.ts'

const root = mkdtempSync(join(tmpdir(), 'gp-texfolder-'))
const own = join(root, 'own', 'tex'), old = join(root, 'old', 'tex')
const asked = []
const says = (...ok) => async (d) => { asked.push(d); return ok.includes(d) }
assert.equal(await findTexFolder([own], '', says()), own, 'a folder of the user\'s own needs no check')
assert.equal(await findTexFolder([own, old], '', says()), '', 'none there')
mkdirSync(old, { recursive: true })
assert.equal(await findTexFolder([own, old], '', says(dirname(old))), old, 'one from an earlier version')
assert.equal(await findTexFolder([own, old], '', says()), '', 'not one that belongs to someone else')
asked.length = 0
assert.equal(await findTexFolder([own, old], old, says()), old); assert.deepEqual(asked, [], 'one that was checked before')
assert.equal(await findTexFolder([own, old], join(root, 'elsewhere'), says()), '', 'only the folders Quillpass uses')

if (process.platform === 'win32') {
  // in ProgramData, where every user may add files unless the folder is closed
  const dir = join(process.env.ProgramData, 'gp-check-' + process.pid)
  const users = (d) => /S-1-5-32-545|BUILTIN\\Users/i.test(execFileSync('icacls', [d], { encoding: 'utf8' }))
  try {
    mkdirSync(join(dir, 'tex'), { recursive: true }); writeFileSync(join(dir, 'tex', 'pdflatex.exe'), '')
    assert.ok(users(dir), 'open to other users at first')
    const quiet = console.error; console.error = () => {}
    assert.equal(await secureFolder(dir, 'S-1-5-21-1-2-3-1001'), false, 'a folder of another user is refused')
    assert.ok(users(dir), 'and left as it was')
    symlinkSync(dir, dir + '-link', 'junction'); assert.equal(await secureFolder(dir + '-link'), false, 'so is a link'); console.error = quiet
    assert.equal(await secureFolder(dir), true)
    for (const d of [dir, join(dir, 'tex'), join(dir, 'tex', 'pdflatex.exe')]) assert.ok(!users(d), 'closed: ' + d)
    writeFileSync(join(dir, 'tex', 'new'), 'x'); assert.ok(!users(join(dir, 'tex', 'new')), 'new files too')
    assert.equal(await secureFolder(dir), true, 'again')
  } finally { rmSync(dir + '-link', { force: true, recursive: true }); rmSync(dir, { recursive: true, force: true }) }
  assert.ok(!existsSync(dir))
  assert.equal(await secureFolder(dir), true, 'made if it is missing'); assert.ok(existsSync(dir) && !users(dir)); rmSync(dir, { recursive: true })
}
console.log('texfolder.check: ok')
