// Runs every *.check.mjs under src/ (Node 24 strips the TypeScript types) and fails if any of them fails.
// The checks that need LaTeX or Quillpass's TinyTeX skip themselves when it isn't installed.
import { spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const found = []
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) { if (name !== 'node_modules' && name !== 'fixtures') walk(p) }
    else if (name.endsWith('.check.mjs')) found.push(p)
  }
}
walk('src')

const failed = []
for (const file of found.sort()) {
  const label = relative('.', file).replaceAll('\\', '/')
  const started = Date.now()
  const r = spawnSync(process.execPath, ['--no-warnings', file], { encoding: 'utf8', timeout: 5 * 60_000 })
  const secs = Math.round((Date.now() - started) / 1000)
  if (r.status === 0) console.log(`ok     ${label} (${secs}s)  ${(r.stdout.trim().split('\n').pop() ?? '').slice(0, 100)}`)
  else { failed.push(label); console.log(`FAILED ${label} (${secs}s)\n${r.stdout}${r.stderr}`) }
}
console.log(`\n${found.length - failed.length} of ${found.length} checks passed`)
process.exit(failed.length ? 1 : 0)
