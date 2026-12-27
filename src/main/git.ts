import { mergeText } from './textmerge'
import { remote } from './gitauth'
import { branchOf, checkoutPaper, clonePaper, fetchPaper, localRef, pushPaper, trackingRef } from './branch'
import { fs } from './paperfs'
import { mergeWithMarkers } from './mergemarkers'
import { stageAll } from './stage'
import { FIGURE_DIR, IMAGE_EXT, figureName } from '../shared/figures'
import { copyName, isFullName, isGitName } from '../shared/paths'
import type { TemplateFiles } from './templates'
import { app } from 'electron'
import { join, dirname, relative, basename } from 'path'
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync, renameSync, copyFileSync } from 'fs'
import git from 'isomorphic-git'
import http from 'isomorphic-git/http/node' // only for a custom template, which is cloned without the sign-in
import { createEmptyRepo, inviteCollaborator, repoExists, tagAsQuillpass, WORKFLOW_FILE, workflowFileText } from './github'
import { isAppData } from '../shared/names'
import { migrateNames } from './migrate'
import { clearLinks, inPaper, isTaken } from './inpaper'
import { addDraft, updateDraft, removeDraft, getDraft, getPaperMeta, othersChanged } from './store'
import { hasConflicts } from '../shared/conflicts'
import type { DraftMeta, FileTreeNode, PullResult, RemoteChange, SaveResult, SyncCheck } from '../shared/types'

const REPOS_DIR = join(app.getPath('userData'), 'repos')
const DRAFTS_DIR = join(app.getPath('userData'), 'drafts')

// fullName comes from the window, so it is checked before it becomes a folder name (security audit #6)
const folderName = (fullName: string): string => { if (!isFullName(fullName)) throw new Error('BAD_PAPER_NAME'); return fullName.replace('/', '__') }
const cloneDir = (fullName: string): string => join(REPOS_DIR, folderName(fullName))
const draftDir = (fullName: string): string => join(DRAFTS_DIR, folderName(fullName))

// A paper's working tree: its draft dir while unpublished, the standard clone otherwise.
export function repoDir(fullName: string): string {
  return existsSync(draftDir(fullName)) ? draftDir(fullName) : cloneDir(fullName)
}

// Is the paper on this computer? (a published paper's clone, or a local draft)
export function isLocal(fullName: string): boolean {
  return existsSync(join(repoDir(fullName), '.git'))
}

// Clones a repo into userData/repos/ the first time it's opened. No-op if already cloned.
export async function ensureCloned(fullName: string, token: string): Promise<void> {
  const dir = repoDir(fullName)
  if (existsSync(join(dir, '.git'))) return

  mkdirSync(dir, { recursive: true })
  othersChanged(fullName)
  await clonePaper(dir, remote(token, fullName))
}

// Recursively lists the real working tree (excluding .git) for the file-tree UI.
export function listWorkingTree(fullName: string): FileTreeNode[] {
  const dir = repoDir(fullName)

  function walk(abs: string): FileTreeNode[] {
    // the comments folder and the status file (old and new names): app data, not paper files
    // symbolic links aren't shown, so they can't be opened or followed (see inpaper.ts)
    const entries = readdirSync(abs, { withFileTypes: true }).filter((e) => e.name !== '.git' && !e.isSymbolicLink() && !(abs === dir && isAppData(e.name))).map((e) => e.name)
    const nodes = entries.map((name): FileTreeNode => {
      const entryAbs = join(abs, name)
      const path = relative(dir, entryAbs).replace(/\\/g, '/')
      if (statSync(entryAbs).isDirectory()) {
        return { name, path, type: 'dir', children: walk(entryAbs) }
      }
      return { name, path, type: 'file' }
    })
    return nodes.sort((a, b) =>
      a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1
    )
  }

  return walk(dir)
}

export function readWorkingFile(fullName: string, relPath: string): string {
  return readFileSync(inPaper(repoDir(fullName), relPath), 'utf8')
}

export function writeWorkingFile(fullName: string, relPath: string, content: string): void {
  const abs = inPaper(repoDir(fullName), relPath)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content, 'utf8')
}

// Creates an empty file (and any folders on its path). relPath must already be validated (cleanNewPath).
export function createWorkingFile(fullName: string, relPath: string): void {
  const abs = inPaper(repoDir(fullName), relPath)
  if (existsSync(abs)) throw new Error('EXISTS')
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, '', { flag: 'wx' }) // wx: never overwrite, even if one appeared meanwhile
}

// Saves image bytes (a pasted image) as a new file, folders on its path too; never overwrites. relPath already validated.
export function writeNewBinaryFile(fullName: string, relPath: string, data: Uint8Array): void {
  const abs = inPaper(repoDir(fullName), relPath)
  if (existsSync(abs)) throw new Error('EXISTS')
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, data, { flag: 'wx' })
}

// Creates a folder (and any parents). Git doesn't track empty folders, so it only reaches GitHub once it holds a file.
export function createWorkingFolder(fullName: string, relPath: string): void {
  const abs = inPaper(repoDir(fullName), relPath)
  if (existsSync(abs)) throw new Error('EXISTS')
  mkdirSync(abs, { recursive: true })
}

// Deletes a file or a whole folder inside the paper. relPath must already be validated (cleanExistingPath) and not the root.
export function deleteWorkingPath(fullName: string, relPath: string): void {
  if (!relPath) throw new Error('Nothing to delete')
  rmSync(inPaper(repoDir(fullName), relPath), { recursive: true, force: true })
}

// Renames or moves a file or folder inside the paper (paths already validated). Never replaces something that exists;
// a change of letter case alone (a.tex → A.tex) is allowed even on a case-insensitive disk.
export function renameWorkingPath(fullName: string, from: string, to: string): void {
  const root = repoDir(fullName)
  const src = inPaper(root, from)
  const dest = inPaper(root, to)
  if (!existsSync(src)) throw new Error('NOT_FOUND')
  if (existsSync(dest) && from.toLowerCase() !== to.toLowerCase()) throw new Error('EXISTS')
  mkdirSync(dirname(dest), { recursive: true })
  if (from.toLowerCase() === to.toLowerCase()) { const tmp = `${src}.gp-rename`; renameSync(src, tmp); renameSync(tmp, dest) }
  else renameSync(src, dest)
}

// Copies a file inside the paper to an unused "_copy" name next to it (path already validated); returns the new path.
export function duplicateWorkingFile(fullName: string, relPath: string): string {
  const root = repoDir(fullName)
  if (!statSync(inPaper(root, relPath), { throwIfNoEntry: false })?.isFile()) throw new Error('NOT_FOUND')
  const to = copyName(relPath, (p) => existsSync(join(root, p)))
  copyFileSync(inPaper(root, relPath), inPaper(root, to), fs.constants.COPYFILE_EXCL)
  return to
}

// Copies files picked from elsewhere on disk into the paper's root folder. Never overwrites: a file whose
// name is already taken is skipped and reported.
export function importFiles(fullName: string, sources: string[], subdir = ''): { added: string[]; skipped: string[] } {
  const dir = inPaper(repoDir(fullName), subdir)
  mkdirSync(dir, { recursive: true })
  const added: string[] = []
  const skipped: string[] = []
  for (const src of sources) {
    const name = basename(src)
    const dest = join(dir, name)
    if (isGitName(name) || isTaken(dest)) { skipped.push(name); continue }
    copyFileSync(src, dest)
    added.push(name)
  }
  return { added, skipped }
}

// Saves a dropped/pasted image into the paper's figures folder under a LaTeX-safe, unused name; returns that name.
export function addFigure(fullName: string, original: string, data: Uint8Array): string {
  if (!IMAGE_EXT.test(original)) throw new Error('Only PNG, JPEG and PDF images can be included')
  if (data.byteLength > 50 * 1024 * 1024) throw new Error('That image is over 50 MB')
  const dir = inPaper(repoDir(fullName), FIGURE_DIR)
  mkdirSync(dir, { recursive: true })
  const name = figureName(original, (n) => isTaken(join(dir, n)))
  writeFileSync(join(dir, name), data)
  return name
}


// Throws AUTH_EXPIRED (401) or PUSH_REJECTED (non-fast-forward) — recovery flows are separate Phase 3 tasks.
async function push(dir: string, fullName: string, token: string): Promise<void> {
  try {
    await pushPaper(dir, remote(token, fullName))
  } catch (e: unknown) {
    const err = e as { code?: string; data?: { statusCode?: number } }
    if (err.data?.statusCode === 401) throw new Error('AUTH_EXPIRED')
    if (err.code === 'PushRejectedError') throw new Error('PUSH_REJECTED')
    throw e
  }
}

type Author = { name: string; email: string }

// True if HEAD has commits the remote-tracking branch lacks — e.g. an earlier push failed
// (expired token, rejection, offline) after the commit was already made locally.
async function hasUnpushedCommits(dir: string): Promise<boolean> {
  try {
    const head = await git.resolveRef({ fs, dir, ref: 'HEAD' })
    const theirs = await git.resolveRef({ fs, dir, ref: trackingRef(await branchOf(dir)) })
    return head !== theirs && !(await git.isDescendent({ fs, dir, oid: theirs, ancestor: head }))
  } catch {
    return true // no tracking ref yet — never pushed
  }
}

// After a rejected push: fetch, then report the newest remote commit we don't have.
async function describeRemoteChange(fullName: string, token: string): Promise<RemoteChange> {
  const unknown: RemoteChange = { author: 'Someone', message: '', at: new Date().toISOString() }
  try {
    const { theirs, behind } = await fetchRemote(fullName, token)
    if (!behind) return unknown
    const [latest] = await git.log({ fs, dir: repoDir(fullName), ref: theirs, depth: 1 })
    const { name, email, timestamp } = latest.commit.author
    // noreply emails are `login@…` or `id+login@…` — prefer the login over the display name
    const login = email.match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/)?.[1]
    const firstLine = latest.commit.message.trim().split(/\r?\n/)[0]
    return { author: login ?? name, message: firstLine, at: new Date(timestamp * 1000).toISOString() }
  } catch {
    return unknown
  }
}

// Commits any pending changes and pushes (also pushes earlier unpushed commits).
// pushed=false with no `rejected` means there was nothing to commit or push.
export async function commitAndPush(
  fullName: string, token: string, message: string, author: Author
): Promise<SaveResult> {
  const dir = repoDir(fullName)
  if (readMergeState(fullName)) throw new Error('MERGE_IN_PROGRESS')
  migrateNames(dir) // a paper still using GitPaper's names moves to Quillpass's in this commit
  const committed = await stageAll(dir)
  if (committed) await git.commit({ fs, dir, message, author })
  else if (!(await hasUnpushedCommits(dir))) return { pushed: false, published: false, failedInvites: [] }
  try {
    await push(dir, fullName, token)
  } catch (e) {
    if ((e as Error).message !== 'PUSH_REJECTED') throw e
    return { pushed: false, published: false, failedInvites: [], rejected: await describeRemoteChange(fullName, token) }
  }
  return { pushed: true, published: false, failedInvites: [] }
}

// A conflicted merge stays "in progress" until finishMerge/abortMerge. isomorphic-git doesn't
// track that itself, so record the remote commit being merged and the files still to resolve.
interface MergeState { theirs: string; files: string[] }
const mergeStatePath = (dir: string): string => join(dir, '.git', 'quillpass-merge.json')
// ponytail: a merge left unfinished by GitPaper (≤ 0.17) is still picked up; drop once nobody updates from 0.17
const OLD_MERGE_STATE = 'gitpaper-merge.json'
const clearMergeState = (dir: string): void => { rmSync(mergeStatePath(dir), { force: true }); rmSync(join(dir, '.git', OLD_MERGE_STATE), { force: true }) }

export function readMergeState(fullName: string): MergeState | null {
  for (const p of [mergeStatePath(repoDir(fullName)), join(repoDir(fullName), '.git', OLD_MERGE_STATE)]) {
    try { return JSON.parse(readFileSync(p, 'utf8')) as MergeState } catch { /* next */ }
  }
  return null
}

// Fetches origin's current branch (never touches the working tree) and reports whether the
// remote has commits HEAD lacks. Shared by pull, the background check and a rejected push. Such commits may be anyone's, so
// from then on the paper isn't compiled unasked any more (security audit #53).
async function fetchRemote(fullName: string, token: string): Promise<{ branch: string; theirs: string; behind: boolean }> {
  const dir = repoDir(fullName)
  const branch = await fetchPaper(dir, remote(token, fullName))
  const head = await git.resolveRef({ fs, dir, ref: 'HEAD' })
  const theirs = await git.resolveRef({ fs, dir, ref: trackingRef(branch) })
  const behind = !(head === theirs || (await git.isDescendent({ fs, dir, oid: head, ancestor: theirs })))
  if (behind) othersChanged(fullName)
  return { branch, theirs, behind }
}

// Background "is GitHub ahead of me?" check. Cheap and read-only; a merge in progress is
// reported as not behind because the resolver is already asking for attention.
export async function checkRemote(fullName: string, token: string): Promise<SyncCheck> {
  const dir = repoDir(fullName)
  if (!existsSync(join(dir, '.git'))) return { status: 'not-cloned' }
  const behind = readMergeState(fullName) ? false : (await fetchRemote(fullName, token)).behind
  return { status: 'ok', behind, checkedAt: new Date().toISOString() }
}

// Fetches origin and merges it into the current branch. Refuses to touch a dirty working tree.
// A text conflict is left in the working tree as markers (see readMergeState); conflicts we
// can't resolve in-app (deleted on one side, add/add) abort the merge with nothing changed.
// keepConflicts false (Pull All): a merge that would conflict is not started at all, so no paper is left half-merged.
export async function pullLatest(fullName: string, token: string, author: Author, keepConflicts = true): Promise<PullResult> {
  const dir = repoDir(fullName)
  const inProgress = readMergeState(fullName)
  if (inProgress) return { status: 'conflict', files: inProgress.files }
  const rows = await git.statusMatrix({ fs, dir })
  if (rows.some(([, head, workdir, stage]) => !(head === 1 && workdir === 1 && stage === 1))) return { status: 'dirty' }

  const { branch, theirs: theirOid, behind } = await fetchRemote(fullName, token)
  if (!behind) return { status: 'up-to-date' }
  const theirs = trackingRef(branch)

  const mergeDriver = ({ branches, contents }: { branches: string[]; contents: string[] }): { cleanMerge: boolean; mergedText: string } =>
    mergeText(contents[0], contents[1], contents[2], branches[1], branches[2])
  const opts = { fs, dir, ours: localRef(branch), theirs, author, message: `Merge origin/${branch}`, mergeDriver }
  const before = await git.resolveRef({ fs, dir, ref: 'HEAD' })
  try {
    await git.merge(opts)
  } catch (e) {
    const err = e as { code?: string; data?: { filepaths: string[]; bothModified: string[]; deleteByUs: string[]; deleteByTheirs: string[] } }
    if (err.code === 'MergeNotSupportedError') return { status: 'unsupported', files: [] }
    if (err.code !== 'MergeConflictError' || !err.data) throw e
    if (err.data.deleteByUs.length || err.data.deleteByTheirs.length) return { status: 'unsupported', files: err.data.filepaths }
    if (!keepConflicts) return { status: 'diverged', files: err.data.bothModified }
    // Re-run keeping the conflict: writes markers into the working tree and index.
    const links = await mergeWithMarkers(opts)
    if (links.length) return { status: 'unsupported', files: links }
    writeFileSync(mergeStatePath(dir), JSON.stringify({ theirs: theirOid, files: err.data.bothModified }))
    return { status: 'conflict', files: err.data.bothModified }
  }
  await checkoutPaper(dir) // merge only moves the branch; this refreshes the working tree
  return { status: 'updated', from: before, to: await git.resolveRef({ fs, dir, ref: 'HEAD' }) }
}

// Completes an in-progress merge once every conflicted file is free of markers: a two-parent
// merge commit that includes the auto-merged files. Pushing is left to the normal save path.
// Returns the commit the merge started from (HEAD stays put while conflicts are open) and the new merge commit, so the
// editor can show what arrived the way it does after a plain pull.
export async function finishMerge(fullName: string, author: Author): Promise<{ from: string; to: string }> {
  const dir = repoDir(fullName)
  const state = readMergeState(fullName)
  if (!state) throw new Error('NO_MERGE')
  for (const file of state.files) {
    if (hasConflicts(readFileSync(inPaper(dir, file), 'utf8'))) throw new Error(`UNRESOLVED:${file}`)
  }
  await stageAll(dir)
  const branch = await branchOf(dir)
  const head = await git.resolveRef({ fs, dir, ref: 'HEAD' })
  const to = await git.commit({ fs, dir, message: `Merge origin/${branch}`, author, parent: [head, state.theirs] })
  clearMergeState(dir)
  return { from: head, to }
}

// Discards an in-progress merge: working tree and index go back to HEAD (the local commit).
export async function abortMerge(fullName: string): Promise<void> {
  const dir = repoDir(fullName)
  await checkoutPaper(dir, true)
  clearMergeState(dir)
}

// What Save & push would act on: files edited/added/deleted since the last commit, and whether
// earlier commits haven't been pushed yet (meaningless for a draft, which has no remote).
export async function workingChanges(fullName: string): Promise<{ changed: number; unpushed: boolean }> {
  const dir = repoDir(fullName)
  const rows = await git.statusMatrix({ fs, dir })
  const changed = rows.filter(([, head, workdir, stage]) => !(head === 1 && workdir === 1 && stage === 1)).length
  return { changed, unpushed: await hasUnpushedCommits(dir) }
}

// ── Drafts (deferred repo creation) ───────────────────────────────────────────

// Creates a local-only paper: seeded files (built-in starter files, or a public GitHub repo's files) plus
// a local git history. Nothing touches GitHub until publishDraft.
export async function createDraft(
  draft: DraftMeta, seed: { files: TemplateFiles } | { repo: { owner: string; repo: string } }, author: Author
): Promise<void> {
  const dir = draftDir(draft.full_name)
  if (existsSync(dir) || getDraft(draft.full_name)) throw new Error('DRAFT_EXISTS')

  mkdirSync(dir, { recursive: true })
  try {
    if ('repo' in seed) {
      await git.clone({
        fs, http, dir, singleBranch: true, depth: 1,
        url: `https://github.com/${seed.repo.owner}/${seed.repo.repo}.git`
      })
      rmSync(join(dir, '.git'), { recursive: true, force: true }) // fresh history, not the template's
    } else {
      for (const [path, text] of Object.entries(seed.files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true })
        writeFileSync(join(dir, path), text, 'utf8')
      }
    }
    await git.init({ fs, dir, defaultBranch: 'main' })
    await stageAll(dir)
    await git.commit({ fs, dir, message: 'Initialize Quillpass project', author })
  } catch (e) {
    rmSync(dir, { recursive: true, force: true })
    throw e
  }
  addDraft(draft)
}

// First push of a draft: create the GitHub repo, push the local history, move the draft
// into the standard clone dir, then send the invites chosen at draft time.
// Throws NAME_TAKEN / LOCAL_CLONE_EXISTS before anything is created; if a later step fails
// the draft stays (repoCreated=true) and a retry resumes without re-creating the repo.
export async function publishDraft(
  draft: DraftMeta, token: string, message: string, author: Author
): Promise<SaveResult> {
  const [owner, name] = draft.full_name.split('/')
  const from = draftDir(draft.full_name)
  const to = cloneDir(draft.full_name)

  if (!draft.repoCreated) {
    if (existsSync(to)) throw new Error('LOCAL_CLONE_EXISTS')
    if (await repoExists(owner, name)) throw new Error('NAME_TAKEN')
    await createEmptyRepo(draft.name, draft.description)
    updateDraft(draft.full_name, { repoCreated: true })
  }
  // on every try, until it works: without its topics the new repo isn't a paper (security audit #68)
  if (!(await tagAsQuillpass(owner, name))) throw new Error('NOT_LABELLED')

  await git.addRemote({ fs, dir: from, remote: 'origin', url: `https://github.com/${draft.full_name}.git`, force: true })
  // the status chosen while this was a draft travels with the first push
  migrateNames(from) // a draft started in GitPaper may have comments under the old folder
  writeFileSync(clearLinks(from, WORKFLOW_FILE), workflowFileText(getPaperMeta(draft.full_name).workflowStatus), 'utf8')
  if (await stageAll(from)) await git.commit({ fs, dir: from, message, author })
  await push(from, draft.full_name, token)

  mkdirSync(REPOS_DIR, { recursive: true })
  renameSync(from, to)
  removeDraft(draft.full_name)

  const failedInvites: string[] = []
  for (const user of draft.invitees) {
    try { await inviteCollaborator(owner, name, user) } catch { failedInvites.push(user) }
  }
  return { pushed: true, published: true, failedInvites }
}

// Deletes a draft's working tree and metadata. Never touches GitHub.
export function deleteDraft(fullName: string): void {
  rmSync(draftDir(fullName), { recursive: true, force: true })
  removeDraft(fullName)
}

// Deletes the local clone only — never touches GitHub. Used by "Delete Local", and
// safe to call even if the paper was never opened (no clone to delete).
export function deleteClone(fullName: string): void {
  rmSync(repoDir(fullName), { recursive: true, force: true })
}
