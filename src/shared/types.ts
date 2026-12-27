export interface GitHubUser {
  login: string
  name: string | null
  avatar_url: string
}

export interface QuillpassRepo {
  id: number
  full_name: string
  name: string
  description: string | null
  topics: string[]
  updated_at: string
  private: boolean
  draft?: boolean            // local-only draft, not yet on GitHub
  example?: boolean          // the built-in example paper (local only, made-up history)
}

// Paper as displayed in the Project Picker (enriched from QuillpassRepo + local metadata)
export interface Paper {
  id: number
  full_name: string          // owner/repo
  title: string              // from repo description or name
  workflowStatus: WorkflowStatus
  lastEditedAt: string       // ISO timestamp
  lastSyncedAt: string | null
  collaborators: Collaborator[]
  draft?: boolean
  example?: boolean
  local?: boolean            // a copy exists on this computer (a draft always does)
  hidden?: boolean           // hidden from the list by the user
}

export type WorkflowStatus = 'in_revision' | 'awaiting_response' | 'submitted' | 'published'

export interface Collaborator {
  login: string
  avatar_url: string
  lastActiveAt?: string | null   // newest GitHub activity on the repo (approximate presence); null = none seen
}

export interface DeviceFlowStart {
  userCode: string
  verificationUri: string
}

export type AuthUpdate =
  | { status: 'success'; user: GitHubUser }
  | { status: 'error'; message: string }

export type AppScreen = 'login' | 'project-picker' | 'editor' | 'settings'

// Local metadata stored in userData (not in the git repo)
export interface LocalPaperMeta {
  full_name: string
  workflowStatus: WorkflowStatus
  lastSyncedAt: string | null
}

export interface FileTreeNode {
  name: string
  path: string          // relative to repo root, forward slashes
  type: 'file' | 'dir'
  children?: FileTreeNode[]
}

// A paper that exists only locally (userData/drafts/<owner>__<repo>) until its first push
// creates the GitHub repo. full_name is `<signed-in user>/<name>` and is unchanged by publishing.
export interface DraftMeta {
  full_name: string
  name: string
  description: string
  invitees: string[]        // invited on first push, not at draft time
  created_at: string
  repoCreated?: boolean     // GitHub repo exists but the first push hasn't finished — retry skips creation
}

// The latest remote commit a rejected push collided with.
export interface RemoteChange {
  author: string            // GitHub login when derivable from a noreply email, else the commit author name
  message: string
  at: string                // ISO timestamp
}

export type SyncCheck =
  | { status: 'not-cloned' }                       // never opened on this device — nothing local to compare
  | { status: 'ok'; behind: boolean; checkedAt: string }

export type PullResult =
  | { status: 'up-to-date' }
  | { status: 'updated'; from: string; to: string } // fast-forwarded or auto-merged; working tree refreshed. from/to: HEAD before and after, for "what changed"
  | { status: 'dirty' }                        // uncommitted local changes — nothing was touched
  | { status: 'conflict'; files: string[] }    // merge left in progress: conflict markers in the working tree
  | { status: 'unsupported'; files: string[] } // e.g. deleted on one side, or the paper has symbolic links — nothing was touched
  | { status: 'diverged'; files: string[] }    // Pull All only: the two sides edited the same lines — nothing was touched, open the paper and Pull to resolve

export interface SaveResult {
  rejected?: RemoteChange   // push refused (non-fast-forward); local commit is kept
  pushed: boolean           // false = nothing to commit
  published: boolean        // true = this save created the GitHub repo (first push of a draft)
  failedInvites: string[]
  savedLocally?: boolean    // the example paper: committed on this computer, there is no GitHub to push to
}

// LaTeX toolchain: Quillpass's own TinyTeX takes priority, otherwise whatever is on PATH.
export interface TexStatus {
  found: boolean
  source: 'managed' | 'system' | null
  distro: 'tinytex' | 'miktex' | 'texlive' | null
  binDir: string | null
}

export type TexProgress =
  | { phase: 'downloading'; percent: number | null }
  | { phase: 'extracting' }
  | { phase: 'packages'; message: string }   // adding the packages the templates use
  | { phase: 'error'; message: string }

// One error or warning parsed from a TeX log.
export interface TexMessage {
  severity: 'error' | 'warning'
  message: string
  file: string | null       // repo-relative path, e.g. "sections/intro.tex"; null if it couldn't be attributed
  line: number | null
  context?: string          // the source text TeX echoed for that line
  kind?: 'package'          // a LaTeX package that couldn't be found or installed (offers "Retry install")
}

export interface CompileResult {
  ok: boolean               // a fresh PDF exists and there are no errors
  hasPdf: boolean           // a PDF exists even if there were errors (TeX still produces one)
  messages: TexMessage[]
  timedOut: boolean
  seconds: number
}

// One line of "Recent activity" on My Papers: someone saved something to a paper.
export interface ActivityItem { paper: string; login: string; message: string; at: string }

// A box on a typeset page (bp = 1/72 in, from the page's top-left): where a changed source line landed
export interface PageMark { page: number; rect: { x: number; y: number; w: number; h: number } }
