// The file system git works through in a paper: Node's own, except that git can't make a symbolic link in a paper or write
// through one that is already there. isomorphic-git makes whatever link a co-author committed, and its checkout looks for
// links in the folders above a file but not at the file itself, so on a disk that ignores case a link "Foo" and a file
// "foo" would send the co-author's text wherever the link points (security audit #39). Making a link is a risk by itself
// on Windows, which looks its target up at once, on someone else's server if it names one (#42). So a link is checked out
// as a small text file holding its target, as git does with core.symlinks=false; git still sees the paper as unchanged.
import nodeFs from 'fs'

const writeFile = async (file: string, data: string | Uint8Array, options?: Parameters<typeof nodeFs.promises.writeFile>[2]): Promise<void> => {
  const st = await nodeFs.promises.lstat(file).catch(() => null)
  if (st?.isSymbolicLink()) await nodeFs.promises.rm(file, { force: true }) // the link, never its target
  await nodeFs.promises.writeFile(file, data, options)
}
const symlink = (target: string, file: string): Promise<void> => writeFile(file, target)

export const fs = { ...nodeFs, promises: { ...nodeFs.promises, writeFile, symlink } }
