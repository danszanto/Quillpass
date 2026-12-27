import { Octokit } from '@octokit/rest'
import { getStoredToken } from './auth'
import type { QuillpassRepo, Collaborator, WorkflowStatus, ActivityItem } from '../shared/types'
import { pingBody } from '../shared/ping'
import { isUserName } from '../shared/paths'
import { isExample } from '../shared/example'
import { OLD_STATUS_FILE, OLD_TOPIC, STATUS_FILE, TOPIC } from '../shared/names'

// ponytail: GitPaper's topic is still added so collaborators on GitPaper see the paper; drop it once nobody is on GitPaper
const PAPER_TOPICS = [TOPIC, OLD_TOPIC]

function octokit(): Octokit {
  const token = getStoredToken()
  if (!token) throw new Error('Not authenticated')
  return new Octokit({ auth: token })
}

// ── Repo listing ──────────────────────────────────────────────────────────────

// Lists via repos.listForAuthenticatedUser + client-side topic filter rather than
// the Search API — Search is index-backed and can lag several seconds to a minute
// behind a repo just being created/tagged, which made freshly created papers appear
// to not show up at all.
export async function listQuillpassRepos(): Promise<QuillpassRepo[]> {
  const ok = octokit()
  // Every page (up to 1,000 repos): the topic filter is applied here, so a paper must not be missed just because
  // it isn't among the first 100 repos you touched.
  const all: QuillpassRepo[] = []
  let pages = 0
  for await (const page of ok.paginate.iterator(ok.repos.listForAuthenticatedUser, { affiliation: 'owner,collaborator', per_page: 100, sort: 'updated' })) {
    all.push(...(page.data as unknown as QuillpassRepo[]))
    if (++pages >= 10) break
  }
  return all.filter((r) => (r.topics?.includes(TOPIC) || r.topics?.includes(OLD_TOPIC)) && !isExample(r.full_name))
}

// Adds the paper topics to a repo so it shows up in the paper list: Quillpass's, and GitPaper's so a collaborator still
// on GitPaper sees it too. Needs admin access; false if that isn't allowed.
export async function tagAsQuillpass(owner: string, repo: string): Promise<boolean> {
  const ok = octokit()
  try {
    const { data } = await ok.repos.getAllTopics({ owner, repo })
    const missing = PAPER_TOPICS.filter((t) => !data.names.includes(t))
    if (missing.length) await ok.repos.replaceAllTopics({ owner, repo, names: [...data.names, ...missing] })
    return true
  } catch {
    return false
  }
}

// Is owner/repo a paper (it carries a paper topic)? The main process checks this before anything the window asks for that
// changes a repo: Save & push, a named version, a ping, an invitation, the status, deleting it (security audit #6, #30).
// The exception is adding an existing repo, which gives it the topic: that one is checked for a main.tex instead.
// "No" only when GitHub says so; no answer (offline, signed out) is an error of its own.
export async function isPaperRepo(owner: string, repo: string): Promise<boolean> {
  try {
    const { data } = await octokit().repos.getAllTopics({ owner, repo })
    return data.names.some((t) => PAPER_TOPICS.includes(t))
  } catch (e) {
    if ([403, 404].includes((e as { status?: number }).status ?? 0)) return false
    throw e
  }
}

// ── Repo creation ─────────────────────────────────────────────────────────────

// Creates an empty, private (no README) repo. Content arrives via the first push of a local draft, so there is nothing to
// seed here; its topics come right after (publishDraft).
export async function createEmptyRepo(name: string, description: string): Promise<void> {
  const ok = octokit()
  await ok.repos.createForAuthenticatedUser({ name, description, private: true, auto_init: false })
}

// ── Repo deletion ─────────────────────────────────────────────────────────────

export async function deleteRepo(owner: string, repo: string): Promise<void> {
  await octokit().repos.delete({ owner, repo })
}

// ── Collaborators ─────────────────────────────────────────────────────────────

// GitHub display names ("Daniel Szanto" for danszanto), for showing people; the paper itself only ever stores usernames.
// Each person is looked up once per run of the app (so a changed name shows after a restart); '' = they have none.
// A failed lookup (offline) is not remembered, so it is tried again next time.
const names = new Map<string, string>()
export async function displayNames(logins: string[]): Promise<Record<string, string>> {
  const todo = [...new Set(logins.map((l) => l.toLowerCase()))].filter((l) => !names.has(l) && /^[a-z\d](?:[a-z\d-]{0,38})$/.test(l)).slice(0, 50)
  const ok = todo.length ? octokit() : null
  await Promise.all(todo.map(async (login) => {
    try { names.set(login, (await ok!.users.getByUsername({ username: login })).data.name?.trim() ?? '') }
    catch (e) { if ((e as { status?: number }).status === 404) names.set(login, '') }
  }))
  const out: Record<string, string> = {}
  for (const l of logins) { const n = names.get(l.toLowerCase()); if (n) out[l] = n }
  return out
}

export async function listCollaborators(owner: string, repo: string): Promise<Collaborator[]> {
  const { data } = await octokit().repos.listCollaborators({ owner, repo, per_page: 100 })
  return data.map((c) => ({ login: c.login, avatar_url: c.avatar_url }))
}

export async function inviteCollaborator(owner: string, repo: string, username: string): Promise<void> {
  if (!isUserName(username)) throw Object.assign(new Error('Not a GitHub username'), { status: 404 })
  await octokit().repos.addCollaborator({ owner, repo, username })
}

// ── Workflow status (git-tracked metadata) ────────────────────────────────────

// Status lives in this file at the repo root so every collaborator sees and can change it.
// It's read and written through the contents API, so it works without a local clone; a cloned
// copy catches up on the next pull.
// GitPaper's file (OLD_STATUS_FILE) is still read: Quillpass deletes it whenever it writes the status, so if it is
// there, it is the newer one (written by a collaborator still on GitPaper, or not yet moved by a Save & push).
export const WORKFLOW_FILE = STATUS_FILE
export const STATUSES: WorkflowStatus[] = ['in_revision', 'awaiting_response', 'submitted', 'published']
export const workflowFileText = (status: WorkflowStatus): string =>
  JSON.stringify({ workflowStatus: status }, null, 2) + '\n'

async function getWorkflowFile(owner: string, repo: string, path = WORKFLOW_FILE): Promise<{ sha: string; status: WorkflowStatus | null } | null> {
  try {
    const { data } = await octokit().repos.getContent({ owner, repo, path })
    if (Array.isArray(data) || data.type !== 'file') return null
    let status: WorkflowStatus | null = null
    try {
      const parsed = JSON.parse(Buffer.from(data.content, 'base64').toString('utf8')) as { workflowStatus?: WorkflowStatus }
      if (parsed.workflowStatus && STATUSES.includes(parsed.workflowStatus)) status = parsed.workflowStatus
    } catch { /* malformed file — treated as no status */ }
    return { sha: data.sha, status }
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null
    throw e
  }
}

// null = the repo has no (valid) status file yet
export async function readWorkflowStatus(owner: string, repo: string): Promise<WorkflowStatus | null> {
  return (await getWorkflowFile(owner, repo, OLD_STATUS_FILE))?.status ?? (await getWorkflowFile(owner, repo))?.status ?? null
}

// One commit to the default branch; skipped if the status is already what's asked for. GitPaper's old file, if there,
// is deleted in a second commit, so it can't shadow the new one.
export async function writeWorkflowStatus(owner: string, repo: string, status: WorkflowStatus): Promise<void> {
  const old = await getWorkflowFile(owner, repo, OLD_STATUS_FILE)
  const existing = await getWorkflowFile(owner, repo)
  if (!old && existing?.status === status) return
  if (existing?.status !== status) {
    await octokit().repos.createOrUpdateFileContents({
      owner, repo, path: WORKFLOW_FILE, sha: existing?.sha,
      message: `Set status: ${status}`,
      content: Buffer.from(workflowFileText(status)).toString('base64')
    })
  }
  if (old) await octokit().repos.deleteFile({ owner, repo, path: OLD_STATUS_FILE, sha: old.sha, message: `Move the status to ${STATUS_FILE}` })
}

// The newest commits across some papers (the most recently updated ones are passed in), for "Recent activity" on My Papers.
// Merge commits are noise and left out; a paper that can't be read is simply skipped. ponytail: 6 commits from at most 8 papers.
export async function recentCommits(papers: string[]): Promise<ActivityItem[]> {
  const ok = octokit()
  const lists = await Promise.allSettled(papers.slice(0, 8).map(async (full) => {
    const [owner, repo] = full.split('/')
    const { data } = await ok.repos.listCommits({ owner, repo, per_page: 6 })
    return data.map((c) => ({ paper: full, login: c.author?.login ?? c.commit.author?.name ?? 'someone', message: (c.commit.message ?? '').split('\n')[0], at: c.commit.author?.date ?? '' }))
  }))
  return lists.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .filter((i) => i.at && !/^Merge /.test(i.message))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 14)
}

// ── Presence & ping ───────────────────────────────────────────────────────────

// GitHub has no online presence API, so "active" is approximated from the repo events feed
// (newest first). The feed can lag by minutes, so treat it as "recently active", not "online".
export async function listRecentActivity(owner: string, repo: string): Promise<Record<string, string>> {
  const { data } = await octokit().activity.listRepoEvents({ owner, repo, per_page: 100 })
  const latest: Record<string, string> = {}
  for (const e of data) {
    if (e.actor?.login && e.created_at && !latest[e.actor.login]) latest[e.actor.login] = e.created_at
  }
  return latest
}

// A ping is an @mention in a comment on the repo's latest commit, so GitHub's own notification (email / mobile)
// fires — no notification backend, no Issues needed, and nothing piles up in the issue list.
export async function pingCollaborator(owner: string, repo: string, username: string, from: string, message?: string): Promise<void> {
  const ok = octokit()
  const { data: info } = await ok.repos.get({ owner, repo })
  const { data: head } = await ok.repos.getCommit({ owner, repo, ref: info.default_branch })
  await ok.repos.createCommitComment({
    owner, repo, commit_sha: head.sha,
    body: pingBody(username, from, message)
  })
}

// ── Repo validation ───────────────────────────────────────────────────────────

export async function repoExists(owner: string, repo: string): Promise<boolean> {
  try {
    await octokit().repos.get({ owner, repo })
    return true
  } catch {
    return false
  }
}

// Check whether a repo follows the Quillpass format (has main.tex at root)
export async function isQuillpassRepo(owner: string, repo: string): Promise<boolean> {
  try {
    await octokit().repos.getContent({ owner, repo, path: 'main.tex' })
    return true
  } catch {
    return false
  }
}
