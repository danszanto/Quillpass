// Run: node scripts/licenses.mjs
// Which open-source packages ship inside Quillpass, under which licenses, and their license texts.
// Vite bundles the app, so what ships is SHIPPED below plus everything they depend on (followed through
// package-lock.json); build tools (Vite, TypeScript, electron-builder …) never reach users and are left out.
// Writes licenses/third-party.txt (packaged with the app, beside the fonts' licence) and fails if a shipped package has
// a licence that isn't on the permissive list, so a new dependency can't slip in under, say, the GPL unnoticed.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const SHIPPED = [
  '@electron-toolkit/preload', '@electron-toolkit/utils', '@fontsource/ibm-plex-sans', '@fontsource/jetbrains-mono', '@monaco-editor/react',
  '@octokit/rest', 'dictionary-en', 'dictionary-en-gb', 'electron-updater', 'isomorphic-git', 'katex', 'monaco-editor', 'node-diff3', 'nspell',
  'pdfjs-dist', 'react', 'react-dom'
]
// Electron itself ships its own LICENSE and LICENSES.chromium.html next to the app; it isn't bundled, so not listed here.
const PERMISSIVE = new Set(['MIT', 'MIT-0', 'ISC', 'BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'CC0-1.0', 'Unlicense', 'OFL-1.1', 'BlueOak-1.0.0', 'Python-2.0', 'CC-BY-3.0', 'CC-BY-4.0', 'Zlib', 'WTFPL'])

const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')).packages
// npm's lookup: a dependency of node_modules/a is node_modules/a/node_modules/b if that exists, else further up
function resolve(from, name) {
  let base = from
  for (;;) {
    const key = (base ? base + '/' : '') + 'node_modules/' + name
    if (lock[key]) return key
    if (!base) return null
    const i = base.lastIndexOf('/node_modules/')
    base = i < 0 ? '' : base.slice(0, i)
  }
}
const seen = new Map() // lock key → entry
const queue = SHIPPED.map((n) => resolve('', n))
while (queue.length) {
  const key = queue.shift()
  if (!key || seen.has(key)) continue
  const e = lock[key]
  if (!existsSync(join(ROOT, key))) continue // an optional package for another platform, not installed: it doesn't ship
  seen.set(key, e)
  for (const dep of Object.keys({ ...e.dependencies, ...e.optionalDependencies })) queue.push(resolve(key, dep))
}

// "(MIT OR Apache-2.0)" is fine if one side is; "MIT AND BSD-3-Clause" needs both
const ok = (expr) => {
  const s = String(expr ?? '').replace(/[()]/g, '').trim()
  if (/ OR /i.test(s)) return s.split(/ OR /i).some(ok)
  if (/ AND /i.test(s)) return s.split(/ AND /i).every(ok)
  return PERMISSIVE.has(s)
}
const rows = [...seen].map(([key, e]) => {
  const name = key.slice(key.lastIndexOf('node_modules/') + 13)
  const dir = join(ROOT, key)
  const pj = existsSync(join(dir, 'package.json')) ? JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) : {}
  const license = e.license ?? pj.license ?? (Array.isArray(pj.licenses) ? pj.licenses.map((l) => l.type).join(' OR ') : undefined)
  const file = existsSync(dir) ? readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$|-)/i.test(f)) : undefined
  return { name, version: e.version, license: license ?? 'UNKNOWN', text: file ? readFileSync(join(dir, file), 'utf8').trim() : '' }
}).sort((a, b) => a.name.localeCompare(b.name))

const bad = rows.filter((r) => !ok(r.license))
const counts = {}
for (const r of rows) counts[r.license] = (counts[r.license] ?? 0) + 1
console.log(`${rows.length} packages ship in the app:`, Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([l, n]) => `${l} ${n}`).join(', '))
const noText = rows.filter((r) => !r.text)
if (noText.length) console.log(`no licence file in the package (licence named in package.json only): ${noText.map((r) => r.name).join(', ')}`)

const out = [
  'Third-party software in Quillpass',
  '',
  'Quillpass itself is MIT-licensed (see LICENSE). It includes the open-source packages below, each under its own licence,',
  'reproduced here as its authors ship it. The bundled fonts are listed in fonts-OFL.txt. Electron and Chromium ship',
  'their own licence files with the app (LICENSE.electron.txt, LICENSES.chromium.html).',
  '',
  ...rows.map((r) => `- ${r.name} ${r.version}: ${r.license}`),
  '',
  'Also bundled, not from a package:',
  "- IEEE's bare_conf.tex and bare_jrnl.tex (v1.4b, by Michael Shell, from the IEEEtran package on CTAN): the starting main.tex of a",
  '  new IEEE paper. LaTeX Project Public License 1.3 (https://www.latex-project.org/lppl/); their legal notice is kept in each file.',
  '',
  ...rows.filter((r) => r.text).flatMap((r) => ['='.repeat(78), `${r.name} ${r.version} (${r.license})`, '='.repeat(78), r.text, ''])
].join('\n')
writeFileSync(join(ROOT, 'licenses', 'third-party.txt'), out + '\n')
console.log('wrote licenses/third-party.txt')
if (bad.length) {
  console.log('NOT on the permissive list (check by hand before shipping):')
  for (const r of bad) console.log(`  ${r.name} ${r.version}: ${r.license}`)
  process.exit(1)
}
