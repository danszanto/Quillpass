// Where Quillpass keeps things. Imported first in index.ts, before any module reads the path.
// - userData: settings, the sign-in, build files, the log. The app was called GitPaper before Quillpass, and Electron
//   names this folder after the app, so a renamed build would start empty: it keeps the old name.
// - papersDir: papers, local drafts and store.json, which lists them. The same folder, except in the Microsoft Store
//   version: Windows deletes a Store app's AppData when it is uninstalled, drafts that were never pushed included. So
//   there they are in the user's own folder.
// The two versions share nothing but a TinyTeX in C:\ProgramData (see tex.ts): Windows lets a Store app read and change
// the other one's existing files, but keeps the new ones it makes apart, which would mix the two up.
import { app } from 'electron'
import { mkdirSync, readFileSync, realpathSync } from 'fs'
import { join } from 'path'

// scripts/build-store.mjs puts this in the packaged package.json
export const storeApp = app.isPackaged && JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')).microsoftStore === true

let dir = join(app.getPath('appData'), storeApp ? 'Quillpass' : 'GitPaper')
export const texHome = dir // for TinyTeX: its long paths plus the real name below could pass Windows' limit of 260 characters
if (storeApp) {
  // Windows redirects this folder to one inside the package's own. Other programs (a PDF viewer) don't see it under
  // the redirected name, so use the real one.
  mkdirSync(dir, { recursive: true })
  dir = realpathSync.native(dir)
}
app.setPath('userData', dir)

export const papersDir = storeApp ? join(app.getPath('home'), 'Quillpass') : dir
if (storeApp) mkdirSync(papersDir, { recursive: true })
