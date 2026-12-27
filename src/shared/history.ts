// Shapes shared by the main process (which reads git) and the History / blame UI.

export interface CommitInfo {
  oid: string
  message: string          // first line
  login: string            // GitHub login (from the commit's noreply email) or the author's name
  name: string
  date: string             // ISO
  parents: string[]
}

// status 'renamed': `from` is the old path (the content may also have been edited: add/del count that)
export interface ChangedFile { path: string; status: 'added' | 'modified' | 'deleted' | 'renamed'; from?: string; add: number; del: number; binary: boolean }

export interface BlameResult {
  lines: string[]                                  // per line: a commit oid, or "uncommitted"
  commits: Record<string, CommitInfo>              // the commits that appear in `lines`
}
