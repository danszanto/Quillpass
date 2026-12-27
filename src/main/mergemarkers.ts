import { readdirSync } from 'fs'
import { join, relative } from 'path'
import git from 'isomorphic-git'

// Every symbolic link in the paper (paths relative to it, forward slashes), .git left out.
export function linksIn(root: string, dir = root): string[] {
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== '.git').flatMap((e) => {
    const abs = join(dir, e.name)
    return e.isSymbolicLink() ? [relative(root, abs).replace(/\\/g, '/')] : e.isDirectory() ? linksIn(root, abs) : []
  })
}

// Runs a merge that is known to conflict, leaving the conflict markers in the working tree and index. isomorphic-git
// then writes every file of the merged paper without looking for symbolic links (its checkout does look), so a link in
// the paper would send a co-author's text to wherever it points. A paper with links is left alone instead (security
// audit #27): returns the links that stopped it, or [] when the merge ran.
export async function mergeWithMarkers(opts: Parameters<typeof git.merge>[0] & { dir: string }): Promise<string[]> {
  const links = linksIn(opts.dir)
  if (links.length) return links
  try { await git.merge({ ...opts, abortOnConflict: false }) } catch (e) {
    if ((e as { code?: string }).code !== 'MergeConflictError') throw e
  }
  return []
}
