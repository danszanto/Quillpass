// The git calls that act on a paper's branch. A co-author may name a tag like the branch, and isomorphic-git takes a short
// name like `main` for the tag first: a push then sends the tag's commit (and reports success), and a checkout puts the
// tag's text in the folder. So the branch always goes by its full name here (security audit #55).
import git from 'isomorphic-git'
import { fs } from './paperfs.ts'
import type { Remote } from './gitauth.ts'

export const branchOf = async (dir: string): Promise<string> => (await git.currentBranch({ fs, dir })) ?? 'main'
export const localRef = (branch: string): string => `refs/heads/${branch}`
export const trackingRef = (branch: string): string => `refs/remotes/origin/${branch}`

// Every branch, not singleBranch: isomorphic-git leaves out the tags with it, and named versions are tags. The tags come
// second, once the branch is checked out; if that fails, the next fetch brings them.
export async function clonePaper(dir: string, net: Remote): Promise<void> {
  await git.clone({ fs, dir, noTags: true, ...net })
  await fetchPaper(dir, net).catch(() => undefined)
}

export async function fetchPaper(dir: string, net: Remote): Promise<string> {
  const branch = await branchOf(dir)
  await git.fetch({ fs, dir, remote: 'origin', ref: branch, remoteRef: localRef(branch), tags: true, ...net })
  return branch
}

// Throws NOT_PUSHED if what the folder is on is not what GitHub now has, so "Pushed" is never said wrongly.
export async function pushPaper(dir: string, net: Remote): Promise<void> {
  const branch = await branchOf(dir)
  await git.push({ fs, dir, remote: 'origin', ref: localRef(branch), remoteRef: localRef(branch), ...net })
  if ((await git.resolveRef({ fs, dir, ref: 'HEAD' })) !== (await git.resolveRef({ fs, dir, ref: trackingRef(branch) }))) throw new Error('NOT_PUSHED')
}

// Puts the branch's files in the folder. `force`: also over changed files (undoing a merge).
export async function checkoutPaper(dir: string, force = false): Promise<void> {
  await git.checkout({ fs, dir, ref: localRef(await branchOf(dir)), force })
}
