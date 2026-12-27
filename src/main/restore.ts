// Restore: make the paper's files match an older commit and record that as a NEW commit on top of the current history
// (nothing is rewritten or lost; every commit in between stays in the log). Comments (.quillpass/, .gitpaper/) and the status file
// are about the paper's life, not its text, so they are left as they are.
import { fs } from './paperfs.ts'
import { dirname } from 'path'
import git from 'isomorphic-git'
import { stageAll } from './stage.ts'
import { INTERNAL, treeFiles } from './history.ts'
import { clearLinks, inPaper } from './inpaper.ts'

type Author = { name: string; email: string }

// Throws DIRTY when there are unsaved changes (they would be overwritten) and returns false when the paper already is
// exactly that version.
export async function restoreVersion(dir: string, oid: string, author: Author, message: string): Promise<boolean> {
  if ((await git.statusMatrix({ fs, dir })).some(([, h, w, s]) => !(h === 1 && w === 1 && s === 1))) throw new Error('DIRTY')
  const target = await treeFiles(dir, oid)
  const current = (await git.listFiles({ fs, dir, ref: 'HEAD' })).filter((p) => !INTERNAL.test(p))
  for (const [path, blobOid] of target) {
    const { blob } = await git.readBlob({ fs, dir, oid: blobOid })
    const file = clearLinks(dir, path) // a symbolic link in the way is replaced, never written through (security audit #2)
    fs.mkdirSync(dirname(file), { recursive: true })
    fs.writeFileSync(file, blob)
  }
  for (const path of current) if (!target.has(path)) { try { fs.rmSync(inPaper(dir, path), { force: true }) } catch { /* through a link: not ours to delete */ } }
  if (!(await stageAll(dir))) return false
  await git.commit({ fs, dir, message, author })
  return true
}
