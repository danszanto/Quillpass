import { delimiter, join } from 'path'
import { homedir } from 'os'
import { createHash } from 'crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, rmSync } from 'fs'
import { once } from 'events'
import { spawn } from 'child_process'
import type { TexProgress, TexStatus } from '../shared/types'

// Pure Node on purpose (no electron import): the app's folders are passed in, which keeps this
// runnable under tex.check.mjs. Quillpass's own TinyTeX lives in `managedDir`; otherwise whatever
// LaTeX is on PATH is used (MiKTeX, TeX Live, MacTeX…).

const RELEASES_URL = 'https://api.github.com/repos/rstudio/tinytex-releases/releases/latest'
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name)

// Finds a directory containing pdflatex under `root`. TinyTeX's top folder differs per OS
// (TinyTeX, .TinyTeX) and the bin dir per arch, so search instead of hardcoding.
function findBinDir(root: string, depth = 4): string | null {
  if (depth < 0 || !existsSync(root)) return null
  let entries
  try { entries = readdirSync(root, { withFileTypes: true }) } catch { return null }
  if (entries.some((e) => (e.isFile() || e.isSymbolicLink()) && e.name === exe('pdflatex'))) return root
  for (const e of entries) {
    if (!e.isDirectory()) continue
    const hit = findBinDir(join(root, e.name), depth - 1)
    if (hit) return hit
  }
  return null
}

function systemBinDir(pathVar: string): string | null {
  return pathVar.split(delimiter).find((dir) => dir && existsSync(join(dir, exe('pdflatex')))) ?? null
}

export function texStatus(managedDir: string, pathVar = process.env.PATH ?? ''): TexStatus {
  const managed = findBinDir(managedDir)
  const binDir = managed ?? systemBinDir(pathVar)
  if (!binDir) return { found: false, source: null, distro: null, binDir: null }
  return {
    found: true,
    source: managed ? 'managed' : 'system',
    distro: managed ? 'tinytex' : binDir.toLowerCase().includes('miktex') ? 'miktex' : 'texlive',
    binDir
  }
}

// TinyTeX's own installer refuses to live in a path with spaces or non-ASCII characters (its
// tools — tlmgr, perl scripts — break on them), falling back to ProgramData. userData often has
// a space ("Daniel Szanto", macOS "Application Support"), so only use it when it's clean.
// The first folder is where a new TinyTeX goes, the others where an earlier version put one. In ProgramData, which all
// users of the computer share, each user has a folder of their own; see texfolder.ts for what is checked there.
export function managedDirs(userDataDir: string, platform = process.platform, env = process.env, home = homedir()): string[] {
  const preferred = join(userDataDir, 'tex')
  if (/^[!-~]+$/.test(preferred)) return [preferred]
  if (platform === 'win32') {
    const shared = env.ProgramData ?? 'C:\\ProgramData'
    const user = createHash('sha256').update(userDataDir.toLowerCase()).digest('hex').slice(0, 8)
    return [join(shared, `Quillpass-${user}`, 'tex'), join(shared, 'GitPaper', 'tex')]
  }
  return [join(home, platform === 'darwin' ? 'Library/GitPaper' : '.gitpaper', 'tex')]
}

// ── Install ───────────────────────────────────────────────────────────────────

export interface ReleaseAsset { name: string; browser_download_url: string; digest?: string }

// "TinyTeX-1" is the ~70 MB variant: enough for most papers, and missing packages come from tlmgr.
export function pickAsset(assets: ReleaseAsset[], platform: string, arch: string): ReleaseAsset | undefined {
  const pattern =
    platform === 'win32' ? /^TinyTeX-1-windows-v[\d.]+\.exe$/
    : platform === 'darwin' ? /^TinyTeX-1-darwin-v[\d.]+\.tar\.xz$/
    : platform === 'linux' ? (arch === 'arm64' ? /^TinyTeX-1-linux-arm64-v[\d.]+\.tar\.xz$/ : /^TinyTeX-1-linux-x86_64-v[\d.]+\.tar\.xz$/)
    : null
  return pattern ? assets.find((a) => pattern.test(a.name)) : undefined
}

// Streams `url` to `dest`, reporting 0–1 progress (null if the size is unknown), and refuses the
// file unless its SHA-256 matches `sha256`.
export async function downloadVerified(
  url: string, dest: string, sha256: string, onProgress: (fraction: number | null) => void
): Promise<void> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`DOWNLOAD_FAILED:${res.status}`)
  const total = Number(res.headers.get('content-length')) || 0
  const out = createWriteStream(dest)
  let got = 0
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    got += chunk.length
    if (!out.write(chunk)) await once(out, 'drain')
    onProgress(total ? got / total : null)
  }
  await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))

  const hash = createHash('sha256')
  for await (const chunk of createReadStream(dest)) hash.update(chunk)
  if (hash.digest('hex') !== sha256.toLowerCase()) {
    rmSync(dest, { force: true })
    throw new Error('CHECKSUM_MISMATCH')
  }
}

function run(cmd: string, args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, cwd })
    let err = ''
    p.stderr?.on('data', (d) => { err += d })
    p.on('error', reject)
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`EXTRACT_FAILED:${cmd} exited ${code} ${err.slice(-300)}`))))
  })
}

let installing = false

// Downloads, verifies and unpacks TinyTeX into `managedDir`, replacing any previous managed copy.
// Windows ships a 7-Zip self-extractor: it takes only `-y` (no prompts) and unpacks into its working
// directory — there is no `-o` (that exits 7) — so run it with cwd = managedDir. macOS/Linux ship .tar.xz.
export async function installManagedTex(
  managedDir: string, workDir: string, onProgress: (p: TexProgress) => void
): Promise<TexStatus> {
  if (installing) throw new Error('ALREADY_INSTALLING')
  installing = true
  try {
    onProgress({ phase: 'downloading', percent: null })
    const release = (await (await fetch(RELEASES_URL)).json()) as { assets?: ReleaseAsset[] }
    const asset = pickAsset(release.assets ?? [], process.platform, process.arch)
    if (!asset) throw new Error('NO_ASSET_FOR_PLATFORM')
    const sha = asset.digest?.replace(/^sha256:/, '')
    if (!sha) throw new Error('NO_DIGEST') // never run a download we can't verify

    rmSync(workDir, { recursive: true, force: true })
    mkdirSync(workDir, { recursive: true })
    const archive = join(workDir, asset.name)
    await downloadVerified(asset.browser_download_url, archive, sha, (f) =>
      onProgress({ phase: 'downloading', percent: f === null ? null : Math.round(f * 100) }))

    onProgress({ phase: 'extracting' })
    rmSync(managedDir, { recursive: true, force: true })
    mkdirSync(managedDir, { recursive: true })
    try {
      if (process.platform === 'win32') await run(archive, ['-y'], managedDir)
      else await run('tar', ['-xf', archive, '-C', managedDir])

      const status = texStatus(managedDir, '')
      if (status.source !== 'managed' || !status.binDir) throw new Error('INSTALL_INCOMPLETE')
      await run(join(status.binDir, exe('pdflatex')), ['--version'])
      return status
    } catch (e) {
      rmSync(managedDir, { recursive: true, force: true }) // don't leave a half-unpacked tree behind
      throw e
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true })
    installing = false
  }
}
