import './userdata' // first: keeps the data folder from before the rename
import { app, shell, screen, BrowserWindow } from 'electron'
import { join } from 'path'
import { isWebLink } from '../shared/paths'
import { readFileSync, writeFileSync } from 'fs'
import { is } from '@electron-toolkit/utils'
import { registerIpcHandlers } from './ipc'
import { setupUpdater } from './updater'
import { startLogging } from './diagnostics'
import { MIN_SIZE, usableState } from './windowstate'

// The window opens where it was left; the very first time (nothing saved), maximized.
const STATE_FILE = (): string => join(app.getPath('userData'), 'window-state.json')
function savedState(): ReturnType<typeof usableState> {
  try { return usableState(JSON.parse(readFileSync(STATE_FILE(), 'utf8')), screen.getAllDisplays().map((d) => d.workArea)) } catch { return null }
}

function createWindow(): void {
  const saved = savedState()
  const win = new BrowserWindow({
    width: saved?.width ?? 1280,
    height: saved?.height ?? 800,
    ...(saved ? { x: saved.x, y: saved.y } : {}),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true, // the preload only needs contextBridge and ipcRenderer (security audit #5)
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false // the app checks spelling itself (nspell)
    }
  })

  startLogging(win)
  registerIpcHandlers(win)
  setupUpdater(win)

  if (!saved || saved.maximized) win.maximize() // before it is shown, so there is no visible resize
  win.on('ready-to-show', () => win.show())

  // keep the size it has when not maximized, and whether it was maximized; written shortly after the last change
  let timer: NodeJS.Timeout | undefined
  const remember = (): void => {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return
    try { writeFileSync(STATE_FILE(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })) } catch { /* not remembered */ }
  }
  const later = (): void => { clearTimeout(timer); timer = setTimeout(remember, 400) }
  win.on('resize', later); win.on('move', later); win.on('maximize', later); win.on('unmaximize', later)
  win.on('close', remember)

  // Links open in the user's browser, and only web and mail links: never file:, a custom protocol or anything else a
  // paper's text could put in a link. The window itself never navigates away from the app (security audit #5).
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebLink(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => { if (url !== win.webContents.getURL()) e.preventDefault() })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Chromium asks Google for a spelling dictionary on some system languages, even with spellcheck off. Every session, because
// the updater makes one of its own (security audit #57, #66).
app.on('session-created', (s) => s.setSpellCheckerLanguages([]))

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
