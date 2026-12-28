// Auto-update from GitHub Releases (electron-updater). Packaged builds only: it checks once shortly after launch and
// then every few hours, tells the window when a newer version exists, and downloads only when the user agrees.
// The user can defer; an update that was downloaded is also installed when the app next quits.
// In the Microsoft Store version all of this is off: the Store updates it.
import { app, ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import { storeApp } from './userdata'

// The answer to a manual "Check for updates".
export type UpdateCheck =
  | { state: 'dev'; current: string }                       // a development run has no releases to compare with
  | { state: 'store'; current: string }                     // the Microsoft Store does it
  | { state: 'up-to-date'; current: string }
  | { state: 'available'; current: string; version: string }
  | { state: 'error'; current: string; message: string }

export type UpdateStatus =
  | { state: 'available'; version: string }
  | { state: 'downloading'; percent: number }
  | { state: 'ready'; version: string }
  | { state: 'error'; message: string }

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000

export function setupUpdater(win: BrowserWindow): void {
  const send = (s: UpdateStatus): void => { if (!win.isDestroyed()) win.webContents.send('update:status', s) }
  const check = (): void => { autoUpdater.checkForUpdates().catch(() => { /* offline or no release yet: stay quiet */ }) }

  for (const c of ['update:download', 'update:install', 'update:check', 'update:version', 'update:by-store']) ipcMain.removeHandler(c) // the window can be recreated
  ipcMain.handle('update:download', () => { autoUpdater.downloadUpdate().catch((e: Error) => send({ state: 'error', message: e.message })) })
  // silent: no installer wizard (this is an update, not a fresh install), and relaunch when it's done
  ipcMain.handle('update:install', () => autoUpdater.quitAndInstall(true, true))
  ipcMain.handle('update:version', () => app.getVersion())
  ipcMain.handle('update:by-store', () => storeApp)
  ipcMain.handle('update:check', async (): Promise<UpdateCheck> => {
    const current = app.getVersion()
    if (!app.isPackaged) return { state: 'dev', current }
    if (storeApp) return { state: 'store', current }
    try {
      const r = await autoUpdater.checkForUpdates()
      return r?.isUpdateAvailable ? { state: 'available', current, version: r.updateInfo.version } : { state: 'up-to-date', current }
    } catch (e) {
      return { state: 'error', current, message: (e as Error).message.split('\n')[0].slice(0, 160) }
    }
  })

  if (!app.isPackaged || storeApp) return // a dev run has no release to update from

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', (info) => send({ state: 'available', version: info.version }))
  autoUpdater.on('download-progress', (p) => send({ state: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => send({ state: 'ready', version: info.version }))
  autoUpdater.on('error', (e) => send({ state: 'error', message: e.message }))

  setTimeout(check, 8000)
  setInterval(check, CHECK_EVERY_MS)
}
