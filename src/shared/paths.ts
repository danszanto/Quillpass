import { isReservedDir } from './names.ts'

// A name part as Windows reads it: case ignored, trailing dots and spaces dropped, a stream suffix (":…") ignored.
const plainName = (part: string): string => part.split(':')[0].toLowerCase().replace(/[. ]+$/, '')
// Is this part git's own folder, under any name a disk may accept for it: .GIT, git~1 (Windows' short name),
// .git::$INDEX_ALLOCATION, or .git with invisible characters (macOS)? The same rule as git's own (security audit #28).
export const isGitName = (part: string): boolean => /^(\.git|\.?git~\d+)$/.test(plainName(part.replace(/[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g, '')))

// Validates a path typed for a new file inside a paper. Returns the cleaned repo-relative path
// (forward slashes, ".tex" added when there's no extension) or throws a short, user-readable reason.
export function cleanNewPath(input: string): string {
  const p = input.trim().replace(/\\/g, '/').replace(/^\.\//, '')
  if (!p) throw new Error('Type a file name')
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) throw new Error('Use a path inside the paper, like sections/intro.tex')
  if (p.endsWith('/')) throw new Error('That is a folder — add a file name after it')
  const parts = p.split('/')
  for (const part of parts) {
    if (!part || part === '.' || part === '..') throw new Error("A path can't have empty parts, '.' or '..'")
    if (isGitName(part)) throw new Error("'.git' is reserved")
    if (/[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part)) throw new Error("That name has characters that aren't allowed")
  }
  const last = parts[parts.length - 1]
  if (!/\.[A-Za-z0-9]+$/.test(last)) parts[parts.length - 1] = `${last}.tex`
  const out = parts.join('/')
  if (out.length > 200) throw new Error('That path is too long')
  return out
}

// The name typed for a pasted image: the new-file rules, saved as PNG (that is what the clipboard gives), so ".png" is
// added when there is no extension and any other extension is refused.
export function cleanImagePath(input: string): string {
  const p = input.trim()
  const last = p.slice(p.replace(/\\/g, '/').lastIndexOf('/') + 1)
  const named = !last || /\.[A-Za-z0-9]+$/.test(last) ? p : `${p}.png` // nothing typed, or a folder: cleanNewPath says so
  const out = cleanNewPath(named)
  if (!/\.png$/i.test(out)) throw new Error('A pasted image is saved as PNG: end the name with .png')
  return out
}

// The same checks for a new folder: no extension is added, a trailing slash is fine.
export function cleanNewFolder(input: string): string {
  const p = input.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (!p) throw new Error('Type a folder name')
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) throw new Error('Use a path inside the paper, like figures/plots')
  for (const part of p.split('/')) {
    if (!part || part === '.' || part === '..') throw new Error("A path can't have empty parts, '.' or '..'")
    if (isGitName(part)) throw new Error("'.git' is reserved")
    if (/[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part)) throw new Error("That name has characters that aren't allowed")
  }
  if (p.length > 200) throw new Error('That path is too long')
  return p
}

// May this link be handed to the operating system to open? Only web and mail links: not file:, javascript:, or a
// custom protocol that starts some other program (security audit #5).
export function isWebLink(url: unknown): boolean {
  try { return ['https:', 'http:', 'mailto:'].includes(new URL(String(url)).protocol) } catch { return false }
}

// A paper's GitHub name, "owner/repo", as GitHub allows it: an owner of letters, digits and hyphens (and
// the underscore of a company-managed account, "name_company"), a repo of
// letters, digits, '.', '-', '_' (not '.' or '..'). It becomes a folder name, so nothing else may get through.
export function isFullName(fullName: unknown): fullName is string {
  if (typeof fullName !== 'string') return false
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9_-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/.exec(fullName)
  return !!m && m[2] !== '.' && m[2] !== '..'
}

// A GitHub username, as in a repo's owner above.
export const isUserName = (name: unknown): name is string => typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,38}$/.test(name)

// A path that already exists inside the paper (to delete, or to add files into): relative, forward slashes, nothing
// that leaves the paper or touches git's or Quillpass's own folders. Returns '' for the paper's root.
export function cleanExistingPath(input: string): string {
  const p = input.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (!p) return ''
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) throw new Error('That path is not inside the paper')
  for (const part of p.split('/')) {
    if (!part || part === '.' || part === '..') throw new Error("A path can't have empty parts, '.' or '..'")
    if (!plainName(part)) throw new Error("A path can't have empty parts, '.' or '..'") // ".. ", "..:x"
    if (isGitName(part) || isReservedDir(plainName(part))) throw new Error('That folder is reserved')
  }
  return p
}

// Renaming or moving `from` (a file or folder) to what the user typed. Same name rules as a new folder (no extension is
// added), plus: not onto itself, not into itself, not into Quillpass's own folder.
export function cleanRename(from: string, input: string): string {
  const to = cleanNewFolder(input)
  if (to === from) throw new Error('That is already its name')
  if (to.startsWith(`${from}/`)) throw new Error("A folder can't be moved into itself")
  if (isReservedDir(to.split('/')[0])) throw new Error('That folder is reserved')
  return to
}

// The name for a copy of `path`: "_copy" before the extension, then "_copy2", "_copy3" … until `taken` says no.
// "sections/intro.tex" → "sections/intro_copy.tex"; a name without an extension just gets the suffix.
export function copyName(path: string, taken: (p: string) => boolean): string {
  const slash = path.lastIndexOf('/') + 1
  const dot = path.lastIndexOf('.')
  const cut = dot > slash ? dot : path.length // a leading dot (".latexmkrc") is not an extension
  for (let n = 1; ; n++) {
    const p = `${path.slice(0, cut)}_copy${n === 1 ? '' : n}${path.slice(cut)}`
    if (!taken(p)) return p
  }
}

// Where `path` ends up when `from` is renamed to `to`: the same path (file) or a path inside it (folder); null when unaffected.
export function movedPath(path: string, from: string, to: string): string | null {
  if (path === from) return to
  return path.startsWith(`${from}/`) ? to + path.slice(from.length) : null
}

// Where a file or folder ends up when dragged onto `folder` ('' = the top level), or null when that does nothing
// (it is already there) or makes no sense (a folder onto itself or into its own subfolder).
export function moveTarget(path: string, folder: string): string | null {
  const base = path.slice(path.lastIndexOf('/') + 1)
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  if (folder === parent || folder === path || folder.startsWith(`${path}/`)) return null
  return folder ? `${folder}/${base}` : base
}
