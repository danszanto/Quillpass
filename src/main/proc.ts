import { spawn } from 'child_process'

// Pure Node helpers shared by compile.ts and packages.ts.

export function killTree(pid: number | undefined): void {
  if (!pid) return
  // MiKTeX's pdflatex.exe launches the real engine as a child, and tlmgr runs perl, so kill the whole tree.
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(pid), '/t', '/f'], { windowsHide: true })
  else try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
}

export interface Captured { code: number | null; timedOut: boolean; output: string }

// Runs a command with stdin closed, collecting stdout+stderr (and reporting each line as it arrives).
// Killed as a tree after timeoutMs, or as soon as its output matches stopOn. Rejects only if the program can't be started at all.
export function runCapture(
  cmd: string, args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs: number; onLine?: (line: string) => void; stopOn?: RegExp }
): Promise<Captured> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: opts.cwd, env: opts.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    let pending = ''
    let timedOut = false
    const take = (chunk: Buffer): void => {
      const text = chunk.toString()
      output += text
      if (opts.stopOn?.test(output)) killTree(p.pid)
      if (!opts.onLine) return
      pending += text
      const lines = pending.split(/\r?\n|\r/)
      pending = lines.pop() ?? ''
      lines.forEach((l) => l && opts.onLine?.(l))
    }
    p.stdout?.on('data', take)
    p.stderr?.on('data', take)
    const timer = setTimeout(() => { timedOut = true; killTree(p.pid) }, opts.timeoutMs)
    p.on('error', (e) => { clearTimeout(timer); reject(e) })
    p.on('close', (code) => { clearTimeout(timer); if (pending) opts.onLine?.(pending); resolve({ code, timedOut, output }) })
  })
}
