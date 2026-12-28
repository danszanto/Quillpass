import { templateFiles, parseRepoUrl } from './templates'
import { app, clipboard, dialog, ipcMain as electronIpc, nativeImage, shell } from 'electron'
import { dirname, join } from 'path'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { createHash } from 'crypto'
import type { BrowserWindow } from 'electron'
import {
  getStoredToken, clearToken, cancelPoll,
  requestDeviceCode, pollForToken,
  fetchUser,
  weakStorage
} from './auth'
import { texHome } from './userdata'
import {
  listQuillpassRepos, deleteRepo,
  listCollaborators, displayNames, inviteCollaborator, listRecentActivity, recentCommits, pingCollaborator, readWorkflowStatus, writeWorkflowStatus,
  repoExists, isQuillpassRepo, tagAsQuillpass, isPaperRepo, STATUSES
} from './github'
import {
  getPaperMeta, setPaperWorkflow,
  getRemovedRepos, removeRepo, restoreRepo,
  getCustomTemplates, addCustomTemplate,
  getDefaultTemplateKey, setDefaultTemplateKey,
  getStaleLimitMinutes, setStaleLimitMinutes, getSyncSelections, setSyncSelections, getPullAllOnStartup, setPullAllOnStartup, getShortcuts, setShortcuts, getOnboarded, setOnboarded, getPrefaceSeen, setPrefaceSeen,
  getDrafts, getDraft, updateDraft, setLastSynced,
  getExample, setExample, getExamplePending, setExamplePending, getTrusted, setTrusted, getTexFolder, setTexFolder
} from './store'
import { buildExample, saveExample } from './examplepaper'
import { EXAMPLE_FULL_NAME, EXAMPLE_PEOPLE, EXAMPLE_TITLE, GUEST, OLD_EXAMPLE_TITLE, isExample } from '../shared/example'
import { equationThumbsDoc, figurePreviewDoc } from '../shared/figures'
import { TOPIC, isReservedDir } from '../shared/names'
import { diagnosticInfo, logPath } from './diagnostics'
import { restoreVersion } from './restore'
import { createVersionLocal, deleteVersionLocal, deleteVersionRemote, listVersions, migrateVersionTags, pushVersion } from './versions'
import { texStatus, installManagedTex, managedDirs } from './tex'
import { compilePaper } from './compile'
import { revisionPdf } from './revisionpdf'
import { diffMarks } from './diffmarks'
import { installTemplatePackages } from './preinstall'
import { addReferences, projectFigures, projectReferences, projectTables, projectEquations, projectTodos, removeReference, replaceProject, searchProject } from './projectTools'
import { blameFile, changedFiles, commitsBetween, fileVersions, listCommits, workingFiles, workingVersions } from './history'
import { ensureFiles, hasTlmgr, listInstalled, missingFiles, packageAction, scanPackages } from './packages'
import { describePackages } from '../shared/packagelist'
import type { PaperPackage } from '../shared/packagelist'
import { isRootDocument } from './mainfile'
import { forward as synctexForward, parseSynctex, reverse as synctexReverse } from './synctex'
import type { SynctexData } from './synctex'
import { cleanExistingPath, cleanImagePath, cleanNewFolder, cleanNewPath, cleanRename, isFullName, isUserName, isWebLink, movedPath } from '../shared/paths'
import { inPaper } from './inpaper'
import { remote } from './gitauth'
import { findTexFolder, secureFolder } from './texfolder'
// owner and repo of a paper name sent by the window, checked first (security audit #6)
const paperName = (fullName: unknown): [string, string] => { if (!isFullName(fullName)) throw new Error('BAD_PAPER_NAME'); return fullName.split('/') as [string, string] }
// the same, for a request that changes the repo on GitHub: only a paper, never any other repo the token reaches (#6, #30)
const checkedPaper = async (fullName: unknown): Promise<[string, string]> => {
  const [owner, repo] = paperName(fullName)
  if (isExample(fullName as string) || !(await isPaperRepo(owner, repo))) throw new Error('NOT_A_PAPER')
  papers.add((fullName as string).toLowerCase())
  return [owner, repo]
}
// and for one that only reads: GitHub is asked once per run whether it is a paper (security audit #59)
const papers = new Set<string>()
const readablePaper = async (fullName: unknown): Promise<[string, string]> => {
  const name = paperName(fullName)
  return papers.has(name.join('/').toLowerCase()) ? name : checkedPaper(fullName)
}
// the folder a paper's builds are kept in, below userData/build and build-rev (#32)
const folderOf = (fullName: unknown): string => paperName(fullName).join('__')
import type { SearchOptions } from '../shared/search'
import { foldThreads, newId } from '../shared/comments'
import type { Anchor, CommentEvent, EventKind } from '../shared/comments'
import { readEvents, writeEvent } from './comments'
import { ensureCloned, isLocal, listWorkingTree, readWorkingFile, writeWorkingFile, deleteClone, deleteDraft, createDraft, publishDraft, commitAndPush, pullLatest, checkRemote, readMergeState, finishMerge, abortMerge, repoDir, workingChanges, createWorkingFile, createWorkingFolder, deleteWorkingPath, renameWorkingPath, duplicateWorkingFile, writeNewBinaryFile, importFiles, addFigure } from './git'
import type { AuthUpdate, WorkflowStatus } from '../shared/types'

// LaTeX can read this computer's files and, on Windows, send them away (see compile.ts), so a paper is compiled only when
// it was made here from a built-in template and nothing has come in from GitHub since, or the user said they trust it, once
// per paper (security audit #41). Whose repo it is doesn't matter: the co-authors of your own paper write in it too (#53).
// The example paper is Quillpass's own, but only the one made here (#56). The window asks when a compile answers NOT_TRUSTED.
const mayCompile = (fullName: string): boolean => (fullName === EXAMPLE_FULL_NAME && !!getExample()) || getTrusted(fullName)
const ASK_FIRST = 'Compile the paper first: Quillpass then asks whether you trust it'

export function registerIpcHandlers(win: BrowserWindow): void {
  // On a Mac the window can be closed and opened again: its handlers then replace the old ones (Electron refuses a second one)
  const ipcMain: Pick<typeof electronIpc, 'handle'> = { handle: (channel, listener) => { electronIpc.removeHandler(channel); electronIpc.handle(channel, listener) } }
  // Asked by the main process, not only in the window, for what the window alone must not be able to do: delete a
  // repository, invite people, or make a repository a paper (security audit #46, #59). Cancel is the default.
  const confirmed = async (message: string, detail: string, button: string): Promise<boolean> =>
    (await dialog.showMessageBox(win, { type: 'warning', buttons: ['Cancel', button], defaultId: 0, cancelId: 0, noLink: true, message, detail })).response === 1

  // ── Auth ────────────────────────────────────────────────────────────────────

  // For Settings → Account: is the saved sign-in still good? 'offline' = GitHub couldn't be reached (the sign-in may well be fine).
  ipcMain.handle('auth:status', async (): Promise<'connected' | 'expired' | 'offline' | 'signed-out'> => {
    const token = getStoredToken()
    if (!token) return 'signed-out'
    try { await fetchUser(token); return 'connected' } catch (e) { return e instanceof Error && e.message === 'TOKEN_EXPIRED' ? 'expired' : 'offline' }
  })

  ipcMain.handle('auth:check', async () => {
    const token = getStoredToken()
    if (!token) return { authenticated: false }
    try {
      const user = await fetchUser(token)
      return { authenticated: true, user }
    } catch (e: unknown) {
      if (e instanceof Error && e.message === 'TOKEN_EXPIRED') clearToken()
      return { authenticated: false }
    }
  })

  ipcMain.handle('auth:start-device-flow', async () => {
    const flow = await requestDeviceCode()
    if (isWebLink(flow.verification_uri)) void shell.openExternal(flow.verification_uri)
    pollForToken(
      flow.device_code,
      flow.interval,
      async (token) => {
        try {
          const user = await fetchUser(token)
          const update: AuthUpdate = { status: 'success', user }
          win.webContents.send('auth:update', update)
        } catch (e) {
          console.error('[auth] fetchUser after token exchange failed:', e)
          const update: AuthUpdate = { status: 'error', message: 'Signed in but could not load your profile.' }
          win.webContents.send('auth:update', update)
        }
      },
      (message) => {
        const update: AuthUpdate = { status: 'error', message }
        win.webContents.send('auth:update', update)
      }
    )
    return { userCode: flow.user_code, verificationUri: flow.verification_uri }
  })

  ipcMain.handle('auth:weak-storage', () => weakStorage())

  ipcMain.handle('auth:cancel', () => { cancelPoll() })

  ipcMain.handle('auth:sign-out', () => {
    cancelPoll()
    clearToken()
  })

  // ── Papers / repos ──────────────────────────────────────────────────────────

  ipcMain.handle('papers:list', async () => {
    const [repos, removed] = await Promise.all([
      listQuillpassRepos(),
      Promise.resolve(getRemovedRepos())
    ])
    for (const r of repos) papers.add(r.full_name.toLowerCase())
    const drafts = getDrafts().map((d) => ({
      id: -Date.parse(d.created_at), // negative so it can't collide with a GitHub repo id
      full_name: d.full_name, name: d.name, description: d.description,
      topics: [TOPIC], updated_at: d.created_at, private: true, draft: true
    }))
    // Everything is returned; the picker decides what to show. `local`: a copy exists on this computer; `hidden`: the
    // user chose to hide it from the list (it is still on GitHub, and still here if it was downloaded).
    const example = getExample() && isLocal(EXAMPLE_FULL_NAME)
      ? [{ id: -1, full_name: EXAMPLE_FULL_NAME, name: 'Example-Paper', description: getExample()!.title ?? OLD_EXAMPLE_TITLE, topics: [TOPIC], updated_at: getExample()!.created_at, private: true, draft: true, example: true }]
      : []
    return [...example, ...drafts, ...repos]
      .map((r) => ({ ...r, meta: getPaperMeta(r.full_name), local: !!(r as { draft?: boolean }).draft || isLocal(r.full_name), hidden: !(r as { draft?: boolean }).draft && removed.includes(r.full_name) }))
  })

  // The example paper: a made-up paper with a made-up history, only on this computer. Created once on a new installation
  // (when My Papers first shows) and again whenever Settings asks; false = it was already there.
  async function createExamplePaper(): Promise<boolean> {
    if (getExample() && isLocal(EXAMPLE_FULL_NAME)) return false
    const token = getStoredToken()
    const me = token ? (await fetchUser(token).catch(() => null))?.login ?? GUEST.login : GUEST.login
    const dir = repoDir(EXAMPLE_FULL_NAME)
    rmSync(dir, { recursive: true, force: true })
    await buildExample(dir, me)
    setExample({ created_at: new Date().toISOString(), title: EXAMPLE_TITLE })
    setPaperWorkflow(EXAMPLE_FULL_NAME, 'in_revision')
    return true
  }
  ipcMain.handle('papers:ensure-example', async () => {
    if (!getExamplePending()) return false
    setExamplePending(false)
    return createExamplePaper().catch((e) => { console.error('[example] could not create it:', e); return false })
  })
  ipcMain.handle('papers:add-example', () => createExamplePaper())

  ipcMain.handle('papers:create', async (_, opts: {
    name: string
    description: string
    templateKey: string
    templateRepoUrl?: string
    invitees: string[]
  }) => {
    // Built-in templates ship with the app; a custom one is a public GitHub repo whose files are copied in.
    const builtIn = templateFiles(opts.templateKey, opts.description || opts.name)
    const custom = builtIn ? null : parseRepoUrl(opts.templateRepoUrl ?? '')
    if (!builtIn && !custom) throw new Error('BAD_TEMPLATE')
    const token = getStoredToken()
    if (!token) throw new Error('AUTH_EXPIRED')
    const user = await fetchUser(token)
    // Local-only draft — the GitHub repo is created on first push (see publishDraft).
    const draft = {
      full_name: `${user.login}/${opts.name}`,
      name: opts.name,
      description: opts.description,
      invitees: opts.invitees,
      created_at: new Date().toISOString()
    }
    await createDraft(draft, builtIn ? { files: builtIn } : { repo: custom as { owner: string; repo: string } }, { name: user.name ?? user.login, email: `${user.login}@users.noreply.github.com` })
    setTrusted(draft.full_name, builtIn ? 'own' : false) // a custom template is someone else's LaTeX: ask before compiling it
    return draft
  })

  ipcMain.handle('papers:add-existing', async (_, fullName: string) => {
    const [owner, repo] = paperName(fullName)
    const valid = await isQuillpassRepo(owner, repo)
    if (!valid || isExample(fullName)) throw new Error('NOT_QUILLPASS_FORMAT')
    if (!(await isPaperRepo(owner, repo)) && !(await confirmed(`Make ${owner}/${repo} a Quillpass paper?`, 'It gets the topics "quillpass" and "gitpaper" on GitHub, and Quillpass may then push to it and invite people to it when you ask. At the first Save & push, versions named in GitPaper (tags starting gp/) get new names (qp/).', 'Add'))) return null
    restoreRepo(fullName) // in case it was hidden before
    // The list is made of repos tagged with the paper topic: tag this one (needs admin access) so it appears
    const tagged = await tagAsQuillpass(owner, repo)
    return { full_name: fullName, tagged }
  })

  // What would "Remove from this computer" lose? A draft exists only here; a published paper may have edits that were
  // never saved or commits that were never pushed.
  ipcMain.handle('papers:local-state', async (_, fullName: string) => {
    if (getDraft(fullName) || isExample(fullName)) return { draft: true, changed: 0, unpushed: false }
    const s = await workingChanges(fullName)
    return { draft: false, changed: s.changed, unpushed: s.unpushed }
  })

  // "Remove from this computer": deletes the on-disk copy and nothing else. The paper stays in the list as
  // "only on GitHub" (a draft, which has no GitHub copy, is gone for good). Never touches GitHub.
  ipcMain.handle('papers:remove', (_, fullName: string) => {
    if (isExample(fullName)) { deleteClone(fullName); setExample(null); return }
    if (getDraft(fullName)) { deleteDraft(fullName); return }
    deleteClone(fullName)
  })

  // Downloads a paper that is only on GitHub.
  ipcMain.handle('papers:download', async (_, fullName: string) => {
    const token = getStoredToken()
    if (!token) throw new Error('AUTH_EXPIRED')
    try { if (!isLocal(fullName)) await checkedPaper(fullName) } catch (e) { throw asAuthExpired(e) }
    try { await ensureCloned(fullName, token) } catch (e) { deleteClone(fullName); throw asAuthExpired(e) }
  })

  // "Hide" keeps a paper out of the list (nothing is deleted); "Unhide" brings it back.
  ipcMain.handle('papers:hide', (_, fullName: string) => { removeRepo(fullName) })
  ipcMain.handle('papers:unhide', (_, fullName: string) => { restoreRepo(fullName) })

  // "Delete GitHub repo" — GitHub-side only. Deliberately does not touch the local
  // clone or the local removed-repos list: the picker's list comes live from GitHub,
  // so a deleted repo disappears on its own next refresh, and a future repo created
  // under the same name won't be permanently hidden by a stale local blacklist entry.
  ipcMain.handle('papers:delete', async (_, fullName: string) => {
    const [owner, repo] = await checkedPaper(fullName)
    if (!(await confirmed(`Delete ${owner}/${repo} on GitHub?`, 'The repository and its history are deleted for everyone who works on it.', 'Delete on GitHub'))) return false
    try {
      await deleteRepo(owner, repo)
      return true
    } catch (e) {
      console.error('[papers] delete repo failed:', e)
      throw e
    }
  })

  ipcMain.handle('papers:check-repo-name', async (_, owner: string, name: string) => {
    return isFullName(`${owner}/${name}`) && repoExists(owner, name)
  })

  // The status is shared through the status file in the repo; drafts have no repo yet, so they
  // only record it locally (it's written into the first push). The local store is a cache.
  ipcMain.handle('papers:activity', async (_, fullNames: string[]) => {
    const listed = (Array.isArray(fullNames) ? fullNames : []).filter((n) => papers.has(String(n).toLowerCase())) // papers:list ran first
    const github = await recentCommits(listed).catch(() => [])
    // the example paper's own history, so Recent activity looks lived in
    const mine = getExample() && isLocal(EXAMPLE_FULL_NAME)
      ? (await listCommits(repoDir(EXAMPLE_FULL_NAME)).catch(() => [])).filter((c) => !/^Merge /.test(c.message)).slice(0, 6).map((c) => ({ paper: EXAMPLE_FULL_NAME, login: c.login, message: c.message, at: c.date }))
      : []
    return [...github, ...mine].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 14)
  })

  ipcMain.handle('papers:get-workflow', (_, fullName: string) => getPaperMeta(fullName).workflowStatus) // the cached value; refresh-workflows reads GitHub

  ipcMain.handle('papers:set-workflow', async (_, fullName: string, status: WorkflowStatus) => {
    if (!STATUSES.includes(status)) throw new Error('Not a status')
    if (!getDraft(fullName) && !isExample(fullName)) {
      const [owner, repo] = await checkedPaper(fullName)
      try {
        await writeWorkflowStatus(owner, repo, status)
      } catch (e) {
        const code = (e as { status?: number }).status
        if (code === 403 || code === 404) throw new Error('NO_WRITE_ACCESS')
        if (code === 409 || code === 422) throw new Error('STATUS_CONFLICT') // someone changed it at the same moment
        throw e
      }
    }
    setPaperWorkflow(fullName, status)
  })

  // Refreshes the cached statuses from each repo's file. Repos without one keep their cached value.
  ipcMain.handle('papers:refresh-workflows', async (_, fullNames: string[]) => {
    const found: Record<string, WorkflowStatus> = {}
    await Promise.allSettled(fullNames.filter((n) => !isExample(n)).map(async (name) => {
      const [owner, repo] = await readablePaper(name)
      const status = await readWorkflowStatus(owner, repo)
      if (!status) return
      found[name] = status
      if (getPaperMeta(name).workflowStatus !== status) setPaperWorkflow(name, status)
    }))
    return found
  })

  const exampleCollaborators = (): { login: string; avatar_url: string; lastActiveAt: string }[] =>
    EXAMPLE_PEOPLE.map((p, i) => ({ login: p.login, avatar_url: '', lastActiveAt: new Date(Date.now() - [25 * 60_000, 4 * 86_400_000, 20 * 3_600_000][i]).toISOString() }))

  ipcMain.handle('papers:list-collaborators', async (_, fullName: string) => {
    if (isExample(fullName)) return exampleCollaborators().map(({ login, avatar_url }) => ({ login, avatar_url }))
    const [owner, repo] = await readablePaper(fullName)
    return listCollaborators(owner, repo)
  })

  ipcMain.handle('papers:invite-collaborator', async (_, fullName: string, username: string): Promise<boolean> => {
    if (!isUserName(username)) throw new Error('USER_NOT_FOUND')
    if (isExample(fullName)) throw new Error('The example paper is only on this computer, so there is nobody to invite to it')
    const draft = getDraft(fullName)
    if (draft) { // no repo yet — invited on first push, which asks (editor:save)
      if (!draft.invitees.includes(username)) updateDraft(fullName, { invitees: [...draft.invitees, username] })
      return true
    }
    const [owner, repo] = await checkedPaper(fullName)
    if (!(await confirmed(`Invite ${username} to ${owner}/${repo}?`, 'They will be able to read and edit the whole paper on GitHub.', 'Invite'))) return false
    try {
      await inviteCollaborator(owner, repo, username)
      return true
    } catch (e) {
      if ((e as { status?: number }).status === 404) throw new Error('USER_NOT_FOUND')
      throw e
    }
  })

  // Collaborators plus last-seen GitHub activity. Drafts have no repo yet.
  // Display names for usernames: the example paper's made-up people by their made-up names, everyone else from GitHub.
  ipcMain.handle('people:names', async (_, logins: string[]) => {
    const list = (Array.isArray(logins) ? logins : []).filter((l) => typeof l === 'string').slice(0, 100)
    const out: Record<string, string> = {}
    for (const p of EXAMPLE_PEOPLE) if (list.includes(p.login)) out[p.login] = p.name
    if (list.includes(GUEST.login)) out[GUEST.login] = GUEST.name as string
    const real = list.filter((l) => !(l in out))
    return real.length ? { ...out, ...(await displayNames(real).catch(() => ({}))) } : out
  })

  ipcMain.handle('papers:presence', async (_, fullName: string) => {
    if (isExample(fullName)) return exampleCollaborators()
    if (getDraft(fullName)) return []
    const [owner, repo] = await readablePaper(fullName)
    const [collabs, activity] = await Promise.all([
      listCollaborators(owner, repo),
      listRecentActivity(owner, repo).catch(() => ({} as Record<string, string>)) // presence is best-effort
    ])
    return collabs.map((c) => ({ ...c, lastActiveAt: activity[c.login] ?? null }))
  })

  ipcMain.handle('papers:ping', async (_, fullName: string, username: string, message?: string) => {
    if (isExample(fullName)) throw new Error('The example paper is only on this computer, so a ping would not reach anyone')
    const token = getStoredToken()
    if (!token) throw new Error('AUTH_EXPIRED')
    if (!isUserName(username)) throw new Error('Not a GitHub username')
    try {
      const me = await fetchUser(token)
      const [owner, repo] = await checkedPaper(fullName)
      await pingCollaborator(owner, repo, username, me.name ?? me.login, typeof message === 'string' ? message : undefined)
    } catch (e) {
      throw asAuthExpired(e)
    }
  })

  // ── Editor / working tree ────────────────────────────────────────────────────

  ipcMain.handle('editor:open', async (_, fullName: string) => {
    if (!isExample(fullName)) {
      const token = getStoredToken()
      if (!token) throw new Error('NOT_AUTHENTICATED')
      if (!isLocal(fullName)) { await checkedPaper(fullName); await ensureCloned(fullName, token) } // only papers are downloaded (security audit #46)
    }
    return { tree: listWorkingTree(fullName), draft: !!getDraft(fullName), example: isExample(fullName), invitees: getDraft(fullName)?.invitees ?? [] }
  })

  ipcMain.handle('editor:read-file', (_, fullName: string, relPath: string) => {
    return readWorkingFile(fullName, cleanExistingPath(String(relPath))) // never .git or outside the paper (security audit #6)
  })

  // The file's bytes, for the image / PDF viewer (read-file decodes as UTF-8, which would mangle them). Size in any case.
  ipcMain.handle('editor:read-binary', (_, fullName: string, relPath: string) => {
    const abs = inPaper(repoDir(fullName), cleanExistingPath(relPath))
    const size = statSync(abs).size
    return { size, data: size <= 50 * 1024 * 1024 ? readFileSync(abs) : null } // a viewer has no use for more
  })

  ipcMain.handle('editor:write-file', (_, fullName: string, relPath: string, content: string) => {
    writeWorkingFile(fullName, cleanExistingPath(String(relPath)), String(content)) // never .git or outside the paper (security audit #6)
  })

  // fetchUser throws TOKEN_EXPIRED, Octokit calls throw status 401, git push/fetch map in git.ts
  function asAuthExpired(e: unknown): unknown {
    const err = e as { status?: number; message?: string; data?: { statusCode?: number } }
    return err.status === 401 || err.data?.statusCode === 401 || err.message === 'TOKEN_EXPIRED'
      ? new Error('AUTH_EXPIRED') : e
  }

  async function currentAuthor(token: string): Promise<{ name: string; email: string }> {
    return authorOf(await fetchUser(token))
  }
  const authorOf = (user: Awaited<ReturnType<typeof fetchUser>>): { name: string; email: string } => ({ name: user.name ?? user.login, email: `${user.login}@users.noreply.github.com` })

  // Who does this, and their token. The example paper is only on this computer, so it needs no sign-in and no connection:
  // without them it is the guest, whose token is empty. Every other paper needs someone signed in.
  async function actor(fullName: string): Promise<{ token: string; user: Awaited<ReturnType<typeof fetchUser>> }> {
    const token = getStoredToken()
    if (isExample(fullName)) return { token: '', user: (token && (await fetchUser(token).catch(() => null))) || GUEST }
    if (!token) throw new Error('AUTH_EXPIRED')
    try { return { token, user: await fetchUser(token) } } catch (e) { throw asAuthExpired(e) }
  }

  ipcMain.handle('editor:save', async (_, fullName: string, message: string) => {
    const { token, user } = await actor(fullName)
    try {
      const author = authorOf(user)
      if (isExample(fullName)) return { pushed: false, published: false, failedInvites: [], savedLocally: await saveExample(repoDir(fullName), message, author) }
      const draft = getDraft(fullName)
      if (!draft) await checkedPaper(fullName) // a draft's repo is made by its first save
      else {
        // GitHub makes the repo in the account that is signed in, so it must be the one the draft was made for (security audit #60)
        if (fullName.split('/')[0].toLowerCase() !== user.login.toLowerCase()) throw new Error('OTHER_ACCOUNT')
        const people = draft.invitees.filter(isUserName)
        if (people.length && !(await confirmed(`Publish ${fullName} and invite ${people.join(', ')}?`, 'They will be able to read and edit the whole paper on GitHub.', 'Publish and invite'))) throw new Error('NOT_PUBLISHED')
      }
      const result = await (draft
        ? publishDraft(draft, token, message, author)
        : commitAndPush(fullName, token, message, author))
      if (result.pushed) {
        setLastSynced(fullName)
        // a paper from GitPaper: its versions move to qp/ and it gets the quillpass topic (in the background; a failure is
        // retried on the next save). ponytail: one topics read per save, until a "migrated" mark is worth storing.
        const [owner, repo] = fullName.split('/')
        void Promise.allSettled([migrateVersionTags(repoDir(fullName), remote(token, fullName)), tagAsQuillpass(owner, repo)])
      }
      return result
    } catch (e) {
      throw asAuthExpired(e)
    }
  })

  // ── History: commit list, diffs between two commits, who wrote each line ───────
  ipcMain.handle('history:commits', (_, fullName: string) => listCommits(repoDir(fullName)))
  ipcMain.handle('history:between', (_, fullName: string, from: string, to: string) => commitsBetween(repoDir(fullName), from, to))
  ipcMain.handle('history:files', (_, fullName: string, from: string | null, to: string) => changedFiles(repoDir(fullName), from, to))
  ipcMain.handle('history:file', (_, fullName: string, from: string | null, to: string, path: string, fromPath?: string) => fileVersions(repoDir(fullName), from, to, path, fromPath))
  // the unsaved changes against the last save (the caller writes any pending edit to disk first)
  ipcMain.handle('history:working-files', (_, fullName: string, from?: string | null) => workingFiles(repoDir(fullName), from))
  ipcMain.handle('history:working-file', (_, fullName: string, path: string, fromPath?: string, from?: string | null) => workingVersions(repoDir(fullName), cleanExistingPath(path), fromPath ? cleanExistingPath(fromPath) : undefined, from))
  ipcMain.handle('history:blame-at', (_, fullName: string, path: string, oid: string) => blameFile(repoDir(fullName), path, null, oid))
  ipcMain.handle('history:blame', (_, fullName: string, relPath: string) => {
    const dir = repoDir(fullName)
    const path = cleanExistingPath(String(relPath))
    let working: string | null = null
    try { working = readWorkingFile(fullName, path) } catch { /* a file that isn't on disk has no uncommitted text */ }
    return blameFile(dir, path, working)
  })

  ipcMain.handle('editor:pull', async (_, fullName: string) => {
    if (isExample(fullName)) return { status: 'up-to-date' as const }
    const token = getStoredToken()
    if (!token) throw new Error('AUTH_EXPIRED')
    if (getDraft(fullName)) throw new Error('NO_REMOTE') // drafts have nothing to pull
    try {
      const result = await pullLatest(fullName, token, await currentAuthor(token))
      if (result.status === 'up-to-date' || result.status === 'updated') setLastSynced(fullName)
      return result
    } catch (e) {
      throw asAuthExpired(e)
    }
  })

  // Pull every downloaded paper that isn't hidden, one after another. Never touches a paper with unsaved changes and never
  // leaves a merge half-done: those are reported back and left for the user to open. ponytail: sequential; parallel if many papers.
  ipcMain.handle('papers:pull-all', async () => {
    const token = getStoredToken()
    if (!token) throw new Error('AUTH_EXPIRED')
    let author: { name: string; email: string }
    let repos: Awaited<ReturnType<typeof listQuillpassRepos>>
    try { author = await currentAuthor(token); repos = await listQuillpassRepos() } catch (e) { throw asAuthExpired(e) }
    const hidden = getRemovedRepos()
    const out: { fullName: string; status: string; commits?: number; error?: string }[] = []
    for (const r of repos) {
      if (hidden.includes(r.full_name) || !isLocal(r.full_name)) continue
      try {
        const res = await pullLatest(r.full_name, token, author, false)
        if (res.status === 'up-to-date' || res.status === 'updated') setLastSynced(r.full_name)
        out.push({ fullName: r.full_name, status: res.status, ...(res.status === 'updated' ? { commits: (await commitsBetween(repoDir(r.full_name), res.from, res.to).catch(() => [])).length } : {}) })
      } catch (e) {
        out.push({ fullName: r.full_name, status: 'error', error: String((e as Error).message).split('\n')[0].slice(0, 120) })
      }
    }
    return out
  })

  // Restore an old commit's files as a new commit on top (see restore.ts). true = a commit was made, false = already identical.
  ipcMain.handle('history:restore', async (_, fullName: string, oid: string, label: string) => {
    if (!/^[0-9a-f]{40}$/.test(oid)) throw new Error('Not a commit')
    if (readMergeState(fullName)) throw new Error('MERGE_IN_PROGRESS')
    const { user } = await actor(fullName)
    const text = String(label).replace(/\s+/g, ' ').trim().slice(0, 80) || 'an earlier version'
    return restoreVersion(repoDir(fullName), oid, authorOf(user), 'Restore "' + text + '"')
  })

  // ── Named versions (annotated tags) ─────────────────────────────────────────────
  ipcMain.handle('versions:list', (_, fullName: string) => listVersions(repoDir(fullName)))

  ipcMain.handle('versions:create', async (_, fullName: string, label: string) => {
    const { token, user } = await actor(fullName)
    if (getDraft(fullName)) throw new Error('NO_REMOTE') // a draft isn't on GitHub yet
    const dir = repoDir(fullName)
    if (isExample(fullName)) return createVersionLocal(dir, String(label), authorOf(user), true) // nothing to push it to
    try { await checkedPaper(fullName) } catch (e) { throw asAuthExpired(e) }
    const v = await createVersionLocal(dir, String(label), authorOf(user))
    try {
      await pushVersion(dir, v.name, remote(token, fullName))
    } catch (e) {
      await deleteVersionLocal(dir, v.name).catch(() => {}) // not on GitHub, so not a version
      throw asAuthExpired(e)
    }
    return v
  })

  ipcMain.handle('versions:remove', async (_, fullName: string, name: string) => {
    const { token } = await actor(fullName)
    if (!/^[a-z0-9-]{1,60}$/.test(name)) throw new Error('Not a version name')
    const dir = repoDir(fullName)
    if (!isExample(fullName)) { try { await checkedPaper(fullName); await deleteVersionRemote(dir, name, remote(token, fullName)) } catch (e) { throw asAuthExpired(e) } }
    await deleteVersionLocal(dir, name)
  })

  // Fetch + SHA compare for the Editor's pending-updates badge and the Picker's synced indicator.
  ipcMain.handle('papers:check-sync', async (_, fullName: string) => {
    if (isExample(fullName)) return { status: 'ok' }
    const token = getStoredToken()
    if (!token) throw new Error('AUTH_EXPIRED')
    if (getDraft(fullName)) return { status: 'not-cloned' }
    try {
      const result = await checkRemote(fullName, token)
      if (result.status === 'ok') setLastSynced(fullName)
      return result
    } catch (e) {
      throw asAuthExpired(e)
    }
  })

  // ── Comments (one immutable file per event — see shared/comments.ts) ───────────────────────────────

  ipcMain.handle('comments:list', (_, fullName: string) => foldThreads(readEvents(repoDir(fullName))))

  // Adds a comment, reply, resolve or reopen as a new event file and returns the updated threads. The author is
  // always the signed-in user, never taken from the renderer.
  ipcMain.handle('comments:add', async (_, fullName: string, input: { kind: EventKind; thread?: string; target?: string; body?: string; anchor?: Anchor }) => {
    const author = (await actor(fullName)).user.login
    const root = repoDir(fullName)
    const id = newId()
    const body = input.body?.trim().slice(0, 5000)
    let event: CommentEvent
    if (input.kind === 'comment') {
      const a = input.anchor
      if (!a || /(^|\/)\.\.(\/|$)/.test(a.file) || a.file.startsWith('/')) throw new Error('INVALID_ANCHOR')
      event = { id, thread: id, kind: 'comment', author, at: new Date().toISOString(), body, anchor: { file: a.file, line: a.line, quote: a.quote.slice(0, 500) } }
    } else {
      const thread = foldThreads(readEvents(root)).find((t) => t.id === input.thread)
      if (!input.thread || !thread) throw new Error('NO_THREAD')
      if (input.kind === 'edit') {
        // you can only change your own words (foldThreads ignores anyone else's edit too)
        const own = input.target ? thread.replies.find((r) => r.id === input.target) : thread
        if (!own) throw new Error('NO_THREAD')
        if (own.author !== author) throw new Error('NOT_AUTHOR')
      }
      event = { id, thread: input.thread, kind: input.kind, author, at: new Date().toISOString(), ...(body ? { body } : {}), ...((input.kind === 'delete' || input.kind === 'edit') && input.target ? { target: String(input.target) } : {}) }
    }
    writeEvent(root, event)
    return foldThreads(readEvents(root))
  })

  // New empty file inside the paper; the name is validated here, not trusted from the renderer.
  // ── Project tools: search/replace across files, references ─────────────────────
  ipcMain.handle('tools:search', (_, fullName: string, query: string, options: SearchOptions) => searchProject(repoDir(fullName), String(query).slice(0, 500), options))
  ipcMain.handle('tools:replace', (_, fullName: string, query: string, replacement: string, options: SearchOptions) => replaceProject(repoDir(fullName), String(query).slice(0, 500), String(replacement).slice(0, 2000), options))
  ipcMain.handle('tools:references', (_, fullName: string) => projectReferences(repoDir(fullName)))
  ipcMain.handle('tools:figures', (_, fullName: string) => projectFigures(repoDir(fullName)))
  ipcMain.handle('tools:tables', (_, fullName: string) => projectTables(repoDir(fullName)))
  ipcMain.handle('tools:equations', (_, fullName: string) => projectEquations(repoDir(fullName)))
  ipcMain.handle('tools:todos', (_, fullName: string) => projectTodos(repoDir(fullName)))
  ipcMain.handle('tools:remove-reference', (_, fullName: string, file: string, key: string) => removeReference(repoDir(fullName), cleanExistingPath(file), String(key)))
  ipcMain.handle('tools:add-reference', (_, fullName: string, input: string) => addReferences(repoDir(fullName), String(input).slice(0, 20000)))

  ipcMain.handle('editor:create-folder', (_, fullName: string, input: string) => {
    const path = cleanNewFolder(input)
    createWorkingFolder(fullName, path)
    return path
  })

  ipcMain.handle('editor:create-file', (_, fullName: string, input: string) => {
    const path = cleanNewPath(input)
    createWorkingFile(fullName, path)
    return path
  })

  // "Add files…": native picker, then copy the chosen files into the paper's folder.
  // dir: a folder inside the paper to put the files in (the paper's root when omitted)
  ipcMain.handle('editor:add-files', async (_, fullName: string, dir?: string) => {
    const into = cleanExistingPath(dir ?? '')
    const picked = await dialog.showOpenDialog(win, { title: 'Add files to this paper', properties: ['openFile', 'multiSelections'] })
    return picked.canceled ? { added: [], skipped: [] } : importFiles(fullName, picked.filePaths, into)
  })

  ipcMain.handle('editor:add-figure', (_, fullName: string, name: string, data: Uint8Array) => addFigure(fullName, String(name), data))

  // Renames/moves a file or folder. Comments on it follow: one 'move' event per affected thread (so a collaborator on
  // an older Quillpass just sees them stay on the old name). Returns the new path and how many threads moved.
  ipcMain.handle('editor:rename', async (_, fullName: string, fromInput: string, toInput: string) => {
    const from = cleanExistingPath(fromInput)
    if (!from) throw new Error('Nothing to rename')
    const to = cleanRename(from, toInput)
    renameWorkingPath(fullName, from, to)
    const m = mainFiles.get(fullName)
    if (m && movedPath(m, from, to)) mainFiles.set(fullName, movedPath(m, from, to)!)
    const root = repoDir(fullName)
    const affected = foldThreads(readEvents(root)).filter((t) => movedPath(t.anchor.file, from, to) !== null)
    let movedThreads = 0
    if (affected.length) {
      try {
        const author = (await actor(fullName)).user.login
        for (const t of affected) {
          writeEvent(root, { id: newId(), thread: t.id, kind: 'move', author, at: new Date().toISOString(), anchor: { ...t.anchor, file: movedPath(t.anchor.file, from, to)! } })
          movedThreads++
        }
      } catch { /* offline or signed out: the rename itself is done; the renderer says the comments didn't follow */ }
    }
    return { to, movedThreads, skippedThreads: affected.length - movedThreads }
  })

  // Paste image (file list): is there an image on the clipboard, and save it as a PNG at the path typed for it.
  // ponytail: a copied image *file* (Explorer's Copy) is not an image on the clipboard; Add files… covers that.
  // Electron 45's clipboard is the async W3C one: the image comes as a PNG blob, or there is none.
  const clipboardPng = async (): Promise<Buffer | null> => {
    for (const item of await clipboard.read()) {
      if (item.types.includes('image/png')) return Buffer.from(await (await item.getType('image/png')).arrayBuffer())
    }
    return null
  }
  ipcMain.handle('editor:clipboard-has-image', () => clipboard.has('image/png'))
  ipcMain.handle('editor:paste-image', async (_, fullName: string, input: string) => {
    const path = cleanImagePath(String(input))
    if (isReservedDir(path.split('/')[0])) throw new Error('That folder is reserved')
    const png = await clipboardPng()
    if (!png) throw new Error('NO_IMAGE')
    writeNewBinaryFile(fullName, path, png)
    return path
  })

  // Replace an image with the one on the clipboard, keeping its name (so every \includegraphics of it stays right).
  // Written in the file's own format: PNG as PNG, JPEG as JPEG; a PDF figure can't be replaced by a picture.
  ipcMain.handle('editor:replace-image', async (_, fullName: string, relPath: string) => {
    const path = cleanExistingPath(String(relPath))
    if (!/\.(png|jpe?g)$/i.test(path)) throw new Error('Only a PNG or JPEG image can be replaced with a picture')
    const abs = inPaper(repoDir(fullName), path)
    if (!existsSync(abs)) throw new Error('NOT_FOUND')
    const png = await clipboardPng()
    if (!png) throw new Error('NO_IMAGE')
    writeFileSync(abs, /\.png$/i.test(path) ? png : nativeImage.createFromBuffer(png).toJPEG(92))
    return path
  })

  ipcMain.handle('editor:duplicate', (_, fullName: string, relPath: string) => {
    const path = cleanExistingPath(relPath)
    if (!path) throw new Error('Nothing to duplicate')
    return duplicateWorkingFile(fullName, path)
  })

  ipcMain.handle('editor:delete', (_, fullName: string, relPath: string) => {
    const path = cleanExistingPath(relPath)
    if (!path) throw new Error('Nothing to delete')
    deleteWorkingPath(fullName, path)
  })

  ipcMain.handle('editor:changes', async (_, fullName: string) => (isExample(fullName) ? { ...(await workingChanges(fullName)), unpushed: false } : workingChanges(fullName)))

  // Opens the paper's working folder in the system file manager (Explorer / Finder).
  ipcMain.handle('editor:open-folder', async (_, fullName: string) => {
    const err = await shell.openPath(repoDir(fullName))
    if (err) throw new Error(err)
  })

  ipcMain.handle('editor:merge-state', (_, fullName: string) => readMergeState(fullName)?.files ?? null)

  ipcMain.handle('editor:finish-merge', async (_, fullName: string) => {
    const token = getStoredToken()
    if (!token) throw new Error('AUTH_EXPIRED')
    try {
      return await finishMerge(fullName, await currentAuthor(token))
    } catch (e) {
      throw asAuthExpired(e)
    }
  })

  ipcMain.handle('editor:abort-merge', (_, fullName: string) => abortMerge(fullName))

  // ── LaTeX toolchain ─────────────────────────────────────────────────────────

  const texDirs = managedDirs(texHome)
  let texDir: Promise<string> | null = null // looked for once per run; again after an install
  const managedTexDir = (): Promise<string> => (texDir ??= findTexFolder(texDirs, getTexFolder()).then((dir) => { if (dir && texDirs.length > 1 && dir !== getTexFolder()) setTexFolder(dir); return dir }))

  // ── Compile ─────────────────────────────────────────────────────────────────

  const buildDirFor = (fullName: string): string => join(app.getPath('userData'), 'build', folderOf(fullName))
  const compiling = new Set<string>()

  // The root document a paper compiles and previews follows the highlighted .tex file (see mainfile.ts).
  const mainFiles = new Map<string, string>()
  const mainOf = (fullName: string): string => mainFiles.get(fullName) ?? 'main.tex'
  const jobOf = (fullName: string): string => mainOf(fullName).replace(/\.tex$/i, '')
  const ROOT_TEX_OK = (fullName: string, file: string): boolean => {
    let abs: string
    try { abs = inPaper(repoDir(fullName), cleanExistingPath(file)) } catch { return false }
    return existsSync(abs) && isRootDocument(file, readFileSync(abs, 'utf8'))
  }
  function chooseMain(fullName: string, requested?: string): string {
    if (requested && ROOT_TEX_OK(fullName, requested)) mainFiles.set(fullName, requested)
    return mainOf(fullName)
  }

  // Called when a file is opened in the editor, so the preview can follow it. Returns the document in effect.
  ipcMain.handle('compile:set-main', (_, fullName: string, file: string) => chooseMain(fullName, file))

  // the user said they trust the paper (see mayCompile)
  ipcMain.handle('compile:trust', (_, fullName: string) => { paperName(fullName); setTrusted(fullName, true) })

  // Preview a figure file on its own: the main document's preamble + \input of the figure, compiled in a build folder of
  // its own (the paper's PDF and cross-references are untouched); the preview document lives only in that folder.
  const FIGURE_JOB = 'gp-figure-preview'
  ipcMain.handle('compile:figure', async (_, fullName: string, figureInput: string) => {
    const figure = cleanExistingPath(String(figureInput))
    const root = repoDir(fullName)
    const doc = figurePreviewDoc(readFileSync(inPaper(root, mainOf(fullName)), 'utf8'), figure, readFileSync(inPaper(root, figure), 'utf8'))
    if (!doc) throw new Error('NO_DOCUMENT')
    const tex = texStatus(await managedTexDir())
    if (!tex.found) throw new Error('NO_TEX')
    if (!mayCompile(fullName)) throw new Error('NOT_TRUSTED')
    const key = `${fullName}#figure`
    if (compiling.has(key)) throw new Error('ALREADY_COMPILING')
    compiling.add(key)
    try {
      return await compilePaper({
        srcDir: root, buildDir: `${buildDirFor(fullName)}-figure`, tex, mainFile: `${FIGURE_JOB}.tex`,
        extra: { name: `${FIGURE_JOB}.tex`, text: doc },
        onStatus: (s) => win.webContents.send('compile:status', s.replace('Compiling', 'Previewing the figure'))
      })
    } finally { compiling.delete(key) }
  })

  // The Figures tab's thumbnail of a figure file: page 1 of its preview, cached per file (<build>-thumbs/<path>.pdf) and
  // reused while it is newer than the figure file, the main file and the pictures it includes. Built one at a time, in a
  // build folder of their own, so they never wait on or disturb the paper's compile or the open figure's preview.
  let thumbQueue: Promise<unknown> = Promise.resolve()

  // The Equations tab's thumbnails: every equation of the paper in one document, a page each, so one compile draws them
  // all. Cached by the document's text (<build>-eqthumbs/<hash>.pdf), so a compile happens only when an equation or the
  // preamble changed; queued with the figure thumbnails.
  ipcMain.handle('compile:equation-thumbs', (_, fullName: string, bodies: string[]) => {
    const root = repoDir(fullName)
    const doc = equationThumbsDoc(readFileSync(inPaper(root, mainOf(fullName)), 'utf8'), bodies.map(String))
    if (!doc) return { pdf: null, error: `${mainOf(fullName)} has no \\begin{document}` }
    const dir = `${buildDirFor(fullName)}-eqthumbs`
    const cache = join(dir, createHash('sha1').update(doc).digest('hex') + '.pdf')
    if (existsSync(cache)) return { pdf: readFileSync(cache), error: null }
    if (!mayCompile(fullName)) return { pdf: null, error: ASK_FIRST }
    const run = thumbQueue.catch(() => undefined).then(async () => {
      const tex = texStatus(await managedTexDir())
      if (!tex.found) return { pdf: null, error: 'No LaTeX installed' }
      const build = `${buildDirFor(fullName)}-eqthumb`
      const r = await compilePaper({ srcDir: root, buildDir: build, tex, mainFile: 'gp-eq.tex', extra: { name: 'gp-eq.tex', text: doc } })
      const out = join(build, 'gp-eq.pdf')
      if (!r.hasPdf || !existsSync(out)) return { pdf: null, error: r.messages.find((m) => m.severity === 'error')?.message ?? "It didn't compile" }
      rmSync(dir, { recursive: true, force: true }) // only the latest set is kept
      mkdirSync(dir, { recursive: true })
      copyFileSync(out, cache)
      return { pdf: readFileSync(cache), error: null }
    })
    thumbQueue = run
    return run
  })
  ipcMain.handle('compile:figure-thumb', (_, fullName: string, figureInput: string) => {
    const figure = cleanExistingPath(String(figureInput))
    const root = repoDir(fullName)
    const cache = join(`${buildDirFor(fullName)}-thumbs`, figure.replace(/[/\\]/g, '__').replace(/\.tex$/i, '.pdf'))
    const text = readFileSync(inPaper(root, figure), 'utf8')
    const mtime = (p: string): number => (existsSync(p) ? statSync(p).mtimeMs : 0)
    const pictures = [...text.matchAll(/\\includegraphics\*?(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)].flatMap((m) => ['', '.png', '.jpg', '.jpeg', '.pdf'].map((e) => join(root, m[1].trim() + e)))
    const newest = Math.max(mtime(join(root, figure)), mtime(join(root, mainOf(fullName))), ...pictures.map(mtime))
    if (mtime(cache) > newest) return { pdf: readFileSync(cache), error: null }
    if (!mayCompile(fullName)) return { pdf: null, error: ASK_FIRST }
    const run = thumbQueue.catch(() => undefined).then(async () => {
      const doc = figurePreviewDoc(readFileSync(inPaper(root, mainOf(fullName)), 'utf8'), figure, text)
      if (!doc) return { pdf: null, error: `${mainOf(fullName)} has no \\begin{document}` }
      const tex = texStatus(await managedTexDir())
      if (!tex.found) return { pdf: null, error: 'No LaTeX installed' }
      const build = `${buildDirFor(fullName)}-thumb`
      const r = await compilePaper({ srcDir: root, buildDir: build, tex, mainFile: 'gp-thumb.tex', extra: { name: 'gp-thumb.tex', text: doc } })
      const out = join(build, 'gp-thumb.pdf')
      if (!r.hasPdf || !existsSync(out)) return { pdf: null, error: r.messages.find((m) => m.severity === 'error')?.message ?? "It didn't compile" }
      mkdirSync(dirname(cache), { recursive: true })
      copyFileSync(out, cache)
      return { pdf: readFileSync(cache), error: null }
    })
    thumbQueue = run
    return run
  })

  ipcMain.handle('compile:run', async (_, fullName: string, file?: string) => {
    const mainFile = chooseMain(fullName, file)
    const tex = texStatus(await managedTexDir())
    if (!tex.found) throw new Error('NO_TEX')
    if (!mayCompile(fullName)) throw new Error('NOT_TRUSTED')
    if (compiling.has(fullName)) throw new Error('ALREADY_COMPILING')
    compiling.add(fullName)
    try {
      return await compilePaper({
        srcDir: repoDir(fullName), buildDir: buildDirFor(fullName), tex, mainFile,
        onStatus: (s) => win.webContents.send('compile:status', s)
      })
    } finally {
      compiling.delete(fullName)
    }
  })

  // The PDF of an older revision (or of the unsaved folder) for the Diff pane's PDF overlay.
  // Builds queue one after another per paper, and asking for a revision that is already being built shares that build.
  const revBuilds = new Map<string, Promise<{ pdf: Uint8Array | null; messages: string[] }>>()
  const revQueue = new Map<string, Promise<unknown>>()
  ipcMain.handle('history:revision-pdf', async (_, fullName: string, rev: string) => {
    const tex = texStatus(await managedTexDir())
    if (!tex.found) throw new Error('NO_TEX')
    if (!mayCompile(fullName)) return { pdf: null, messages: [ASK_FIRST] }
    const key = fullName + '#' + rev
    const running = revBuilds.get(key)
    if (running) return running
    const build = (revQueue.get(fullName) ?? Promise.resolve()).catch(() => undefined).then(async () => {
      try {
        const { pdf, result } = await revisionPdf({
          repoDir: repoDir(fullName), cacheRoot: join(app.getPath('userData'), 'build-rev', folderOf(fullName)),
          rev, mainFile: mainOf(fullName), tex
        })
        const errors = (result?.messages ?? []).filter((m) => m.severity === 'error').map((m) => m.message)
        return { pdf, messages: pdf ? [] : errors }
      } catch (e) {
        return { pdf: null, messages: [(e as Error).message === 'NO_MAIN_TEX' ? `That revision has no ${mainOf(fullName)} to build` : (e as Error).message] }
      }
    }).finally(() => { revBuilds.delete(key) })
    revBuilds.set(key, build); revQueue.set(fullName, build)
    return build
  })

  // Where the changes between two built revisions are on their pages (call after both history:revision-pdf builds).
  ipcMain.handle('history:diff-marks', (_, fullName: string, from: string, to: string) =>
    diffMarks({ repoDir: repoDir(fullName), cacheRoot: join(app.getPath('userData'), 'build-rev', folderOf(fullName)), from, to, mainFile: mainOf(fullName) }))

  // SyncTeX data from the last compile, parsed once per file version (it can be a few MB for a long paper).
  const synctexCache = new Map<string, { mtime: number; file: string; data: SynctexData }>()
  function loadSynctex(fullName: string): SynctexData | null {
    const file = join(buildDirFor(fullName), `${jobOf(fullName)}.synctex.gz`)
    if (!existsSync(file)) return null
    const mtime = statSync(file).mtimeMs
    const hit = synctexCache.get(fullName)
    if (hit && hit.mtime === mtime && hit.file === file) return hit.data
    const data = parseSynctex(readFileSync(file))
    synctexCache.set(fullName, { mtime, file, data })
    return data
  }

  // source line → where it is on the PDF (page, and a rectangle per typeset line, in bp from the page's top-left)
  ipcMain.handle('synctex:forward', (_, fullName: string, file: string, line: number) => {
    const data = loadSynctex(fullName)
    return data ? synctexForward(data, buildDirFor(fullName), file, line) : null
  })

  // a point on a PDF page (bp from its top-left) → the source file and line that produced it
  ipcMain.handle('synctex:reverse', (_, fullName: string, page: number, x: number, y: number) => {
    const data = loadSynctex(fullName)
    return data ? synctexReverse(data, buildDirFor(fullName), page, x, y) : null
  })

  // The last compiled PDF's bytes for the in-app preview (null if this paper hasn't been compiled yet).
  // figure: the figure preview's PDF instead of the paper's
  ipcMain.handle('compile:read-pdf', (_, fullName: string, figure?: boolean) => {
    const pdf = figure ? join(`${buildDirFor(fullName)}-figure`, `${FIGURE_JOB}.pdf`) : join(buildDirFor(fullName), `${jobOf(fullName)}.pdf`)
    return existsSync(pdf) ? readFileSync(pdf) : null
  })

  // Opens the PDF in the system's default viewer, for when the in-app preview isn't enough.
  ipcMain.handle('compile:open-pdf', async (_, fullName: string) => {
    const pdf = join(buildDirFor(fullName), `${jobOf(fullName)}.pdf`)
    if (!existsSync(pdf)) throw new Error('NO_PDF')
    const err = await shell.openPath(pdf)
    if (err) throw new Error(err)
  })

  ipcMain.handle('tex:status', async () => texStatus(await managedTexDir()))

  ipcMain.handle('diag:info', async (_, login: string | null) => diagnosticInfo(await managedTexDir(), typeof login === 'string' ? login : null))
  ipcMain.handle('diag:open-log', () => { shell.showItemInFolder(logPath()) })

  // The packages of Quillpass's own TinyTeX (other distributions manage theirs elsewhere).
  const managedBin = async (): Promise<string | null> => { const s = texStatus(await managedTexDir()); return s.source === 'managed' ? s.binDir : null }
  // The packages this paper asks for and whether LaTeX has them (kpsewhich; the paper's own .sty files count as found).
  // `canInstall`: Quillpass's own TinyTeX can fetch the missing ones. Another LaTeX installs them itself (MiKTeX) or needs you.
  ipcMain.handle('tex:paper-packages', async (_, fullName: string): Promise<{ texFound: boolean; canInstall: boolean; packages: PaperPackage[] }> => {
    const tex = texStatus(await managedTexDir())
    const files = scanPackages(repoDir(fullName))
    if (!tex.found || !tex.binDir) return { texFound: false, canInstall: false, packages: describePackages(files, null) }
    let missing: string[] | null = null
    try { missing = await missingFiles(tex.binDir, files, repoDir(fullName)) } catch { /* kpsewhich missing or not runnable: the status stays unknown */ }
    return { texFound: true, canInstall: tex.source === 'managed' && hasTlmgr(tex.binDir), packages: describePackages(files, missing) }
  })
  ipcMain.handle('tex:install-paper-packages', async (_, fullName: string) => {
    const bin = await managedBin()
    if (!bin) return { installed: [], unknown: [], error: 'Quillpass installs packages only into its own LaTeX' }
    const dir = repoDir(fullName)
    const missing = await missingFiles(bin, scanPackages(dir), dir)
    return ensureFiles(bin, missing, dir, (message) => win.webContents.send('tex:progress', { phase: 'packages', message }))
  })
  ipcMain.handle('tex:packages', async () => { const bin = await managedBin(); return bin ? listInstalled(bin) : null })
  ipcMain.handle('tex:package-action', async (_, name: string, action: 'uninstall' | 'reinstall') => {
    const bin = await managedBin()
    return bin ? packageAction(bin, name, action) : 'Quillpass manages packages only for its own TinyTeX'
  })
  ipcMain.handle('tex:install-template-packages', async () => {
    const bin = await managedBin()
    if (!bin) return { installed: [], unknown: [], error: 'Quillpass manages packages only for its own TinyTeX' }
    return installTemplatePackages(bin, (message) => win.webContents.send('tex:progress', { phase: 'packages', message }))
  })

  ipcMain.handle('tex:install', async () => {
    try {
      if (texDirs.length > 1 && !(await secureFolder(dirname(texDirs[0])))) throw new Error(`The folder for it, ${dirname(texDirs[0])}, belongs to another user of this computer, so Quillpass won't use it`)
      const status = await installManagedTex(texDirs[0], join(app.getPath('userData'), 'tex-download'),
        (p) => win.webContents.send('tex:progress', p))
      if (texDirs.length > 1) setTexFolder(texDirs[0])
      texDir = null
      // add what the templates need now, so the first compile of a new paper doesn't wait; a failure here (offline)
      // is not an install failure — the compile-time installer covers anything still missing
      if (status.binDir) {
        await installTemplatePackages(status.binDir, (message) => win.webContents.send('tex:progress', { phase: 'packages', message })).catch(() => {})
      }
      return status
    } catch (e) {
      win.webContents.send('tex:progress', { phase: 'error', message: (e as Error).message })
      throw e
    }
  })

  // ── Store / settings ────────────────────────────────────────────────────────

  ipcMain.handle('store:get-templates', () => ({
    custom: getCustomTemplates(),
    defaultKey: getDefaultTemplateKey()
  }))

  ipcMain.handle('store:add-template', (_, label: string, repoUrl: string) => {
    if (!parseRepoUrl(repoUrl)) throw new Error('BAD_REPO')
    return addCustomTemplate({ label, repoUrl })
  })

  ipcMain.handle('store:set-default-template', (_, key: string) => {
    setDefaultTemplateKey(key)
  })

  ipcMain.handle('store:get-onboarded', () => getOnboarded())
  ipcMain.handle('store:set-onboarded', (_, done: boolean) => setOnboarded(done))
  ipcMain.handle('store:get-preface-seen', () => getPrefaceSeen())
  ipcMain.handle('store:set-preface-seen', (_, done: boolean, fresh?: boolean) => setPrefaceSeen(done, fresh === true))
  ipcMain.handle('store:get-pull-all-on-startup', () => getPullAllOnStartup())
  ipcMain.handle('store:set-pull-all-on-startup', (_, on: boolean) => setPullAllOnStartup(!!on))
  ipcMain.handle('store:get-shortcuts', () => getShortcuts())
  ipcMain.handle('store:set-shortcuts', (_, overrides: Record<string, string>) => setShortcuts(overrides))
  ipcMain.handle('store:get-sync-selections', () => getSyncSelections())
  ipcMain.handle('store:set-sync-selections', (_, on: boolean) => setSyncSelections(on))
  ipcMain.handle('store:get-stale-limit', () => getStaleLimitMinutes())
  ipcMain.handle('store:set-stale-limit', (_, minutes: number) => setStaleLimitMinutes(minutes))
}
