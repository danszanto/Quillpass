import { fs } from './paperfs.ts'
import git from 'isomorphic-git'

// Stages additions, edits and deletions. Returns false if the tree is clean.
export async function stageAll(dir: string): Promise<boolean> {
  const rows = await git.statusMatrix({ fs, dir })
  const changed = rows.filter(([, head, workdir, stage]) => !(head === 1 && workdir === 1 && stage === 1))
  for (const [filepath, , workdir] of changed) {
    if (workdir === 0) await git.remove({ fs, dir, filepath })
    else await git.add({ fs, dir, filepath })
  }
  return changed.length > 0
}
