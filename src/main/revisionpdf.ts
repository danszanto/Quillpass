// The PDF of any revision of the paper, for the Diff pane's PDF overlay: the commit's files are written to a scratch folder
// and compiled like any paper (own build folder, so the Preview's build is untouched). A commit never changes, so its
// PDF is kept and reused; "working" (the unsaved folder) is compiled from the folder itself every time.
import { fs } from './paperfs.ts'
import { dirname, join } from 'path'
import { compilePaper } from './compile.ts'
import { treeFiles } from './history.ts'
import git from 'isomorphic-git'
import type { CompileResult, TexStatus } from '../shared/types'

export const WORKING_REV = 'working'
// A revision names a folder below cacheRoot, so only a commit id (or "working") gets through (security audit #33).
export const checkRev = (rev: unknown): void => { if (rev !== WORKING_REV && !/^[0-9a-f]{40}$/.test(String(rev))) throw new Error('Not a commit') }
const KEEP = 8 // ponytail: commits whose PDF is kept; the oldest go first. A size limit would be fairer for huge papers.

export interface RevisionPdfOptions {
  repoDir: string
  cacheRoot: string          // one folder per paper
  rev: string                // a commit id, or WORKING_REV
  mainFile: string
  tex: Pick<TexStatus, 'binDir' | 'distro'>
}

async function exportTree(dir: string, oid: string, dest: string): Promise<void> {
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(dest, { recursive: true })
  for (const [path, blobOid] of await treeFiles(dir, oid)) {
    const { blob } = await git.readBlob({ fs, dir, oid: blobOid })
    const file = join(dest, path)
    fs.mkdirSync(dirname(file), { recursive: true })
    fs.writeFileSync(file, blob)
  }
}

export async function revisionPdf(o: RevisionPdfOptions): Promise<{ pdf: Buffer | null; result: CompileResult | null }> {
  checkRev(o.rev)
  const job = o.mainFile.replace(/\.tex$/i, '')
  const root = join(o.cacheRoot, o.rev)
  const buildDir = join(root, 'build')
  const pdfPath = join(buildDir, `${job}.pdf`)
  if (o.rev !== WORKING_REV && fs.existsSync(pdfPath)) return { pdf: fs.readFileSync(pdfPath), result: null }

  const srcDir = o.rev === WORKING_REV ? o.repoDir : join(root, 'src')
  if (o.rev !== WORKING_REV) await exportTree(o.repoDir, o.rev, srcDir)
  const result = await compilePaper({ srcDir, buildDir, tex: o.tex, mainFile: o.mainFile })
  if (o.rev !== WORKING_REV) fs.rmSync(srcDir, { recursive: true, force: true })
  prune(o.cacheRoot)
  return { pdf: fs.existsSync(pdfPath) ? fs.readFileSync(pdfPath) : null, result }
}

function prune(cacheRoot: string): void {
  const old = fs.readdirSync(cacheRoot).filter((n) => n !== WORKING_REV)
    .map((n) => ({ n, t: fs.statSync(join(cacheRoot, n)).mtimeMs })).sort((a, b) => b.t - a.t).slice(KEEP)
  for (const { n } of old) fs.rmSync(join(cacheRoot, n), { recursive: true, force: true })
}
