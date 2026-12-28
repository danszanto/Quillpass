// A small log file (errors and warnings from both processes) and the "Copy diagnostic info" text built from it.
import { app } from 'electron'
import type { BrowserWindow } from 'electron'
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'fs'
import { homedir, release } from 'os'
import { join } from 'path'
import { texStatus } from './tex'
import { storeApp } from './userdata'

const MAX_BYTES = 512 * 1024 // ponytail: trimmed once at startup, so it can grow past this within one session
export const logPath = (): string => join(app.getPath('userData'), 'quillpass.log')

export function log(level: string, text: string): void {
  try { appendFileSync(logPath(), `${new Date().toISOString()} ${level} ${text}\n`) } catch { /* logging must never break the app */ }
}

export function startLogging(win: BrowserWindow): void {
  try {
    const f = logPath()
    if (existsSync(f) && statSync(f).size > MAX_BYTES) writeFileSync(f, readFileSync(f, 'utf8').slice(-MAX_BYTES / 2))
  } catch { /* ignore */ }
  log('info', `start ${app.getVersion()}`)
  for (const level of ['warn', 'error'] as const) {
    const orig = console[level].bind(console)
    console[level] = (...args: unknown[]) => { log(level, args.map((a) => (a instanceof Error ? a.stack ?? a.message : String(a))).join(' ')); orig(...args) }
  }
  process.on('uncaughtException', (e) => log('error', `uncaught ${e.stack ?? e.message}`))
  process.on('unhandledRejection', (e) => log('error', `unhandled ${e instanceof Error ? e.stack ?? e.message : String(e)}`))
  win.webContents.on('console-message', (e) => { if (e.level === 'warning' || e.level === 'error') log(`renderer-${e.level}`, `${e.message} (${e.sourceId}:${e.lineNumber})`) })
}

// Paths in the text show the user's folder name; swap it for ~ so the text is safe to paste into a bug report.
const scrub = (s: string): string => s.split(homedir()).join('~')

export function diagnosticInfo(managedTexDir: string, login: string | null): string {
  const tex = texStatus(managedTexDir)
  let tail = '(no log yet)'
  try { tail = readFileSync(logPath(), 'utf8').trim().split('\n').slice(-60).join('\n') || tail } catch { /* none yet */ }
  return scrub([
    `Quillpass ${app.getVersion()}${storeApp ? ' (Microsoft Store)' : app.isPackaged ? '' : ' (development run)'}`,
    `Electron ${process.versions.electron}, Chrome ${process.versions.chrome}, Node ${process.versions.node}`,
    `${process.platform} ${process.arch} ${release()}`,
    `Signed in: ${login ?? 'no'}`,
    `LaTeX: ${tex.found ? `${tex.source === 'managed' ? 'TinyTeX (Quillpass)' : tex.distro ?? 'found'} at ${tex.binDir}` : 'not found'}`,
    '', `Recent log (${logPath()}):`, tail
  ].join('\n'))
}
