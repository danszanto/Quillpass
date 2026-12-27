// A shared paper's tree can hold symbolic links: git checks them out as real links on macOS and Linux (and on Windows
// with Developer Mode), and a co-author decides where they point. If the app followed one, a link to ~/.ssh could be
// read into the editor or pushed to GitHub, and a link to a startup folder could have a file written into it. So the
// app treats a link in a paper as something it never follows: folder walks skip links, and every path it reads,
// writes, copies, moves or deletes inside a paper goes through `inPaper`, which refuses a path that leaves the paper,
// is a link, or passes through one. Pure Node, so inpaper.check.mjs can run it.
import { lstatSync, rmSync } from 'fs'
import { isAbsolute, join, relative, resolve, sep } from 'path'

// The absolute path of `rel` inside the paper at `root`, if it is safe to use; throws OUTSIDE_PAPER, SYMLINK or GIT_DIR if
// not. Git's own folder is recognised by what it is on disk, not by its name, which Windows also accepts in other forms
// (security audit #28).
// Parts that don't exist yet (a new file or folder) are fine: nothing can be a link there.
export function inPaper(root: string, rel: string): string {
  const base = resolve(root)
  const abs = inPaperOrLink(base, rel)
  const inside = relative(base, abs)
  const git = lstatSync(join(base, '.git'), { throwIfNoEntry: false, bigint: true })
  let p = base
  for (const part of inside.split(sep).filter(Boolean)) {
    p = join(p, part)
    const st = lstatSync(p, { throwIfNoEntry: false, bigint: true })
    if (!st) break
    if (st.isSymbolicLink()) throw new Error('SYMLINK')
    if (git && st.ino === git.ino && st.dev === git.dev) throw new Error('GIT_DIR')
  }
  return abs
}

// For writing a file that replaces whatever is at `rel` (Restore): any link on the way, the path itself or a folder
// above it, is removed first (the link, never its target), so the write lands in the paper. Returns the safe path.
export function clearLinks(root: string, rel: string): string {
  const base = resolve(root)
  let p = base
  for (const part of relative(base, inPaperOrLink(base, rel)).split(sep).filter(Boolean)) {
    p = join(p, part)
    const st = lstatSync(p, { throwIfNoEntry: false })
    if (!st) break
    if (st.isSymbolicLink()) { rmSync(p, { force: true }); break }
  }
  return inPaper(base, rel)
}
// inPaper's "doesn't leave the paper" half alone. On Windows `relative` gives an absolute path for another drive or a
// network share ("D:/x", "//server/x"), which is outside too (security audit #44).
function inPaperOrLink(base: string, rel: string): string {
  const abs = resolve(base, rel)
  const inside = relative(base, abs)
  if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside) || resolve(base, inside) !== abs) throw new Error('OUTSIDE_PAPER')
  return abs
}

// Is there anything at this (absolute) path, a link to nowhere included? (existsSync follows the link and says no, and a
// new file written there would be made wherever the link points.)
export const isTaken = (abs: string): boolean => !!lstatSync(abs, { throwIfNoEntry: false })

// Is this (absolute) path a symbolic link? (For folder walks: a Dirent's isSymbolicLink() does the same.)
export const isLink = (abs: string): boolean => lstatSync(abs, { throwIfNoEntry: false })?.isSymbolicLink() ?? false
