// Run: node --no-warnings src/main/examplepaper.check.mjs   (Node 24+ strips the TS types)
// Builds the example paper and checks that it has what it is meant to show off; compiles it when a pdflatex is on PATH.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import git from 'isomorphic-git'
import { buildExample } from './examplepaper.ts'
import { GUEST, isExample, isExamplePerson } from '../shared/example.ts'
import { changedFiles, listCommits, workingFiles, blameFile } from './history.ts'
import { listVersions } from './versions.ts'
import { readEvents } from './comments.ts'
import { foldThreads } from '../shared/comments.ts'
import { newForMe } from '../shared/mentions.ts'

const root = fs.mkdtempSync(join(tmpdir(), 'gp-example-'))
const dir = join(root, 'paper')
const now = Date.now()
const built = await buildExample(dir, 'newcomer', now)
assert.equal(built.commits, 16)

// history: who, how many, a branch and its merge, in time order, all in the past
const commits = await listCommits(dir)
assert.equal(commits.length, 16)
assert.deepEqual([...new Set(commits.map((c) => c.login))].sort(), ['claude[bot]', 'danszanto'])
assert.equal(commits.filter((c) => c.parents.length === 2).length, 1, 'one merge')
assert.ok(commits.every((c) => Date.parse(c.date) < now), 'every commit is in the past')
assert.ok(Date.parse(commits[0].date) >= now - 2 * 86_400_000 && Date.parse(commits.at(-1).date) <= now - 20 * 86_400_000, 'spread over three weeks')
assert.equal(await git.currentBranch({ fs, dir }), 'main')

// the move from intro.tex to sections/introduction.tex is seen as a rename
const start = commits.find((c) => c.message === 'Move the sections into a folder')
const moved = await changedFiles(dir, start.parents[0], start.oid)
assert.ok(moved.some((f) => f.status === 'renamed' && f.from === 'intro.tex' && f.path === 'sections/introduction.tex'), 'a rename in the history')

// two named versions, on commits that exist
const versions = await listVersions(dir)
assert.deepEqual(versions.map((v) => v.label).sort(), ['First draft', 'Submitted to the workshop'])
assert.ok(versions.every((v) => commits.some((c) => c.oid === v.oid)))

// review comments: replies, a resolved thread, an edit, and a mention of the person who opens the paper
const threads = foldThreads(readEvents(dir))
assert.equal(threads.length, 4)
assert.equal(threads.filter((t) => t.resolved).length, 1)
assert.ok(threads.some((t) => t.editedAt), 'an edited comment')
assert.ok(threads.some((t) => t.replies.length > 0))
const forMe = newForMe(threads, 'newcomer', new Date(now - 2 * 86_400_000).toISOString())
assert.deepEqual(forMe.map((x) => x.reason), ['mention'], 'one mention waiting for the newcomer')
assert.equal(newForMe(threads, 'danszanto', new Date(now - 30 * 86_400_000).toISOString()).every((x) => x.reason === 'reply' || x.reason === 'mention'), true)
assert.equal(JSON.parse(fs.readFileSync(join(dir, '.quillpass.json'), 'utf8')).workflowStatus, 'in_revision')

// authors: lines of one file come from more than one person
const blame = await blameFile(dir, 'sections/results.tex', null)
assert.ok(new Set(Object.values(blame.commits).map((c) => c.login)).size >= 2, 'more than one author in a file')

// the unsaved changes on top: an edit, an edit and a new file
const working = await workingFiles(dir)
assert.deepEqual(working.map((f) => [f.path, f.status]), [['sections/discussion.tex', 'modified'], ['sections/results.tex', 'modified'], ['sections/safety.tex', 'added']])
assert.ok(fs.readFileSync(join(dir, 'sections/results.tex'), 'utf8').includes('seperate'), 'a spelling mistake to find')
assert.ok(fs.statSync(join(dir, 'figures/loadlines.png')).size > 500 && fs.readFileSync(join(dir, 'figures/loadlines.png')).subarray(1, 4).toString() === 'PNG')

// every comment sits on the line its quote is on now, and the paper ends with the AI disclaimer
for (const t of threads) assert.ok(fs.readFileSync(join(dir, t.anchor.file), 'utf8').split('\n')[t.anchor.line - 1].includes(t.anchor.quote), 'anchor ' + t.id)
assert.match(fs.readFileSync(join(dir, 'main.tex'), 'utf8'), /\\section\*\{AI disclaimer\}[^]*\\end\{document\}\s*$/)

// it compiles, as it is now and as it was last saved
const exe = process.platform === 'win32' ? 'pdflatex.exe' : 'pdflatex'
const binDir = (process.env.PATH ?? '').split(delimiter).find((d) => d && fs.existsSync(join(d, exe)))
if (binDir) {
  const { compilePaper } = await import('./compile.ts')
  const r = await compilePaper({ srcDir: dir, buildDir: join(root, 'build'), tex: { binDir, distro: binDir.toLowerCase().includes('miktex') ? 'miktex' : 'texlive' } })
  assert.ok(r.ok, 'the example paper compiles: ' + JSON.stringify(r.messages.filter((m) => m.severity === 'error')))
  assert.ok(!r.messages.some((m) => /undefined|not found|missing/i.test(m.message) && m.severity !== 'info'), 'with no undefined references or missing files: ' + JSON.stringify(r.messages))
} else console.log('examplepaper.check: compile skipped (no pdflatex on PATH)')

fs.rmSync(root, { recursive: true, force: true })
// looking around without signing in: only this one paper, and GitHub is never asked for the guest's picture
assert.ok(isExample('GitPaper-Example/example-paper') && !isExample('gitpaper-example/Example-Paper2') && !isExample('you/Example-Paper'))
assert.ok(isExamplePerson(GUEST.login) && !isExamplePerson('danszanto'))

console.log('examplepaper.check: ok')
