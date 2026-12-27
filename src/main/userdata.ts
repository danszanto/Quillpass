// The app was called GitPaper before Quillpass. Electron names its data folder (settings, the sign-in, papers, local
// drafts, the editor's saved layout) after the app, so a renamed build would start empty: keep the old folder.
// Imported first in index.ts, before any module reads the path.
import { app } from 'electron'
import { join } from 'path'

app.setPath('userData', join(app.getPath('appData'), 'GitPaper'))
