// The LaTeX packages Quillpass's own templates need, installed up front (right after TinyTeX is set up, or on
// request from Settings) so the first compile of a new paper doesn't wait on package downloads.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { ensureFiles, scanPackages } from './packages.ts'
import type { EnsureResult } from './packages.ts'
import { templateFiles } from './templates.ts'

export const TEMPLATE_KEYS = ['blank', 'article', 'ieee', 'ieee-journal', 'thesis']
// Not named in any \usepackage but needed at run time: IEEEtran's typewriter font (Courier) metrics.
const EXTRA_FILES = ['pcrr7t.tfm']

// File names every template asks for (IEEEtran.cls, cite.sty, natbib.sty, ...).
export function templateFilesNeeded(): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'gp-tplscan-'))
  try {
    for (const key of TEMPLATE_KEYS) {
      for (const [path, text] of Object.entries(templateFiles(key, 'Title') ?? {})) {
        const abs = join(dir, key, path)
        mkdirSync(dirname(abs), { recursive: true })
        writeFileSync(abs, text, 'utf8')
      }
    }
    return [...new Set([...scanPackages(dir), ...EXTRA_FILES])]
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export async function installTemplatePackages(binDir: string, onStatus?: (s: string) => void, dryRun = false): Promise<EnsureResult> {
  const cwd = mkdtempSync(join(tmpdir(), 'gp-tplinst-'))
  try {
    return await ensureFiles(binDir, templateFilesNeeded(), cwd, onStatus, dryRun)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
