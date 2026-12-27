// Moves a paper's GitPaper-named app files to Quillpass's names in the working tree, just before Save & push stages
// it, so the commit records the move. Pure Node (no electron), so migrate.check.mjs can run it on a temp folder.
//
// - Every file under .gitpaper/ goes to the same place under .quillpass/. An event file already there is the same
//   event (ids are unique), so the old copy is simply dropped.
// - .gitpaper.json replaces .quillpass.json. Quillpass deletes the old status file whenever it writes the status
//   (github.ts), so an old file that is still, or again, there was written later, by a collaborator on GitPaper.
// A collaborator still on GitPaper can add old-named files again later; the next Save & push moves those too.
//
// Symbolic links (a co-author can commit them) are never followed: a link anywhere in the old or new names stops that
// part of the move, and links inside the old folder are dropped, not moved. Otherwise a link to ~/.ssh would have its
// files moved into the paper and pushed, and a link to a startup folder would have a file put there (security audit #1).
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync } from 'fs'
import { join } from 'path'
import { DATA_DIR, OLD_DATA_DIR, OLD_STATUS_FILE, STATUS_FILE } from '../shared/names.ts'
import { inPaper, isLink } from './inpaper.ts'

const safe = (dir: string, rel: string): boolean => { try { inPaper(dir, rel); return true } catch { return false } }

// Returns whether anything moved.
export function migrateNames(dir: string): boolean {
  let moved = false
  const move = (from: string, to: string): void => { // `from` and `to` relative to the paper
    for (const e of readdirSync(join(dir, from), { withFileTypes: true })) {
      const f = join(from, e.name), t = join(to, e.name)
      if (e.isSymbolicLink() || !safe(dir, t)) continue // a link, or a destination through one: left alone (and removed below)
      if (e.isDirectory()) move(f, t)
      else if (e.isFile() && !existsSync(join(dir, t))) { mkdirSync(join(dir, to), { recursive: true }); renameSync(join(dir, f), join(dir, t)) }
    }
  }
  if (lstatSync(join(dir, OLD_DATA_DIR), { throwIfNoEntry: false })?.isDirectory() && safe(dir, DATA_DIR)) {
    move(OLD_DATA_DIR, DATA_DIR)
    rmSync(join(dir, OLD_DATA_DIR), { recursive: true, force: true }) // rm removes links themselves, never their targets
    moved = true
  }
  const oldStatus = join(dir, OLD_STATUS_FILE)
  if (lstatSync(oldStatus, { throwIfNoEntry: false })?.isFile() && !isLink(join(dir, STATUS_FILE))) {
    rmSync(join(dir, STATUS_FILE), { force: true })
    renameSync(oldStatus, join(dir, STATUS_FILE))
    moved = true
  }
  return moved
}
