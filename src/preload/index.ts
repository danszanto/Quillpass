import { contextBridge, ipcRenderer } from 'electron'
import type { Version } from '../shared/versions'
import type { PaperPackage } from '../shared/packagelist'
import type { Anchor, EventKind, Thread } from '../shared/comments'
import type { UpdateCheck, UpdateStatus } from '../main/updater'
import type { BlameResult, ChangedFile, CommitInfo } from '../shared/history'
import type { PageMark } from '../shared/types'
import type { FiguresInfo, ReferencesInfo, SearchResult, TableInfo, EquationEntry } from '../shared/tools'
import type { TodoItem } from '../shared/todos'
import type { SearchOptions } from '../shared/search'
import type { ActivityItem, AuthUpdate, Collaborator, CompileResult, DeviceFlowStart, FileTreeNode, GitHubUser, DraftMeta, QuillpassRepo, PullResult, SaveResult, SyncCheck, TexProgress, TexStatus, WorkflowStatus } from '../shared/types'

const api = {
  auth: {
    status: (): Promise<'connected' | 'expired' | 'offline' | 'signed-out'> =>
      ipcRenderer.invoke('auth:status'),
    check: (): Promise<{ authenticated: false } | { authenticated: true; user: GitHubUser }> =>
      ipcRenderer.invoke('auth:check'),
    startDeviceFlow: (): Promise<DeviceFlowStart> =>
      ipcRenderer.invoke('auth:start-device-flow'),
    weakStorage: (): Promise<boolean> =>
      ipcRenderer.invoke('auth:weak-storage'),
    cancel: (): Promise<void> =>
      ipcRenderer.invoke('auth:cancel'),
    signOut: (): Promise<void> =>
      ipcRenderer.invoke('auth:sign-out'),
    onUpdate: (cb: (update: AuthUpdate) => void): void => {
      ipcRenderer.on('auth:update', (_, data) => cb(data))
    },
    offUpdate: (): void => {
      ipcRenderer.removeAllListeners('auth:update')
    }
  },

  papers: {
    pullAll: (): Promise<{ fullName: string; status: string; commits?: number; error?: string }[]> =>
      ipcRenderer.invoke('papers:pull-all'),
    list: (username: string): Promise<(QuillpassRepo & { meta: { workflowStatus: WorkflowStatus; lastSyncedAt: string | null }; local: boolean; hidden: boolean })[]> =>
      ipcRenderer.invoke('papers:list', username),
    create: (opts: {
      name: string
      description: string
      templateKey: string
      templateRepoUrl?: string
      invitees: string[]
    }): Promise<DraftMeta> =>
      ipcRenderer.invoke('papers:create', opts),
    addExisting: (fullName: string): Promise<{ full_name: string; tagged: boolean } | null> =>
      ipcRenderer.invoke('papers:add-existing', fullName),
    remove: (fullName: string): Promise<void> =>
      ipcRenderer.invoke('papers:remove', fullName),
    localState: (fullName: string): Promise<{ draft: boolean; changed: number; unpushed: boolean }> =>
      ipcRenderer.invoke('papers:local-state', fullName),
    download: (fullName: string): Promise<void> =>
      ipcRenderer.invoke('papers:download', fullName),
    hide: (fullName: string): Promise<void> =>
      ipcRenderer.invoke('papers:hide', fullName),
    unhide: (fullName: string): Promise<void> =>
      ipcRenderer.invoke('papers:unhide', fullName),
    delete: (fullName: string): Promise<boolean> =>
      ipcRenderer.invoke('papers:delete', fullName),
    checkRepoName: (owner: string, name: string): Promise<boolean> =>
      ipcRenderer.invoke('papers:check-repo-name', owner, name),
    ensureExample: (): Promise<boolean> => ipcRenderer.invoke('papers:ensure-example'),
    addExample: (): Promise<boolean> => ipcRenderer.invoke('papers:add-example'),
    activity: (fullNames: string[]): Promise<ActivityItem[]> =>
      ipcRenderer.invoke('papers:activity', fullNames),
    getWorkflow: (fullName: string): Promise<WorkflowStatus> =>
      ipcRenderer.invoke('papers:get-workflow', fullName),
    setWorkflow: (fullName: string, status: WorkflowStatus): Promise<void> =>
      ipcRenderer.invoke('papers:set-workflow', fullName, status),
    refreshWorkflows: (fullNames: string[]): Promise<Record<string, WorkflowStatus>> =>
      ipcRenderer.invoke('papers:refresh-workflows', fullNames),
    listCollaborators: (fullName: string): Promise<Collaborator[]> =>
      ipcRenderer.invoke('papers:list-collaborators', fullName),
    checkSync: (fullName: string): Promise<SyncCheck> =>
      ipcRenderer.invoke('papers:check-sync', fullName),
    presence: (fullName: string): Promise<Collaborator[]> =>
      ipcRenderer.invoke('papers:presence', fullName),
    ping: (fullName: string, username: string, message?: string): Promise<void> =>
      ipcRenderer.invoke('papers:ping', fullName, username, message),
    inviteCollaborator: (fullName: string, username: string): Promise<boolean> =>
      ipcRenderer.invoke('papers:invite-collaborator', fullName, username)
  },

  people: {
    names: (logins: string[]): Promise<Record<string, string>> => ipcRenderer.invoke('people:names', logins)
  },

  editor: {
    open: (fullName: string): Promise<{ tree: FileTreeNode[]; draft: boolean; example?: boolean; invitees?: string[] }> =>
      ipcRenderer.invoke('editor:open', fullName),
    readFile: (fullName: string, relPath: string): Promise<string> =>
      ipcRenderer.invoke('editor:read-file', fullName, relPath),
    readBinary: (fullName: string, relPath: string): Promise<{ size: number; data: Uint8Array | null }> =>
      ipcRenderer.invoke('editor:read-binary', fullName, relPath),
    writeFile: (fullName: string, relPath: string, content: string): Promise<void> =>
      ipcRenderer.invoke('editor:write-file', fullName, relPath, content),
    save: (fullName: string, message: string): Promise<SaveResult> =>
      ipcRenderer.invoke('editor:save', fullName, message),
    pull: (fullName: string): Promise<PullResult> =>
      ipcRenderer.invoke('editor:pull', fullName),
    createFile: (fullName: string, name: string): Promise<string> =>
      ipcRenderer.invoke('editor:create-file', fullName, name),
    createFolder: (fullName: string, name: string): Promise<string> =>
      ipcRenderer.invoke('editor:create-folder', fullName, name),
    rename: (fullName: string, from: string, to: string): Promise<{ to: string; movedThreads: number; skippedThreads: number }> =>
      ipcRenderer.invoke('editor:rename', fullName, from, to),
    addFigure: (fullName: string, name: string, data: Uint8Array): Promise<string> =>
      ipcRenderer.invoke('editor:add-figure', fullName, name, data),
    addFiles: (fullName: string, dir?: string): Promise<{ added: string[]; skipped: string[] }> =>
      ipcRenderer.invoke('editor:add-files', fullName, dir),
    clipboardHasImage: (): Promise<boolean> => ipcRenderer.invoke('editor:clipboard-has-image'),
    pasteImage: (fullName: string, path: string): Promise<string> => ipcRenderer.invoke('editor:paste-image', fullName, path),
    replaceImage: (fullName: string, path: string): Promise<string> => ipcRenderer.invoke('editor:replace-image', fullName, path),
    duplicate: (fullName: string, relPath: string): Promise<string> =>
      ipcRenderer.invoke('editor:duplicate', fullName, relPath),
    deletePath: (fullName: string, relPath: string): Promise<void> =>
      ipcRenderer.invoke('editor:delete', fullName, relPath),
    changes: (fullName: string): Promise<{ changed: number; unpushed: boolean }> =>
      ipcRenderer.invoke('editor:changes', fullName),
    openFolder: (fullName: string): Promise<void> =>
      ipcRenderer.invoke('editor:open-folder', fullName),
    mergeState: (fullName: string): Promise<string[] | null> =>
      ipcRenderer.invoke('editor:merge-state', fullName),
    finishMerge: (fullName: string): Promise<{ from: string; to: string }> =>
      ipcRenderer.invoke('editor:finish-merge', fullName),
    abortMerge: (fullName: string): Promise<void> =>
      ipcRenderer.invoke('editor:abort-merge', fullName)
  },

  compile: {
    run: (fullName: string, file?: string): Promise<CompileResult> =>
      ipcRenderer.invoke('compile:run', fullName, file),
    trust: (fullName: string): Promise<void> => ipcRenderer.invoke('compile:trust', fullName),
    setMain: (fullName: string, file: string): Promise<string> =>
      ipcRenderer.invoke('compile:set-main', fullName, file),
    readPdf: (fullName: string, figure?: boolean): Promise<Uint8Array | null> =>
      ipcRenderer.invoke('compile:read-pdf', fullName, figure),
    figure: (fullName: string, figurePath: string): Promise<CompileResult> =>
      ipcRenderer.invoke('compile:figure', fullName, figurePath),
    figureThumb: (fullName: string, figurePath: string): Promise<{ pdf: Uint8Array | null; error: string | null }> =>
      ipcRenderer.invoke('compile:figure-thumb', fullName, figurePath),
    equationThumbs: (fullName: string, bodies: string[]): Promise<{ pdf: Uint8Array | null; error: string | null }> =>
      ipcRenderer.invoke('compile:equation-thumbs', fullName, bodies),
    openPdf: (fullName: string): Promise<void> =>
      ipcRenderer.invoke('compile:open-pdf', fullName),
    onStatus: (cb: (text: string) => void): void => {
      ipcRenderer.on('compile:status', (_, text) => cb(text))
    },
    offStatus: (): void => {
      ipcRenderer.removeAllListeners('compile:status')
    }
  },

  tools: {
    search: (fullName: string, query: string, options: SearchOptions): Promise<SearchResult> => ipcRenderer.invoke('tools:search', fullName, query, options),
    replace: (fullName: string, query: string, replacement: string, options: SearchOptions): Promise<{ files: number; replacements: number }> =>
      ipcRenderer.invoke('tools:replace', fullName, query, replacement, options),
    references: (fullName: string): Promise<ReferencesInfo> => ipcRenderer.invoke('tools:references', fullName),
    figures: (fullName: string): Promise<FiguresInfo> => ipcRenderer.invoke('tools:figures', fullName),
    tables: (fullName: string): Promise<TableInfo[]> => ipcRenderer.invoke('tools:tables', fullName),
    equations: (fullName: string): Promise<EquationEntry[]> => ipcRenderer.invoke('tools:equations', fullName),
    todos: (fullName: string): Promise<(TodoItem & { path: string })[]> => ipcRenderer.invoke('tools:todos', fullName),
    removeReference: (fullName: string, file: string, key: string): Promise<void> => ipcRenderer.invoke('tools:remove-reference', fullName, file, key),
    addReference: (fullName: string, input: string): Promise<{ file: string; keys: string[] }> => ipcRenderer.invoke('tools:add-reference', fullName, input)
  },

  history: {
    commits: (fullName: string): Promise<CommitInfo[]> => ipcRenderer.invoke('history:commits', fullName),
    between: (fullName: string, from: string, to: string): Promise<CommitInfo[]> => ipcRenderer.invoke('history:between', fullName, from, to),
    files: (fullName: string, from: string | null, to: string): Promise<ChangedFile[]> => ipcRenderer.invoke('history:files', fullName, from, to),
    file: (fullName: string, from: string | null, to: string, path: string, fromPath?: string): Promise<{ original: string; modified: string; binary: boolean }> =>
      ipcRenderer.invoke('history:file', fullName, from, to, path, fromPath),
    blame: (fullName: string, path: string): Promise<BlameResult> => ipcRenderer.invoke('history:blame', fullName, path),
    blameAt: (fullName: string, path: string, oid: string): Promise<BlameResult> => ipcRenderer.invoke('history:blame-at', fullName, path, oid),
    workingFiles: (fullName: string, from?: string | null): Promise<ChangedFile[]> => ipcRenderer.invoke('history:working-files', fullName, from),
    workingFile: (fullName: string, path: string, fromPath?: string, from?: string | null): Promise<{ original: string; modified: string; binary: boolean }> =>
      ipcRenderer.invoke('history:working-file', fullName, path, fromPath, from),
    restore: (fullName: string, oid: string, label: string): Promise<boolean> => ipcRenderer.invoke('history:restore', fullName, oid, label),
    revisionPdf: (fullName: string, rev: string): Promise<{ pdf: Uint8Array | null; messages: string[] }> => ipcRenderer.invoke('history:revision-pdf', fullName, rev),
    diffMarks: (fullName: string, from: string, to: string): Promise<{ older: PageMark[]; newer: PageMark[] }> => ipcRenderer.invoke('history:diff-marks', fullName, from, to)
  },

  versions: {
    list: (fullName: string): Promise<Version[]> => ipcRenderer.invoke('versions:list', fullName),
    create: (fullName: string, label: string): Promise<Version> => ipcRenderer.invoke('versions:create', fullName, label),
    remove: (fullName: string, name: string): Promise<void> => ipcRenderer.invoke('versions:remove', fullName, name)
  },

  diagnostics: {
    info: (login: string | null): Promise<string> => ipcRenderer.invoke('diag:info', login),
    openLog: (): Promise<void> => ipcRenderer.invoke('diag:open-log')
  },

  updates: {
    onStatus: (cb: (s: UpdateStatus) => void): void => {
      ipcRenderer.removeAllListeners('update:status')
      ipcRenderer.on('update:status', (_, s) => cb(s))
    },
    download: (): Promise<void> => ipcRenderer.invoke('update:download'),
    install: (): Promise<void> => ipcRenderer.invoke('update:install'),
    version: (): Promise<string> => ipcRenderer.invoke('update:version'),
    byStore: (): Promise<boolean> => ipcRenderer.invoke('update:by-store'),
    check: (): Promise<UpdateCheck> => ipcRenderer.invoke('update:check')
  },

  comments: {
    list: (fullName: string): Promise<Thread[]> =>
      ipcRenderer.invoke('comments:list', fullName),
    add: (fullName: string, input: { kind: EventKind; thread?: string; target?: string; body?: string; anchor?: Anchor }): Promise<Thread[]> =>
      ipcRenderer.invoke('comments:add', fullName, input)
  },

  synctex: {
    forward: (fullName: string, file: string, line: number): Promise<{ page: number; rects: { x: number; y: number; w: number; h: number }[] } | null> =>
      ipcRenderer.invoke('synctex:forward', fullName, file, line),
    reverse: (fullName: string, page: number, x: number, y: number): Promise<{ file: string; line: number } | null> =>
      ipcRenderer.invoke('synctex:reverse', fullName, page, x, y)
  },

  tex: {
    status: (): Promise<TexStatus> =>
      ipcRenderer.invoke('tex:status'),
    paperPackages: (fullName: string): Promise<{ texFound: boolean; canInstall: boolean; packages: PaperPackage[] }> =>
      ipcRenderer.invoke('tex:paper-packages', fullName),
    installPaperPackages: (fullName: string): Promise<{ installed: string[]; unknown: string[]; error?: string; offline?: boolean }> =>
      ipcRenderer.invoke('tex:install-paper-packages', fullName),
    install: (): Promise<TexStatus> =>
      ipcRenderer.invoke('tex:install'),
    packages: (): Promise<{ name: string; description: string; core: boolean }[] | null> =>
      ipcRenderer.invoke('tex:packages'),
    packageAction: (name: string, action: 'uninstall' | 'reinstall'): Promise<string | null> =>
      ipcRenderer.invoke('tex:package-action', name, action),
    installTemplatePackages: (): Promise<{ installed: string[]; unknown: string[]; error?: string }> =>
      ipcRenderer.invoke('tex:install-template-packages'),
    onProgress: (cb: (p: TexProgress) => void): void => {
      ipcRenderer.on('tex:progress', (_, p) => cb(p))
    },
    offProgress: (): void => {
      ipcRenderer.removeAllListeners('tex:progress')
    }
  },

  store: {
    getTemplates: (): Promise<{ custom: { key: string; label: string; repoUrl: string }[]; defaultKey: string }> =>
      ipcRenderer.invoke('store:get-templates'),
    addTemplate: (label: string, repoUrl: string): Promise<{ key: string; label: string; repoUrl: string }> =>
      ipcRenderer.invoke('store:add-template', label, repoUrl),
    setDefaultTemplate: (key: string): Promise<void> =>
      ipcRenderer.invoke('store:set-default-template', key),
    getOnboarded: (): Promise<boolean> =>
      ipcRenderer.invoke('store:get-onboarded'),
    setOnboarded: (done: boolean): Promise<void> =>
      ipcRenderer.invoke('store:set-onboarded', done),
    getPrefaceSeen: (): Promise<boolean> => ipcRenderer.invoke('store:get-preface-seen'),
    setPrefaceSeen: (done: boolean, fresh?: boolean): Promise<void> => ipcRenderer.invoke('store:set-preface-seen', done, fresh),
    getPullAllOnStartup: (): Promise<boolean> =>
      ipcRenderer.invoke('store:get-pull-all-on-startup'),
    setPullAllOnStartup: (on: boolean): Promise<void> =>
      ipcRenderer.invoke('store:set-pull-all-on-startup', on),
    getShortcuts: (): Promise<Record<string, string>> => ipcRenderer.invoke('store:get-shortcuts'),
    setShortcuts: (overrides: Record<string, string>): Promise<void> => ipcRenderer.invoke('store:set-shortcuts', overrides),
    getSyncSelections: (): Promise<boolean> =>
      ipcRenderer.invoke('store:get-sync-selections'),
    setSyncSelections: (on: boolean): Promise<void> =>
      ipcRenderer.invoke('store:set-sync-selections', on),
    getStaleLimitMinutes: (): Promise<number> =>
      ipcRenderer.invoke('store:get-stale-limit'),
    setStaleLimitMinutes: (minutes: number): Promise<void> =>
      ipcRenderer.invoke('store:set-stale-limit', minutes)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
