// Read-only views of a paper's git history for the History tab, the "changes since your last pull" diff, and the
// per-author gutter: the commit list, what changed between two commits, and who wrote each line.
import { fs } from './paperfs.ts'
import git from 'isomorphic-git'
import { blameLines, UNCOMMITTED } from './blame.ts'
import type { GraphCommit } from './blame.ts'
import { countChanges, toLines } from './linediff.ts'
import { pairRenames } from './renames.ts'
import type { FileRef } from './renames.ts'
import type { BlameResult, ChangedFile, CommitInfo } from '../shared/history.ts'
import { isAppData } from '../shared/names.ts'
import { inPaper } from './inpaper.ts'
export type { BlameResult, ChangedFile, CommitInfo }

// "123+octocat@users.noreply.github.com" or "octocat@users…" → octocat. Otherwise the author's name.
export function loginOf(name: string, email: string): string {
  const m = email.match(/^(?:\d+\+)?([^@+]+)@users\.noreply\.github\.com$/i)
  return m ? m[1] : name
}

const toInfo = (c: Awaited<ReturnType<typeof git.log>>[number]): CommitInfo => ({
  oid: c.oid,
  message: c.commit.message.split('\n')[0],
  login: loginOf(c.commit.author.name, c.commit.author.email),
  name: c.commit.author.name,
  date: new Date(c.commit.author.timestamp * 1000).toISOString(),
  parents: c.commit.parent
})

// git.log can return a commit more than once when two branches share it (after a merge), so each oid is kept once.
const uniqueLog = async (dir: string, ref: string, depth: number): Promise<Awaited<ReturnType<typeof git.log>>> => {
  const seen = new Set<string>()
  return (await git.log({ fs, dir, ref, depth })).filter((c) => !seen.has(c.oid) && !!seen.add(c.oid))
}

export async function listCommits(dir: string, limit = 500): Promise<CommitInfo[]> {
  return (await uniqueLog(dir, 'HEAD', limit)).map(toInfo)
}

// Commits that are in `to` but not in `from`, newest first (what a pull brought in).
export async function commitsBetween(dir: string, from: string, to: string): Promise<CommitInfo[]> {
  const seen = new Set(from ? (await uniqueLog(dir, from, 2000)).map((c) => c.oid) : []) // no `from`: everything up to `to`
  return (await uniqueLog(dir, to, 2000)).filter((c) => !seen.has(c.oid)).map(toInfo)
}

export const INTERNAL = { test: isAppData } // comment files and the status file (old and new names): not paper content

async function readText(dir: string, oid: string | null, filepath: string): Promise<string | null> {
  if (!oid) return null
  try {
    const { blob } = await git.readBlob({ fs, dir, oid, filepath })
    return Buffer.from(blob).toString('utf8')
  } catch { return null }
}
// the lines a person would count: no phantom empty line after the final newline, and an empty file has none
const countLines = (t: string | null): string[] => (!t ? [] : toLines(t.replace(/\n$/, '')))
const isBinary = (t: string): boolean => t.includes('\0')

// What changed from one commit to another (from = null: from nothing, i.e. a first commit).
export async function changedFiles(dir: string, from: string | null, to: string): Promise<ChangedFile[]> {
  const trees = from ? [git.TREE({ ref: from }), git.TREE({ ref: to })] : [git.TREE({ ref: to })]
  const paths: { path: string; a: string | null; b: string | null }[] = []
  await git.walk({
    fs, dir, trees,
    map: async (path, entries) => {
      if (path === '.') return undefined
      if (INTERNAL.test(path)) return null
      const [A, B] = from ? entries : [null, entries[0]]
      if ((A && (await A.type()) === 'tree') || (B && (await B.type()) === 'tree')) return undefined
      const a = A ? await A.oid() : null
      const b = B ? await B.oid() : null
      if (a !== b) paths.push({ path, a, b })
      return undefined
    }
  })
  // a file that vanished while another appeared with the same (or mostly the same) content was moved, not rewritten
  const asRef = async (p: { path: string; a: string | null; b: string | null }, ref: string): Promise<FileRef> => {
    const t = await readText(dir, ref, p.path)
    return { path: p.path, oid: (ref === from ? p.a : p.b) as string, text: t === null || isBinary(t) ? null : t }
  }
  const moved = from
    ? pairRenames(await Promise.all(paths.filter((p) => !p.b).map((p) => asRef(p, from))), await Promise.all(paths.filter((p) => !p.a).map((p) => asRef(p, to))))
    : new Map<string, string>()
  const gone = new Set(moved.values())
  const out: ChangedFile[] = []
  for (const p of paths.sort((x, y) => x.path.localeCompare(y.path))) {
    if (gone.has(p.path)) continue
    const src = moved.get(p.path)
    const before = src ? await readText(dir, from, src) : p.a ? await readText(dir, from, p.path) : null
    const after = p.b ? await readText(dir, to, p.path) : null
    const binary = (before !== null && isBinary(before)) || (after !== null && isBinary(after))
    const counts = binary ? { add: 0, del: 0 } : countChanges(countLines(before), countLines(after))
    out.push({ path: p.path, status: src ? 'renamed' : !p.a ? 'added' : !p.b ? 'deleted' : 'modified', ...(src ? { from: src } : {}), binary, ...counts })
  }
  return out
}

// fromPath: where the file was before, when it was renamed in this change
// What the working folder has that the last save doesn't (the "unsaved changes"), as the same file list changedFiles gives:
// edits, new files, deleted files, and a deleted + new pair that is really a move. Comments and the status file are left out.
// `from`: measure from that older commit instead of the last save (the folder against any point in the history).
export async function workingFiles(dir: string, from?: string | null): Promise<ChangedFile[]> {
  const head = await git.resolveRef({ fs, dir, ref: 'HEAD' }).catch(() => null)
  const base = from && from !== head ? from : head
  const matrix = (await git.statusMatrix({ fs, dir })).filter(([p]) => !INTERNAL.test(p))
  // against the last save, git's own status says which files differ; against an older commit every file in either place is looked at
  const rows: [string, number, number][] = base === head ? matrix.filter(([, h, w, s]) => !(h === 1 && w === 1 && s === 1)).map(([p, h, w]) => [p, h, w] as [string, number, number]) : [...new Set([...matrix.map(([p]) => p), ...(await treeFiles(dir, base as string)).keys()])].map((p) => [p, 0, matrix.find(([q]) => q === p)?.[2] ?? 0] as [string, number, number])
  const onDisk = (p: string): string | null => { try { return fs.readFileSync(inPaper(dir, p), 'utf8') } catch { return null } } // a symbolic link reads as nothing
  const info = await Promise.all(rows.map(async ([path, h, w]) => {
    const before = base === head ? (h && head ? await readText(dir, head, path) : null) : await readText(dir, base, path)
    const after = w ? onDisk(path) : null
    const oid = async (t: string | null): Promise<string> => (t === null ? '' : (await git.hashBlob({ object: Buffer.from(t) })).oid)
    return { path, before, after, beforeOid: await oid(before), afterOid: await oid(after) }
  }))
  const ref = (path: string, oid: string, t: string | null): FileRef => ({ path, oid, text: t === null || isBinary(t) ? null : t })
  const moved = pairRenames(
    info.filter((i) => i.before !== null && i.after === null).map((i) => ref(i.path, i.beforeOid, i.before)),
    info.filter((i) => i.before === null && i.after !== null).map((i) => ref(i.path, i.afterOid, i.after))
  )
  const gone = new Set(moved.values())
  const out: ChangedFile[] = []
  for (const i of info.sort((a, b) => a.path.localeCompare(b.path))) {
    if (gone.has(i.path)) continue
    const src = moved.get(i.path)
    const before = src ? info.find((x) => x.path === src)!.before : i.before
    const binary = (before !== null && isBinary(before)) || (i.after !== null && isBinary(i.after))
    const counts = binary ? { add: 0, del: 0 } : countChanges(countLines(before), countLines(i.after))
    out.push({ path: i.path, status: src ? 'renamed' : i.before === null ? 'added' : i.after === null ? 'deleted' : 'modified', ...(src ? { from: src } : {}), binary, ...counts })
  }
  return out.filter((f) => base === head || f.status !== 'modified' || f.add + f.del > 0 || f.binary) // ponytail: a binary file that differs only in bytes git sees but utf8 does not is missed against an older point
}

// One file of that: the older point's text (the last save's unless `from` is given; from fromPath when it was moved) against what is on disk now.
export async function workingVersions(dir: string, path: string, fromPath?: string, from?: string | null): Promise<{ original: string; modified: string; binary: boolean }> {
  const head = await git.resolveRef({ fs, dir, ref: 'HEAD' }).catch(() => null)
  const base = from || head
  const original = (base ? await readText(dir, base, fromPath ?? path) : null) ?? ''
  let modified = ''
  try { modified = fs.readFileSync(inPaper(dir, path), 'utf8') } catch { /* deleted, or a symbolic link */ }
  const binary = isBinary(original) || isBinary(modified)
  return binary ? { original: '', modified: '', binary } : { original, modified, binary }
}

export async function fileVersions(dir: string, from: string | null, to: string, path: string, fromPath?: string): Promise<{ original: string; modified: string; binary: boolean }> {
  const original = (await readText(dir, from, fromPath ?? path)) ?? ''
  const modified = (await readText(dir, to, path)) ?? ''
  const binary = isBinary(original) || isBinary(modified)
  return binary ? { original: '', modified: '', binary } : { original, modified, binary }
}

// Every file in a commit (path → blob id), without Quillpass's own.
export async function treeFiles(dir: string, ref: string): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  await git.walk({
    fs, dir, trees: [git.TREE({ ref })],
    map: async (path, [e]) => {
      if (path === '.') return undefined
      if (INTERNAL.test(path)) return null
      if (e && (await e.type()) === 'tree') return undefined
      if (e) out.set(path, await e.oid())
      return undefined
    }
  })
  return out
}

const MAX_CANDIDATES = 50 // ponytail: only this many vanished files (same extension first) are compared for a rename

async function candidateRefs(dir: string, ref: string, paths: Map<string, string>, near: string): Promise<FileRef[]> {
  const ext = near.match(/\.[^./]+$/)?.[0] ?? ''
  const ordered = [...paths].sort(([a], [b]) => Number(b.endsWith(ext)) - Number(a.endsWith(ext))).slice(0, MAX_CANDIDATES)
  return Promise.all(ordered.map(async ([path, oid]) => { const t = await readText(dir, ref, path); return { path, oid, text: t === null || isBinary(t) ? null : t } }))
}

// Where the file was in a parent commit, when the parent doesn't have it at its path in the child: a file the child no
// longer has, with the same or mostly the same content. null = it was created in the child.
// ponytail: pairs just this one file, so two lookalikes renamed in the same commit could swap; the History view pairs all.
async function renameSource(dir: string, parent: string, child: string, childPath: string, childText: string): Promise<string | null> {
  const [before, after] = await Promise.all([treeFiles(dir, parent), treeFiles(dir, child)])
  const vanished = new Map([...before].filter(([p]) => !after.has(p)))
  if (!vanished.size) return null
  const target: FileRef = { path: childPath, oid: after.get(childPath) ?? '', text: isBinary(childText) ? null : childText }
  return pairRenames(await candidateRefs(dir, parent, vanished, childPath), [target]).get(childPath) ?? null
}

// The file was renamed in the working folder but not committed yet: its old path is one that HEAD has and the folder no longer does.
async function uncommittedSource(dir: string, head: string, working: string): Promise<string | null> {
  const vanished = new Map<string, string>()
  for (const [path, h, w] of await git.statusMatrix({ fs, dir })) if (h === 1 && w === 0 && !INTERNAL.test(path)) vanished.set(path, '')
  if (!vanished.size) return null
  const target: FileRef = { path: '<working>', oid: '', text: working }
  return pairRenames(await candidateRefs(dir, head, vanished, ''), [target]).get('<working>') ?? null
}

// Who wrote each line of `path` as of `ref` (a commit; default HEAD). `working` is the text on screen (it may have
// edits that aren't committed yet) — only meaningful with HEAD. A file that was renamed or moved is followed back
// through its old names, so its lines keep their original authors.
export async function blameFile(dir: string, path: string, working: string | null, ref = 'HEAD'): Promise<BlameResult> {
  const log = await uniqueLog(dir, ref, 1500)
  if (!log.length) return { lines: [], commits: {} }
  const infos = new Map(log.map((c) => [c.oid, toInfo(c)]))
  const graph: GraphCommit[] = log.map((c) => ({ oid: c.oid, parents: c.commit.parent }))
  const byOid = new Map(log.map((c) => [c.oid, c]))
  const head = log[0].oid
  let headPath = path
  if (ref === 'HEAD' && working !== null && (await readText(dir, head, path)) === null) headPath = (await uncommittedSource(dir, head, working)) ?? path
  const pathOf = new Map<string, string>([[head, headPath]])
  const texts = new Map<string, string | null>()
  const queue = [head]
  while (queue.length) {
    const oid = queue.shift() as string
    const p = pathOf.get(oid) as string
    const text = await readText(dir, oid, p)
    texts.set(oid, text)
    for (const parent of byOid.get(oid)?.commit.parent ?? []) {
      if (!byOid.has(parent) || pathOf.has(parent)) continue
      const there = text !== null && (await readText(dir, parent, p)) === null ? await renameSource(dir, parent, oid, p, text) : null
      pathOf.set(parent, there ?? p)
      queue.push(parent)
    }
  }
  const lines = blameLines((oid) => texts.get(oid) ?? null, graph, head, working)
  const commits: Record<string, CommitInfo> = {}
  for (const id of new Set(lines)) { const info = infos.get(id); if (info && id !== UNCOMMITTED) commits[id] = info }
  return { lines, commits }
}
