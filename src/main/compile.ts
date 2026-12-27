import { delimiter, join } from 'path'
import {
  copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync
} from 'fs'
import { spawn } from 'child_process'
import { needsRerun, parseTexLog, usesBibtex } from '../shared/texlog.ts'
import { killTree } from './proc.ts'
import { isReservedDir } from '../shared/names.ts'
import { ensureFiles, hasTlmgr, missingFromMessages, relocateMissing, scanPackages } from './packages.ts'
import type { EnsureResult } from './packages.ts'
import type { CompileResult, TexMessage, TexStatus } from '../shared/types'

// Pure Node (no electron import) so compile.check.mjs can run it against a real TeX install.
//
// Like Overleaf, the paper is compiled from a copy: the working tree is synced into `buildDir`,
// and TeX runs there. Aux/log/pdf files never appear in the repo, and plain relative paths just work.

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name)

// Build outputs that must survive between compiles (cross-references need last run's .aux).
// Source files deleted from the repo are removed from the copy; these are left alone.
const ARTIFACT = /\.(aux|log|bbl|blg|out|toc|lof|lot|synctex\.gz|fls|fdb_latexmk|nav|snm|bcf|run\.xml|idx|ind|ilg|glo|gls|brf|xdv|vrb)$/i

// Paper files that never reach the build folder, because TeX's programs would load or run them instead of their own: a
// format file (pdflatex.fmt replaces LaTeX itself), and on Windows a program, which is looked for in the current folder
// before PATH (a repstopdf.bat in the paper would run when TeX starts repstopdf). Security audit #29.
const NEVER_COPIED = process.platform === 'win32' ? /\.(fmt|base|mem|exe|com|bat|cmd|dll)$/i : /\.(fmt|base|mem)$/i

// Mirrors src → dst: copies new/changed files (size + mtime), creates directories (so \include can
// write sections/x.aux), and removes stale source files. Skips .git and NEVER_COPIED. Artifacts are never removed.
export function syncDir(src: string, dst: string): void {
  mkdirSync(dst, { recursive: true })
  const wanted = new Set<string>()
  for (const e of readdirSync(src, { withFileTypes: true })) {
    if (e.name === '.git' || isReservedDir(e.name)) continue // repo metadata and comment data aren't part of the paper
    if (e.isSymbolicLink()) continue // never copy what a link points at into the build (see inpaper.ts)
    if (!e.isDirectory() && NEVER_COPIED.test(e.name)) continue // one copied by an earlier version is removed below
    wanted.add(e.name)
    const s = join(src, e.name)
    const d = join(dst, e.name)
    if (e.isDirectory()) { syncDir(s, d); continue }
    const st = statSync(s)
    const old = existsSync(d) ? statSync(d) : null
    if (old && old.size === st.size && Math.abs(old.mtimeMs - st.mtimeMs) < 1) continue
    copyFileSync(s, d)
    utimesSync(d, st.atime, st.mtime) // keep mtimes equal so the next sync can skip it
  }
  for (const e of readdirSync(dst, { withFileTypes: true })) {
    if (wanted.has(e.name) || e.isDirectory() || ARTIFACT.test(e.name)) continue
    rmSync(join(dst, e.name), { force: true })
  }
}

interface RunResult { code: number | null; timedOut: boolean }

function run(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    // stdin closed and output ignored: TeX's log file is the source of truth, and nothing can prompt.
    const p = spawn(cmd, args, { cwd, env, windowsHide: true, stdio: 'ignore' })
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; killTree(p.pid) }, timeoutMs)
    p.on('error', (e) => { clearTimeout(timer); reject(e) })
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, timedOut }) })
  })
}

const bibLines = (aux: string): string =>
  aux.split(/\r?\n/).filter((l) => /^\\(citation|bibdata|bibstyle)\{/.test(l)).join('\n')

function newestBibMtime(dir: string): number {
  let newest = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) newest = Math.max(newest, newestBibMtime(p))
    else if (/\.(bib|bst)$/i.test(e.name)) newest = Math.max(newest, statSync(p).mtimeMs)
  }
  return newest
}

// BibTeX only needs to run when its inputs changed: no .bbl yet, the cited keys / style / database
// list differ from the last compile, or a .bib/.bst is newer than the .bbl. Otherwise a compile of
// an unchanged paper would pay for BibTeX plus an extra pass every time.
function bibtexStale(buildDir: string, job: string, auxBefore: string, auxAfter: string): boolean {
  const bbl = join(buildDir, `${job}.bbl`)
  return !existsSync(bbl) || bibLines(auxBefore) !== bibLines(auxAfter) || newestBibMtime(buildDir) > statSync(bbl).mtimeMs
}

export interface CompileOptions {
  srcDir: string
  buildDir: string
  tex: Pick<TexStatus, 'binDir' | 'distro'>
  mainFile?: string
  timeoutMs?: number                    // per TeX process; a runaway document is killed after this
  onStatus?: (text: string) => void
  // A file written into the build copy after syncing (a figure's preview document); mainFile may name it.
  extra?: { name: string; text: string }
}

export async function compilePaper(o: CompileOptions): Promise<CompileResult> {
  const started = Date.now()
  const main = o.mainFile ?? 'main.tex'
  const job = main.replace(/\.tex$/i, '')
  const timeout = o.timeoutMs ?? 60_000
  if (!o.tex.binDir) throw new Error('NO_TEX')
  if (!existsSync(join(o.srcDir, main)) && o.extra?.name !== main) throw new Error('NO_MAIN_TEX')

  syncDir(o.srcDir, o.buildDir)
  if (o.extra) writeFileSync(join(o.buildDir, o.extra.name), o.extra.text, 'utf8')
  // main.pdf from an earlier compile must not look like this compile's result
  rmSync(join(o.buildDir, `${job}.pdf`), { force: true })

  // A shared paper is a co-author's text, so whatever the TeX installation allows globally, a compile here runs with
  // restricted shell escape (only TeX's short list of safe helpers, such as bibtex and repstopdf), may write files only
  // below the paper's build folder ("p" = paranoid: no absolute paths, no "..", no dot files), and ignores a
  // "%&format" first line that would load a format file from the paper (security audit #10). TeX Live (and TinyTeX) read these from the environment; MiKTeX has flags for the first and the
  // last, and without --dont-parse-first-line a paper's first line could set --output-directory to any folder (#40).
  // Reading is NOT confined: openin_any=p is asked for too, but pdflatex on Windows (both distributions, checked) still
  // opens absolute, ".." and network paths, so a paper can read a file and send its text to a server as part of a file
  // name (#41). That is why a paper from someone else is compiled only after the user says they trust it (ipc.ts, mayCompile).
  const env = {
    ...process.env, PATH: `${o.tex.binDir}${delimiter}${process.env.PATH ?? ''}`, max_print_line: '1000',
    shell_escape: 'p', openin_any: 'p', openout_any: 'p', parse_first_line: 'f',
    NoDefaultCurrentDirectoryInExePath: '1' // Windows: never look for a program in the build folder (see NEVER_COPIED)
  }
  const miktex = o.tex.distro === 'miktex'
  const texArgs = [
    '-interaction=nonstopmode', '-file-line-error', '-synctex=1',
    // MiKTeX has no env-var override for the line width, and by default would open a GUI prompt for a
    // missing package (hanging the compile); install it silently instead.
    ...(miktex ? ['--max-print-line=1000', '--enable-installer', '--restrict-write18', '--dont-parse-first-line'] : []),
    main.startsWith('-') ? `./${main}` : main // a file named "-something.tex" is a file, never an option (security audit #11)
  ]
  const readOr = (file: string): string => (existsSync(file) ? readFileSync(file, 'utf8') : '')
  const auxPath = join(o.buildDir, `${job}.aux`)
  const logPath = join(o.buildDir, `${job}.log`)

  let timedOut = false
  const pass = async (label: string): Promise<string> => {
    o.onStatus?.(label)
    const r = await run(join(o.tex.binDir as string, exe('pdflatex')), texArgs, o.buildDir, env, timeout)
    if (r.timedOut) timedOut = true
    return readOr(logPath)
  }

  // One full build: pdflatex, BibTeX if needed, and extra passes until references settle. Returns the last log.
  const build = async (): Promise<string> => {
    let auxBefore = readOr(auxPath)
    let log = await pass('Compiling…')
    let auxAfter = readOr(auxPath)
    if (!timedOut && usesBibtex(auxAfter) && bibtexStale(o.buildDir, job, auxBefore, auxAfter)) {
      o.onStatus?.('Running BibTeX…')
      const r = await run(join(o.tex.binDir as string, exe('bibtex')), [job], o.buildDir, env, timeout)
      if (r.timedOut) timedOut = true
      else { auxBefore = auxAfter; log = await pass('Compiling…'); auxAfter = readOr(auxPath) }
    }
    for (let i = 0; i < 3 && !timedOut && (auxAfter !== auxBefore || needsRerun(log)); i++) {
      auxBefore = auxAfter
      log = await pass('Compiling again to settle references…')
      auxAfter = readOr(auxPath)
    }
    return log
  }

  // The managed TinyTeX ships a minimal package set: fetch what the paper asks for before compiling, then
  // react to anything TeX still says it can't find. (MiKTeX installs for itself; a system TeX Live is left alone.)
  const canInstall = o.tex.distro === 'tinytex' && hasTlmgr(o.tex.binDir)
  const packageMessages: TexMessage[] = []
  const report = (r: EnsureResult, withUnknown: boolean): void => {
    if (r.error) packageMessages.push({ severity: 'error', kind: 'package', message: r.error, file: null, line: null })
    if (withUnknown) {
      for (const f of r.unknown) packageMessages.push({ severity: 'error', kind: 'package', message: `No TeX Live package provides ${f}`, file: null, line: null })
    }
  }
  const tried = new Set<string>()
  let repoDown = false // once the repository is known to be unreachable, don't wait on it again this compile
  if (canInstall) {
    // Files nothing provides aren't reported here (they may be the paper's own) and aren't marked tried:
    // if TeX still can't find one, the round below reports it as a package problem.
    const pre = await ensureFiles(o.tex.binDir as string, scanPackages(o.srcDir), o.buildDir, o.onStatus)
    pre.installed.forEach((f) => tried.add(f))
    repoDown = pre.offline === true
    report(pre, false)
  }

  let messages: TexMessage[] = parseTexLog(await build())
  for (let round = 0; round < 4 && canInstall && !repoDown && !timedOut; round++) {
    const wanted = missingFromMessages(messages).filter((f) => !tried.has(f))
    if (!wanted.length) break
    wanted.forEach((f) => tried.add(f))
    const r = await ensureFiles(o.tex.binDir as string, wanted, o.buildDir, o.onStatus)
    repoDown = r.offline === true
    report(r, true)
    if (!r.installed.length) break
    messages = parseTexLog(await build())
  }
  // TeX reports a missing package on the line after the \usepackage that named it; point at the real line
  messages = relocateMissing(messages, (file) => {
    const p = join(o.srcDir, file)
    return existsSync(p) ? readFileSync(p, 'utf8') : null
  })
  messages = [...packageMessages, ...messages]
  if (timedOut) messages.push({ severity: 'error', message: `Compilation timed out after ${Math.round(timeout / 1000)} s and was stopped`, file: null, line: null })
  const hasPdf = existsSync(join(o.buildDir, `${job}.pdf`))
  if (!hasPdf && !messages.some((m) => m.severity === 'error')) {
    messages.push({ severity: 'error', message: 'TeX produced no PDF and reported no error — see the build log', file: null, line: null })
  }
  return {
    ok: hasPdf && !timedOut && !messages.some((m) => m.severity === 'error'),
    hasPdf, messages, timedOut, seconds: Math.round((Date.now() - started) / 100) / 10
  }
}
