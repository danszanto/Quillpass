import { basename, delimiter, dirname, join } from 'path'
import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'fs'
import { runCapture } from './proc.ts'
import { verifierEnv } from './tlverify.ts'
import type { TexMessage } from '../shared/types'

// Installing missing LaTeX packages into Quillpass's managed TinyTeX with tlmgr. Pure Node (no electron)
// so packages.check.mjs can run it. Only used for the managed TinyTeX: MiKTeX installs packages by
// itself, and a system TeX Live may need admin rights, so those are never touched.

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name)

// ── What the paper asks for ───────────────────────────────────────────────────

// File names (tikz.sty, acmart.cls, IEEEtran.bst) the paper's own .tex files ask for. A comment
// stripper keeps "%\usepackage{foo}" from triggering an install.
export function scanPackages(srcDir: string): string[] {
  const wanted = new Set<string>()
  const add = (list: string, ext: string): void => {
    for (const raw of list.split(',')) {
      const name = raw.trim()
      if (/^[\w.+-]+$/.test(name)) wanted.add(`${name}.${ext}`) // names with a path are the paper's own files
    }
  }
  let budget = 300 // files, so a huge repo can't make the scan slow
  const walk = (dir: string, depth: number): void => {
    if (depth > 6) return
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git' || e.isSymbolicLink()) continue // links are never followed (see inpaper.ts)
      const p = join(dir, e.name)
      if (e.isDirectory()) { walk(p, depth + 1); continue }
      if (!/\.tex$/i.test(e.name) || budget-- <= 0) continue
      const text = readFileSync(p, 'utf8').replace(/(^|[^\\])%.*$/gm, '$1')
      for (const m of text.matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) add(m[1], 'sty')
      for (const m of text.matchAll(/\\(?:documentclass|LoadClass)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) add(m[1], 'cls')
      for (const m of text.matchAll(/\\bibliographystyle\s*\{([^}]*)\}/g)) add(m[1], 'bst')
    }
  }
  walk(srcDir, 0)
  return [...wanted]
}

// From a compile's messages: files TeX said it couldn't find. Only TeX-library file types — a missing
// "chapter1.tex" is the user's own problem, not a package.
export function missingFromMessages(messages: TexMessage[]): string[] {
  const out = new Set<string>()
  for (const m of messages) {
    const x = m.message.match(/File [`'](.+?)' not found/)
    if (x && /^[\w.+-]+\.(sty|cls|clo|def|cfg|fd|bst|bbx|cbx|lbx)$/i.test(x[1])) out.add(x[1])
    // a font whose metrics aren't installed: "Font OT1/pcr/m/n/10=pcrr7t at 10.0pt not loadable: Metric (TFM) file not found"
    const font = m.message.match(/Font [^=]*=([\w-]+) at .*not loadable: Metric \(TFM\) file not found/)
    if (font) out.add(`${font[1]}.tfm`)
  }
  return [...out]
}

// ── tlmgr ─────────────────────────────────────────────────────────────────────

export function hasTlmgr(binDir: string): boolean {
  if (process.platform !== 'win32') return existsSync(join(binDir, 'tlmgr'))
  const root = dirname(dirname(binDir))
  return existsSync(join(root, 'tlpkg', 'tlperl', 'bin', 'perl.exe')) && existsSync(join(root, 'texmf-dist', 'scripts', 'texlive', 'tlmgr.pl'))
}

// On Windows tlmgr is a .bat (Node can't spawn those safely, and cmd.exe would mangle regex arguments),
// so run what the .bat runs: TeX Live's bundled perl on tlmgr.pl.
function tlmgrRunner(binDir: string): { cmd: string; pre: string[]; env: NodeJS.ProcessEnv } {
  if (process.platform !== 'win32') return { cmd: join(binDir, 'tlmgr'), pre: [], env: { ...process.env, PATH: `${binDir}${delimiter}${process.env.PATH ?? ''}` } }
  const root = dirname(dirname(binDir))
  const perlBin = join(root, 'tlpkg', 'tlperl', 'bin')
  return {
    cmd: join(perlBin, 'perl.exe'),
    pre: [join(root, 'texmf-dist', 'scripts', 'texlive', 'tlmgr.pl')],
    env: { ...process.env, PERL5LIB: join(root, 'tlpkg', 'tlperl', 'lib'), PATH: [perlBin, binDir, process.env.PATH ?? ''].join(delimiter) }
  }
}

// Every run checks the package catalogue's signature with Quillpass's verifier (tlverify.ts), so every package and
// tlmgr's own updates come from what TeX Live signed (security audit #12). tlmgr itself goes on with some catalogues it
// couldn't verify, saying only "(not verified: …)" before it does anything: a run that says so is stopped (audit #26).
const NOT_VERIFIED = /\(not verified/i
function tlmgr(binDir: string, args: string[], timeoutMs: number, onLine?: (l: string) => void): ReturnType<typeof runCapture> {
  const r = tlmgrRunner(binDir)
  const env = { ...r.env, ...verifierEnv(dirname(dirname(binDir)), r.env.PATH ?? '') }
  return runCapture(r.cmd, [...r.pre, '--verify-repo=all', ...args], { env, timeoutMs, onLine, stopOn: NOT_VERIFIED })
}

// "pgf:\n\ttexmf-dist/tex/latex/pgf/frontendlayer/tikz.sty" → { pgf: ['texmf-dist/…/tikz.sty'] }
export function parseSearch(output: string): Record<string, string[]> {
  const found: Record<string, string[]> = {}
  let pkg: string | null = null
  for (const line of output.split(/\r?\n/)) {
    const head = line.match(/^([\w.+-]+):$/)
    if (head) { pkg = head[1]; found[pkg] = []; continue }
    if (pkg && /^\s+\S/.test(line)) found[pkg].push(line.trim())
  }
  return found
}

// For each wanted file, the package that ships it as a runtime file (not docs or sources).
export function pickPackages(found: Record<string, string[]>, files: string[]): { packages: string[]; unknown: string[] } {
  const packages = new Set<string>()
  const unknown: string[] = []
  for (const file of files) {
    const hit = Object.entries(found).find(([, paths]) =>
      paths.some((p) => p.endsWith(`/${file}`) && !/\/(doc|source)\//.test(p)))
    if (hit) packages.add(hit[0]); else unknown.push(file)
  }
  return { packages: [...packages], unknown }
}

// Which of `files` can TeX not find? (kpsewhich prints only the ones it finds; cwd is searched too,
// so the paper's own .sty files count as found.)
export async function missingFiles(binDir: string, files: string[], cwd: string): Promise<string[]> {
  if (!files.length) return []
  const env = { ...process.env, PATH: `${binDir}${delimiter}${process.env.PATH ?? ''}` }
  const r = await runCapture(join(binDir, exe('kpsewhich')), files, { cwd, env, timeoutMs: 30_000 })
  const found = new Set(r.output.split(/\r?\n/).filter(Boolean).map((p) => basename(p.trim())))
  return files.filter((f) => !found.has(f))
}

export interface EnsureResult {
  installed: string[]   // files that were missing and are now available
  unknown: string[]     // files no TeX Live package provides
  error?: string        // lookup or install failed (offline, repository error, timeout)
  offline?: boolean     // the repository couldn't be reached — don't try again during this compile
}

// true/false = the package repository answered / didn't answer within 6 s; null = couldn't tell.
async function repositoryReachable(binDir: string): Promise<boolean | null> {
  try {
    const r = await tlmgr(binDir, ['option', 'repository'], 30_000)
    const url = r.output.match(/https?:\/\/\S+/)?.[0]
    if (!url) return null
    await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(6000) }) // any HTTP answer means reachable
    return true
  } catch (e) {
    return (e as Error).name === 'TimeoutError' || (e as Error).name === 'TypeError' ? false : null
  }
}

// TeX reports a missing package at the line it had read ahead to — usually the line after the
// \usepackage — so move such an error onto the line that actually names the file. Searches upward from
// the reported line; leaves the message alone if no line mentions it.
export function relocateMissing(messages: TexMessage[], read: (file: string) => string | null): TexMessage[] {
  return messages.map((m) => {
    const x = m.message.match(/File [`'](.+?)\.(sty|cls|clo|def|cfg|fd|bst|bbx|cbx|lbx)' not found/)
    if (!x || !m.file || !m.line) return m
    const text = read(m.file)
    if (text === null) return m
    const lines = text.split(/\r?\n/)
    const loads = new RegExp(`\\\\(usepackage|RequirePackage|documentclass|LoadClass|bibliographystyle)\\b[^%]*\\b${escapeRe(x[1])}\\b`)
    for (let i = Math.min(m.line, lines.length) - 1; i >= 0; i--) {
      if (loads.test(lines[i])) return { ...m, line: i + 1, context: lines[i].trim() }
    }
    return m
  })
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Makes sure TeX can find each file, installing the packages that provide any missing ones.
// dryRun asks tlmgr to resolve and report without installing (used by the check).
export async function ensureFiles(
  binDir: string, files: string[], cwd: string, onStatus?: (s: string) => void, dryRun = false
): Promise<EnsureResult> {
  const missing = await missingFiles(binDir, files, cwd)
  if (!missing.length) return { installed: [], unknown: [] }
  if (!hasTlmgr(binDir)) return { installed: [], unknown: missing, error: 'tlmgr was not found in this TeX installation' }

  onStatus?.('Looking up missing packages…')
  // tlmgr's own network timeouts are very long, so an offline machine used to wait minutes. A quick probe
  // of the repository decides how long to wait; it only shortens the wait (a proxy that blocks this probe
  // but not tlmgr still gets 25 s, far more than a normal lookup needs).
  const reachable = await repositoryReachable(binDir)
  const search = await (dryRun ? tlmgrPlain : tlmgrUpdating)(binDir, ['search', '--global', '--file', `/(${missing.map(escapeRe).join('|')})$`], reachable === false ? 25_000 : 120_000, onStatus)
  if (search.timedOut || NOT_VERIFIED.test(search.output) || !/package repository/.test(search.output)) {
    const offline = reachable === false
    return {
      installed: [], unknown: [], offline,
      error: offline ? "Couldn't reach the package repository — check your internet connection"
        : search.timedOut ? 'Looking up packages timed out' : `Couldn't look up the packages: ${tlmgrReason(search.output)}`
    }
  }
  const { packages, unknown } = pickPackages(parseSearch(search.output), missing)
  if (!packages.length) return { installed: [], unknown }

  onStatus?.(`Installing ${packages.join(', ')}…`)
  const install = await (dryRun ? tlmgrPlain : tlmgrUpdating)(binDir, ['install', ...(dryRun ? ['--dry-run'] : []), ...packages], 10 * 60_000, onStatus, (line) => { // a dry run never updates tlmgr either
    const m = line.match(/\[(\d+)\/(\d+)[^\]]*\] install: (\S+)/)
    if (m) onStatus?.(`Installing ${m[3]} (${m[1]}/${m[2]})…`)
  })
  if (dryRun) return { installed: [], unknown }
  const still = await missingFiles(binDir, missing, cwd) // the real test of success: can TeX find them now?
  const installed = missing.filter((f) => !still.includes(f) )
  const failedHere = still.filter((f) => !unknown.includes(f))
  return {
    installed, unknown,
    error: install.timedOut ? 'Installing timed out' : failedHere.length ? `Couldn't install ${failedHere.join(', ')}: ${tlmgrReason(install.output)}` : undefined
  }
}

const tail = (s: string): string => s.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 300)

// TeX Live moves on, and an older tlmgr then refuses to install anything ("tlmgr itself needs to be updated") until it
// has updated itself. The package lookup still works, so this shows up at install time.
export const needsSelfUpdate = (output: string): boolean => /tlmgr itself needs to be updated/i.test(output)

// Why a tlmgr run failed, in a sentence: its own reason, not the last lines (which are often a separator and a
// signature note that are not the cause).
export function tlmgrReason(output: string): string {
  if (needsSelfUpdate(output)) return "TinyTeX's package manager (tlmgr) needs to update itself first"
  if (NOT_VERIFIED.test(output) || /signature verification|BADSIG|NO_PUBKEY/i.test(output)) return "The package repository's signature didn't check out, so nothing was installed. This can happen while a mirror is updating: try again later"
  const lines = output.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^=+$/.test(l))
  const why = lines.find((l) => /\b(error|cannot|can't|could not|couldn't|failed|not found|no such|denied|refus)/i.test(l))
  return (why ?? lines.filter((l) => !/Terminating; please see/i.test(l)).slice(-1)[0] ?? tail(output)).replace(/^tlmgr(\.pl)?:\s*/, '').slice(0, 300)
}

// The same signature as tlmgrUpdating, without the self-update (for dry runs, which must change nothing).
const tlmgrPlain = (binDir: string, args: string[], timeoutMs: number, _onStatus?: (s: string) => void, onLine?: (l: string) => void): ReturnType<typeof runCapture> => tlmgr(binDir, args, timeoutMs, onLine)

// A tlmgr command that, if tlmgr says it must update itself first, runs `tlmgr update --self` once and tries again.
async function tlmgrUpdating(binDir: string, args: string[], timeoutMs: number, onStatus?: (s: string) => void, onLine?: (l: string) => void): ReturnType<typeof runCapture> {
  const first = await tlmgr(binDir, args, timeoutMs, onLine)
  if (NOT_VERIFIED.test(first.output) || !needsSelfUpdate(first.output)) return first
  onStatus?.("Updating TinyTeX's package manager…")
  if (process.platform === 'win32') rmSync(windowsUpdater(binDir), { force: true }) // what tlmgr.bat does first: no stale updater
  const self = await tlmgr(binDir, ['update', '--self'], 10 * 60_000)
  if (self.timedOut) return first
  if (process.platform === 'win32') await finishWindowsSelfUpdate(binDir)
  return tlmgr(binDir, args, timeoutMs, onLine)
}

// On Windows tlmgr can't replace itself while running: `update --self` leaves <root>\temp\updater-w32, which its
// launcher tlmgr.bat renames to .bat and runs after tlmgr exits. Quillpass runs tlmgr's perl directly (see tlmgrRunner),
// so it does that last step itself. Returns whether an updater was run.
const windowsUpdater = (binDir: string): string => join(binDir, '..', '..', 'temp', 'updater-w32')
export async function finishWindowsSelfUpdate(binDir: string): Promise<boolean> {
  const updater = windowsUpdater(binDir)
  if (!existsSync(updater)) return false
  const bat = `${updater}.bat`
  rmSync(bat, { force: true })
  renameSync(updater, bat)
  // a fixed path inside the TeX installation, nothing from the paper: run it as tlmgr.bat would
  await runCapture(process.env.ComSpec || 'cmd.exe', ['/d', '/c', bat], { cwd: join(binDir, '..', '..'), env: process.env, timeoutMs: 5 * 60_000 })
  return true
}

// ── Installed packages (managed TinyTeX) ──────────────────────────────────────

export interface InstalledPackage { name: string; description: string; core: boolean }

// The engines, BibTeX, the LaTeX kernel and base packages, standard fonts and tlmgr itself: the list shows these but
// won't remove them (reinstalling them is fine). Everything else — packages added for a paper or a template — can
// go, and the compile-time installer brings one back if a paper needs it again.
const CORE = /^(collection-|scheme-|texlive|tlmgr$|latex|tex$|tex-ini|kpathsea|luatex|luahbtex|pdftex|xetex|etex$|plain$|cm$|lm|knuth|hyphen|hyph-|dehyph|dvips|dvipdfmx|extractbb|metafont|mfware|modes$|amsfonts$|amsmath$|amscls$|babel$|bibtex$|graphics|tools$|l3|firstaid|glyphlist|tlgs|tlperl|unicode-data|xetexconfig|psnfss|helvetic|times$|symbol$|zapfding)/
const isCore = (name: string): boolean => CORE.test(name) || name.includes('.')

export function parseInstalled(output: string): InstalledPackage[] {
  const out: InstalledPackage[] = []
  for (const line of output.split(/\r?\n/)) {
    const m = line.match(/^i (\S+): ?(.*)$/)
    if (m) out.push({ name: m[1], description: m[2].trim(), core: isCore(m[1]) })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

export async function listInstalled(binDir: string): Promise<InstalledPackage[]> {
  if (!hasTlmgr(binDir)) return []
  const r = await tlmgr(binDir, ['list', '--only-installed'], 120_000)
  return parseInstalled(r.output)
}

// Removes or reinstalls one package. Returns an error message, or null when it worked.
export async function packageAction(binDir: string, name: string, action: 'uninstall' | 'reinstall', onLine?: (l: string) => void): Promise<string | null> {
  if (!/^[\w.+-]+$/.test(name)) return 'Not a package name'
  if (action === 'uninstall' && isCore(name)) return `${name} is part of the base installation and can't be removed`
  const args = action === 'uninstall' ? ['remove', name] : ['install', '--reinstall', name]
  const r = await tlmgr(binDir, args, 10 * 60_000, onLine)
  if (r.timedOut) return 'Timed out'
  const installed = (await listInstalled(binDir)).some((p) => p.name === name)
  if (action === 'uninstall' ? installed : !installed) return tail(r.output) || 'tlmgr reported an error'
  return null
}
