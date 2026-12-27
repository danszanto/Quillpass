// The names Quillpass stores in a paper and on GitHub. GitPaper (up to 0.17) used the OLD_ ones. Quillpass reads both
// and writes only the new ones, and Save & push moves a paper's old ones across (src/main/migrate.ts). The old names
// stay readable for as long as a collaborator might still be on GitPaper, so a paper they touch keeps working.
export const DATA_DIR = '.quillpass'          // comment events: DATA_DIR/comments/<thread>/<event>.json
export const OLD_DATA_DIR = '.gitpaper'
export const STATUS_FILE = '.quillpass.json'  // the shared workflow status
export const OLD_STATUS_FILE = '.gitpaper.json'
export const TOPIC = 'quillpass'              // the GitHub topic that puts a repo in the paper list
export const OLD_TOPIC = 'gitpaper'           // still added to papers, so a collaborator on GitPaper keeps seeing them
export const VERSION_PREFIX = 'qp/'           // named versions are annotated tags qp/<slug>
export const OLD_VERSION_PREFIX = 'gp/'

// The app's own files in a paper (comments and the status file, old and new): not paper content, never compiled,
// diffed, listed or restored.
export const isAppData = (path: string): boolean => /^\.(quillpass|gitpaper)(\/|\.json$)/.test(path)
// Top-level folders no one may create, rename into or edit by hand.
export const isReservedDir = (name: string): boolean => name === DATA_DIR || name === OLD_DATA_DIR
