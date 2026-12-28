import React, { useEffect, useRef, useState } from 'react'
import { useTheme } from '../theme'
import { EDITOR_FONT } from '../fonts'
import { plainText } from '../../../shared/markdown'
import { EXAMPLE_FULL_NAME } from '../../../shared/example'
import MonacoEditor from '@monaco-editor/react'
import type { OnMount } from '@monaco-editor/react'
import ConflictResolver from './ConflictResolver'
import CollaboratorBar from './CollaboratorBar'
import ConfirmDialog from './ConfirmDialog'
import StatusPill from './StatusPill'
import PaperPackages from './PaperPackages'
import HistoryBar from './HistoryBar'
import ThemeToggle from './ThemeToggle'
import type { WorkflowStatus } from '../../../shared/types'
import HistoryPane from './HistoryPane'
import DiffPane, { WORKING } from './DiffPane'
import type { DiffSpec } from './DiffPane'
import { useHistoryData } from '../historyData'
import { OutlinePanel, RefsPanel, SearchPanel } from './SidePanels'
import { BLAME_COLORS, blameColor } from './authorColors'
import { buildIndex } from '../latexIndex'
import { bibliographyKind, useBibtex } from '../../../shared/bibtools'
import { setProjectIndex, suggestLabelsOf } from '../latexCompletion'
import { grammarEnabled, misspelled, onSpellSettingsChange, spellEnabled } from '../spellcheck'
import { GRAMMAR_SOURCE, SPELL_SOURCE } from '../spellActions'
import { grammarIssues } from '../../../shared/grammar'
import { spellWords } from '../../../shared/spell'
import { wordCount } from '../../../shared/wordcount'
import { newForMe } from '../../../shared/mentions'
import { movedPath, moveTarget } from '../../../shared/paths'
import { closeTab, openTab, pruneTabs, readTabs, renameTabs, tabLabels } from '../../../shared/tabs'
import { packagePattern, usagePattern } from '../../../shared/texlog'
import { nameOf, useNames } from '../names'
import { FIGURE_DIR, IMAGE_EXT, addPackage, figureBlock, figureGrid, figureName, figureSnippet, fileKind, SUBFIG_OPTIONS, hasBooktabs, subfigurePackage, isFigureFile, isTableFile, looksBinary, missingGraphics, tableGrid } from '../../../shared/figures'
import NewTableDialog from './NewTableDialog'
import type { NewTable } from './NewTableDialog'
import NewFigureDialog from './NewFigureDialog'
import type { NewFigure } from './NewFigureDialog'
import type { FileKind, SubfigurePackage } from '../../../shared/figures'
import FileViewer from './FileViewer'
import { FiguresPanel } from './FiguresPanel'
import { TablesPanel } from './TablesPanel'
import { EquationsPanel } from './EquationsPanel'
import { TodosPanel } from './TodosPanel'

// The left sidebar's panels, in the icon strip on its far left (VS Code's activity bar): id, label, icon path (16 × 16).
const SIDE_PANELS = [
  ['files', 'Files', 'M4 1.5h5l3 3v10H4z M9 1.5v3h3'],
  ['outline', 'Outline', 'M2 3.5h2 M6 3.5h8 M4 8h2 M8 8h6 M4 12.5h2 M8 12.5h6'],
  ['search', 'Search', 'M7 2.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9z M10.3 10.3l3.7 3.7'],
  ['refs', 'Refs', 'M3 2.5h7.5a1.5 1.5 0 0 1 1.5 1.5v10H4.5A1.5 1.5 0 0 1 3 12.5z M3 12.5a1.5 1.5 0 0 1 1.5-1.5H12 M6 5.5h3.5'],
  ['figures', 'Figures', 'M1.5 3h13v10h-13z M1.5 11l4-4 3 3 2-2 4 4 M10.5 6.2a.9.9 0 1 1 0 .1'],
  ['tables', 'Tables', 'M1.5 3h13v10h-13z M1.5 6.3h13 M1.5 9.6h13 M6 3v10 M10.3 3v10'],
  ['equations', 'Equations', 'M12.5 3h-9l5 5-5 5h9'],
  ['todos', 'To-dos', 'M1.5 4l1.3 1.3L5.3 2.8 M7.5 4h7 M1.5 9l1.3 1.3L5.3 7.8 M7.5 9h7 M2 13.5h3 M7.5 13.5h7']
] as const
type SideId = (typeof SIDE_PANELS)[number][0]
const SIDE_STRIP = 52, SIDE_MIN = 220, SIDE_MAX = 560, SIDE_DEFAULT = 312
import type { BlameResult } from '../../../shared/history'
import PdfPreview from './PdfPreview'
import EquationDialog from './EquationDialog'
import { mathAt } from '../../../shared/latex'
import CommentsPanel from './CommentsPanel'
import type { PdfMarker, PdfSelection, SyncTarget } from './PdfPreview'
import { locate } from '../../../shared/textmap'
import { currentAnchor } from '../../../shared/comments'
import type { Anchor, EventKind, Thread } from '../../../shared/comments'
import type { CompileResult, FileTreeNode } from '../../../shared/types'
import { BackIcon, backButtonLayout } from './BackIcon'
import { isShortcut, keyFor, keyHint, useShortcutKeys } from '../shortcutKeys'
// Editor commands that can have a shortcut (Settings → Keyboard shortcuts): the shortcut's id, and the editor actions it
// runs, the first that applies where the cursor is (an equation is modified when the cursor is in one, else inserted).
const EDITOR_SHORTCUTS: [string, string[]][] = [
  ['editor.addComment', ['gp.addComment']], ['editor.insertEquation', ['gp.modifyEquation', 'gp.insertEquation']], ['editor.newFigure', ['gp.newFigure']],
  ['editor.newTable', ['gp.newTable']], ['editor.figureRef', ['gp.insertFigureRef']], ['editor.equationRef', ['gp.insertEquationRef']]
]

interface Props {
  fullName: string
  login: string
  guest?: boolean          // the example paper without signing in: back goes to the sign-in screen
  onBack: () => void
  onSettings: () => void
}

const COMMENT_CSS = `
.gp-comment-text { background: rgba(232,168,58,.22); border-bottom: 1px dotted #e8a83a; }
.gp-comment-line { background: rgba(232,168,58,.10); }
.gp-comment-glyph { background: radial-gradient(circle, #e8a83a 0, #e8a83a 3px, transparent 3.5px) center / 100% 100% no-repeat; }
`
if (typeof document !== 'undefined' && !document.getElementById('gp-comment-css')) {
  const style = document.createElement('style')
  style.id = 'gp-comment-css'
  style.textContent = COMMENT_CSS
  document.head.appendChild(style)
}

// small per-device UI preferences (preview shown / width); a failure just means the default is used
function store(key: string, value?: string): string | null {
  try {
    if (value === undefined) return window.localStorage.getItem(key)
    window.localStorage.setItem(key, value)
  } catch { /* storage unavailable */ }
  return value ?? null
}

function languageFor(path: string): string {
  if (/\.(tex|sty|cls)$/i.test(path)) return 'latex'
  if (path.endsWith('.bib')) return 'bibtex'
  if (path.endsWith('.json')) return 'json'
  if (path.endsWith('.md')) return 'markdown'
  return 'plaintext'
}

// Drag and drop in the file list: drag a file or folder onto a folder (or onto a file, meaning that file's folder) to
// move it there; onto empty space to move it to the top level. `over` is the folder that would receive the drop.
interface DnD {
  dragging: string | null
  over: string | null
  start: (path: string) => void
  end: () => void
  hover: (folder: string) => void
  drop: (folder: string) => void
}

// File-list icons: a folder (open or closed), and a page tinted by kind so .tex, .bib, pictures and PDFs stand apart.
const TREE_INDENT = 16 // per level; the arrow column is as wide, so a folder's items start under its icon
const KIND_TINT: [RegExp, string][] = [[/\.(tex|sty|cls)$/i, '#6ea8d8'], [/\.bib$/i, '#b08fd8'], [/\.(png|jpe?g|gif|svg|eps|bmp|webp)$/i, '#5fb3a1'], [/\.pdf$/i, '#d9776f'], [/\.md$/i, 'var(--ct2)']]
function TreeIcon({ folder, open, path }: { folder?: boolean; open?: boolean; path: string }): React.JSX.Element {
  const tint = folder ? 'var(--ct2)' : KIND_TINT.find(([re]) => re.test(path))?.[1] ?? 'var(--cm)'
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden style={{ flex: 'none', marginRight: 6 }} fill="none" stroke={tint} strokeWidth="1.3" strokeLinejoin="round">
      {folder
        ? open ? <path d="M1.5 4.5v8h11l2-6H4.5l-2 6M1.5 4.5V3h4l1.5 1.5h5v2" /> : <path d="M1.5 3h4.5l1.5 1.5h6.5v8.5h-12.5z" />
        : <path d="M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3" />}
    </svg>
  )
}

function Tree({
  nodes, activePath, onOpen, onContext, selectedDir, onSelectDir, dnd, collapsed, onToggle, main, depth = 0
}: {
  nodes: FileTreeNode[]
  activePath: string | null
  onOpen: (path: string) => void
  onContext: (node: FileTreeNode, e: React.MouseEvent) => void
  selectedDir: string | null
  onSelectDir: (path: string) => void
  dnd: DnD
  collapsed: Set<string>                // folders shown closed
  onToggle: (path: string) => void
  main: { path: string; pinned: boolean } // the document being compiled: a star, filled when the user set it
  depth?: number
}): React.JSX.Element {
  const pad = 8 + depth * TREE_INDENT
  const countFiles = (n: FileTreeNode): number => (n.type === 'dir' ? (n.children ?? []).reduce((t, c) => t + countFiles(c), 0) : 1)
  const parentOf = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
  // drag handlers for a row whose drop target is `folder`
  const target = (folder: string): React.HTMLAttributes<HTMLDivElement> => ({
    onDragOver: (e) => { if (dnd.dragging && moveTarget(dnd.dragging, folder)) { e.preventDefault(); e.stopPropagation(); dnd.hover(folder) } },
    onDrop: (e) => { if (dnd.dragging && moveTarget(dnd.dragging, folder)) { e.preventDefault(); e.stopPropagation(); dnd.drop(folder) } }
  })
  const source = (path: string): React.HTMLAttributes<HTMLDivElement> => ({
    draggable: true,
    onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', path); dnd.start(path) },
    onDragEnd: () => dnd.end()
  })
  const row: React.CSSProperties = { display: 'flex', alignItems: 'center', padding: `4px 8px 4px ${pad}px`, fontSize: 12, cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap' }
  return (
    <div>
      {nodes.map((node, i) =>
        node.type === 'dir' ? (
          <div key={node.path} style={{ marginTop: depth === 0 && i > 0 ? 4 : 0 }}>
            <div
              {...source(node.path)} {...target(node.path)}
              data-folder={node.path}
              onClick={(e) => { e.stopPropagation(); onSelectDir(node.path) }}
              onContextMenu={(e) => onContext(node, e)}
              style={{
                ...row, fontWeight: 600,
                color: node.path === selectedDir ? 'var(--ct)' : 'var(--ct2)',
                background: dnd.over === node.path ? 'var(--sel2)' : node.path === selectedDir ? 'var(--sel)' : 'transparent',
                outline: dnd.over === node.path ? '1px dashed var(--ca)' : 'none', opacity: dnd.dragging === node.path ? 0.5 : 1
              }}
             onDoubleClick={() => onToggle(node.path)}
            >
              <span
                title={collapsed.has(node.path) ? 'Open the folder' : 'Close the folder'}
                onClick={(e) => { e.stopPropagation(); onToggle(node.path) }}
                style={{ display: 'inline-block', flex: 'none', width: TREE_INDENT, fontSize: 10, color: 'var(--cm)' }}
              >{collapsed.has(node.path) ? '▸' : '▾'}</span>
              <TreeIcon folder open={!collapsed.has(node.path)} path={node.path} />
              {node.name}
              {collapsed.has(node.path) && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 400, color: 'var(--cm)' }}>{countFiles(node)}</span>}
            </div>
            {!collapsed.has(node.path) && (
              // a guide line down the folder's items, under its arrow; stronger when the open file is inside
              <div style={{ position: 'relative' }}>
                <div aria-hidden style={{ position: 'absolute', top: 0, bottom: 2, left: pad + TREE_INDENT / 2 - 1, width: 1, pointerEvents: 'none',
                  background: activePath?.startsWith(node.path + '/') ? 'var(--cm)' : 'var(--border2)', opacity: activePath?.startsWith(node.path + '/') ? 0.8 : 0.55 }} />
                <Tree nodes={node.children ?? []} activePath={activePath} onOpen={onOpen} onContext={onContext} selectedDir={selectedDir} onSelectDir={onSelectDir} dnd={dnd} collapsed={collapsed} onToggle={onToggle} main={main} depth={depth + 1} />
              </div>
            )}
          </div>
        ) : (
          <div
            key={node.path}
            {...source(node.path)} {...target(parentOf(node.path))}
            onClick={() => onOpen(node.path)}
            onContextMenu={(e) => onContext(node, e)}
            style={{
              ...row,
              color: node.path === activePath ? 'var(--ct)' : 'var(--ct2)',
              background: node.path === activePath && !selectedDir ? 'var(--sel)' : 'transparent', // one highlighted row at a time: a selected folder takes it from the open file
              opacity: dnd.dragging === node.path ? 0.5 : 1
            }}
          >
            <span style={{ flex: 'none', width: TREE_INDENT }} />
            <TreeIcon path={node.path} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{node.name}</span>
            {node.path === main.path && (
              <span data-main={main.pinned ? 'pinned' : 'auto'} aria-label={main.pinned ? 'main file' : 'compiled now'}
                title={main.pinned ? 'The main file: this is what compiles (right-click → Unset main file to follow the open document again)' : 'Compiled now, because it was the last document opened (right-click → Set as main file to keep it)'}
                style={{ marginLeft: 6, flex: 'none', display: 'inline-flex' }}>
                <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden><path d="M8 1.2l2 4.3 4.7.5-3.5 3.2 1 4.6L8 11.5 3.8 13.8l1-4.6L1.3 6l4.7-.5z" strokeWidth="1.2" strokeLinejoin="round" stroke={main.pinned ? 'var(--ca)' : 'var(--cm)'} fill={main.pinned ? 'var(--ca)' : 'none'} /></svg>
              </span>
            )}
          </div>
        )
      )}
    </div>
  )
}

export default function Editor({ fullName, login, guest, onBack, onSettings }: Props): React.JSX.Element {
  useNames() // the pull banner and hover texts show display names
  useShortcutKeys() // the hints that name a key ("Ctrl+S to compile") follow a change in Settings
  const monacoTheme = useTheme().monaco
  const [tree, setTree] = useState<FileTreeNode[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activePath, setActivePath] = useState<string | null>(null)
  const [viewKind, setViewKind] = useState<FileKind>('text') // the open file: text in Monaco, or the viewer (images, PDFs, binaries)
  // The open file is a figure file (a figure environment, no document of its own): the preview shows it on its own
  const [figureFile, setFigureFile] = useState<string | null>(null)
  const figureFileRef = useRef<string | null>(null)
  figureFileRef.current = figureFile
  const [newFigure, setNewFigure] = useState<{ pictures: string[]; pkg: SubfigurePackage | null } | null>(null) // the New figure picker, open (pkg: which sub-figure package the paper loads)
  const [newTable, setNewTable] = useState<{ needsBooktabs: boolean } | null>(null)                         // the New table picker, open
  const [isolatedTable, setIsolatedTable] = useState(false) // the file previewed on its own is a table file (not a figure file)
  // File tabs (shared/tabs.ts): the files opened in this paper, remembered on this device
  const [tabs, setTabs] = useState<string[]>(() => readTabs(store(`gp.tabs.${fullName}`)))
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; path: string } | null>(null) // right-click on a tab
  const activePathRef = useRef<string | null>(null) // for the keyboard shortcut, which runs from an older render
  activePathRef.current = activePath
  const [pane, setPane] = useState<'editor' | 'diff' | 'history'>('editor') // the three panes the top bar switches between
  const [diffSpec, setDiffSpec] = useState<DiffSpec | null>(null)            // what the Diff pane is comparing
  const [historySel, setHistorySel] = useState<string | null>(null)          // the revision selected in the History pane
  const [nameTick, setNameTick] = useState(0)                                 // the bottom bar's "Name version" asks History to open its naming box
  const { commits, versions: namedVersions, reload: reloadHistory } = useHistoryData(fullName)
  const [pulled, setPulled] = useState<{ from: string; to: string; count: number; authors: string[]; merged?: boolean } | null>(null)
  const [blame, setBlame] = useState<BlameResult | null>(null)
  const blameDecoRef = useRef<string[]>([])
  const [blameTick, setBlameTick] = useState(0) // bumped when saves/pulls/commits change who wrote what
  const [workflow, setWorkflow] = useState<WorkflowStatus>('in_revision')
  const [workflowMsg, setWorkflowMsg] = useState<string | null>(null)
  useEffect(() => {
    window.api.papers.getWorkflow(fullName).then(setWorkflow).catch(() => {})
    window.api.papers.refreshWorkflows([fullName]).then((found) => { if (found[fullName]) setWorkflow(found[fullName]) }).catch(() => {}) // GitHub's copy, if reachable
  }, [fullName])
  async function changeWorkflow(next: WorkflowStatus): Promise<void> {
    const before = workflow
    setWorkflow(next); setWorkflowMsg(null)
    try { await window.api.papers.setWorkflow(fullName, next) } catch (e) {
      setWorkflow(before)
      const m = String(e)
      setWorkflowMsg(m.includes('NO_WRITE_ACCESS') ? 'You need write access to change the status' : m.includes('STATUS_CONFLICT') ? 'Someone changed the status at the same time — try again' : "Couldn't change the status")
    }
  }
  const [cursorLine, setCursorLine] = useState(1)
  const [cursorCol, setCursorCol] = useState(1)
  // Editor text size, remembered across papers and restarts
  const [fontSize, setFontSize] = useState(() => { const n = Number(store('gp.fontSize')); return n >= 9 && n <= 28 ? n : 13 })
  const stepFont = (d: number): void => setFontSize((n) => { const next = Math.min(28, Math.max(9, n + d)); store('gp.fontSize', String(next)); return next })
  const [selWords, setSelWords] = useState(0) // words in the selection (0 when nothing is selected)
  useEffect(() => setSelWords(0), [activePath])
  const [side, setSide] = useState<SideId>(() => (SIDE_PANELS.some(([id]) => id === store('gp.side')) ? store('gp.side') as SideId : 'files'))
  // The left sidebar's width (icon strip + panel), dragged with the handle on its right edge; double-click puts it back.
  const [sideW, setSideW] = useState(() => Math.min(SIDE_MAX, Math.max(SIDE_MIN, Number(store('gp.sideWidth')) || SIDE_DEFAULT)))
  const [selectedDir, setSelectedDir] = useState<string | null>(null) // the folder highlighted in the file list
  const [menu, setMenu] = useState<{ x: number; y: number; node: FileTreeNode | null } | null>(null) // right-click menu on the file list
  const [deleting, setDeleting] = useState<(FileTreeNode & { usedBy?: string[] }) | null>(null) // usedBy: Figures / Tables, the lines that would fail
  // Insert / Modify equation (right-click): what the dialog edits and where the result goes (model offsets)
  const [equation, setEquation] = useState<{ initial: string; display: boolean; env?: string; modify: boolean; from: number; to: number; lead: string; trail: string } | null>(null)
  const [replacing, setReplacing] = useState<string | null>(null) // image to replace with the clipboard's, awaiting "Replace?"
  const [clipImage, setClipImage] = useState(false)               // the clipboard holds an image (checked when a menu opens)
  const [bibPrompt, setBibPrompt] = useState<{ bibFile: string; manual: boolean } | null>(null) // offer to switch the bibliography on after a citation
  const [confirmPublish, setConfirmPublish] = useState(false) // asking before a draft's first push creates the GitHub repo
  const [mainDoc, setMainDoc] = useState('main.tex') // the document being compiled and previewed (follows the highlighted .tex file)
  // The main file the user set (right-click → Set as main file), kept per computer: while set, opening another document
  // no longer switches what compiles. Null: the preview follows the last root document opened.
  const [pinnedMain, setPinnedMain] = useState<string | null>(null)
  const pinnedRef = useRef<string | null>(null)
  const pinMain = (path: string | null): void => { pinnedRef.current = path; setPinnedMain(path); store(`gp.main.${fullName}`, path ?? '') }
  const [content, setContent] = useState('')
  const [isDraft, setIsDraft] = useState(false)
  const [invitees, setInvitees] = useState<string[]>([]) // a draft's: invited when it is published
  const isExample = fullName === EXAMPLE_FULL_NAME // the made-up paper that comes with Quillpass: saves stay on this computer
  const [message, setMessage] = useState('')
  const [saveState, setSaveState] = useState<string | null>(null)
  const [behind, setBehind] = useState(false) // GitHub has commits we haven't pulled
  const [changes, setChanges] = useState<{ changed: number; unpushed: boolean } | null>(null) // what Save & push would act on
  const busyRef = useRef(false)               // a save/pull is running — the background check waits
  const [conflicts, setConflicts] = useState<string[] | null>(null) // files of an in-progress merge
  const [reauth, setReauth] = useState<{ code?: string } | null>(null)
  // Whatever failed with AUTH_EXPIRED; reconnect() re-runs it. Goes through a ref so the retry
  // sees the latest editor content, not what was on screen when reconnecting began.
  const retryRef = useRef<'save' | 'pull'>('save')
  const actionsRef = useRef({ save: (_resume?: boolean) => {}, pull: () => {}, compile: () => {}, editorSelection: (_reason: number) => {} })

  // Compile: Ctrl+S (and the button) write the file to disk and rebuild the PDF — like Overleaf, it
  // does NOT commit or push; that stays the explicit Save & push.
  const [compiling, setCompiling] = useState(false)
  const [compileStatus, setCompileStatus] = useState<string | null>(null)
  const [result, setResult] = useState<CompileResult | null>(null)
  const [compileError, setCompileError] = useState<string | null>(null)
  const [askTrust, setAskTrust] = useState(false) // a compile was refused until the user says they trust the paper
  const [trustTick, setTrustTick] = useState(0) // remounts the panels whose thumbnails were refused too
  const [problemsOpen, setProblemsOpen] = useState(true)
  // Where an undefined citation/reference is still used, by problem message (filled when that problem is clicked)
  const [usages, setUsages] = useState<Record<string, { file: string; line: number; col: number; length: number }[]>>({})
  // Folders the user has closed in the file list, remembered per paper. A closed folder opens by itself when the open
  // file is inside it (a jump from the Outline, Search or a comment) or when something is dropped into it.
  const collapsedKey = `gp.collapsed.${fullName}`
  const [collapsed, setCollapsed] = useState<Set<string>>(() => { try { return new Set(JSON.parse(store(collapsedKey) || '[]') as string[]) } catch { return new Set() } })
  const setClosed = (next: Set<string>): void => { store(collapsedKey, JSON.stringify([...next])); setCollapsed(next) }
  const toggleFolder = (path: string): void => { const next = new Set(collapsed); if (!next.delete(path)) next.add(path); setClosed(next) }
  useEffect(() => {
    if (!activePath) return
    const parts = activePath.split('/').slice(0, -1)
    const closed = parts.map((_, i) => parts.slice(0, i + 1).join('/')).filter((p) => collapsed.has(p))
    if (closed.length) { const next = new Set(collapsed); closed.forEach((p) => next.delete(p)); setClosed(next) }
  }, [activePath]) // eslint-disable-line react-hooks/exhaustive-deps -- only when the open file changes, not when the user closes a folder
  const [dragPath, setDragPath] = useState<string | null>(null) // file or folder being dragged in the file list
  const [dropOver, setDropOver] = useState<string | null>(null)   // the folder it would land in ('' = top level)
  const [newFile, setNewFile] = useState<{ name: string; error: string | null; folder?: boolean; rename?: string; paste?: boolean } | null>(null) // inline "new file" / "new folder" / "rename" row (rename = the path being renamed)
  const [syncTarget, setSyncTarget] = useState<SyncTarget | null>(null) // where the PDF should scroll to and highlight
  const [syncOn, setSyncOn] = useState(false) // Settings → "Sync selections": follow selections between editor and PDF (off by default)
  const syncOnRef = useRef(syncOn)
  syncOnRef.current = syncOn
  const suppressUntil = useRef(0)                       // ignore editor selection events until then (we caused them)
  const followTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingSelect = useRef<{ startLine: number; endLine: number; text: string; prefer?: number } | null>(null)
  const [threads, setThreads] = useState<Thread[]>([])
  const [activeThread, setActiveThread] = useState<string | null>(null)
  const [composer, setComposer] = useState<Anchor | null>(null)   // the "new comment" box, anchored to the selection
  const [staleIds, setStaleIds] = useState<string[]>([])
  const [liveLines, setLiveLines] = useState<Record<string, number>>({}) // where each comment's text is in the open file right now
  const [markers, setMarkers] = useState<PdfMarker[]>([])          // numbered markers on the PDF, matching the panel's cards
  const [decoTick, setDecoTick] = useState(0)                      // bumped when an editor mounts so its comment marks are drawn
  const startCommentRef = useRef<() => void>(() => {})
  const decorationsRef = useRef<string[]>([])
  const decoThreadsRef = useRef<string[]>([]) // thread id of each entry in decorationsRef
  const afterMount = useRef<(() => void) | null>(null)           // run once the next file's editor is ready
  const [previewHasPdf, setPreviewHasPdf] = useState(false) // the preview is showing a PDF (maybe from an earlier session)
  const [pdfVersion, setPdfVersion] = useState(0)          // bumped after each compile that produced a PDF → preview reloads
  // The PDF preview and the comments sit beside the text, always. Their width is dragged with the handle in front of each;
  // dragging one narrower than MIN_PANE folds it away (width 0), dragging it out again or double-clicking the handle brings it back.
  // Unless dragged, they take a share of the window (so the text keeps room even on the smallest window); the saved width never
  // pushes the text below MIN_TEXT.
  const share = (which: 'preview' | 'comments'): number => Math.round(Math.max(which === 'preview' ? 300 : 230, (window.innerWidth - sideW) * (which === 'preview' ? 0.38 : 0.22)))
  const [paneWidth, setPaneWidth] = useState<{ preview: number; comments: number }>(() => ({
    preview: store('gp.previewHidden') === '1' ? 0 : Number(store('gp.previewWidth')) || share('preview'),
    comments: store('gp.commentsHidden') === '1' ? 0 : Number(store('gp.commentsWidth')) || share('comments')
  }))
  const [winW, setWinW] = useState(() => window.innerWidth)
  useEffect(() => { const on = (): void => setWinW(window.innerWidth); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on) }, [])
  const MIN_TEXT = 360
  // What each pane gets in this window: the text keeps MIN_TEXT, the preview gets what it wants out of the rest and the comments
  // what is left; a pane that would get less than MIN_PANE folds away for now (it comes back when the window is wider).
  const shown = (which: 'preview' | 'comments'): number => {
    const room = winW - sideW - 6 - MIN_TEXT - 12
    let pv = Math.min(paneWidth.preview, room)
    let cm = Math.min(paneWidth.comments, room - pv)
    if (cm < MIN_PANE) cm = 0
    if (pv < MIN_PANE) { pv = 0; cm = Math.min(paneWidth.comments, room) }
    if (cm < MIN_PANE) cm = 0
    return Math.max(0, which === 'preview' ? pv : cm)
  }
  const compilingRef = useRef(false)
  const queuedRef = useRef(false)                      // Ctrl+S pressed mid-compile → run once more after
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null)
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null)
  const pendingJump = useRef<number | null>(null)     // line to reveal once the next file's editor mounts
  // The last edit not yet on disk. Save/pull flush exactly this — never the `content` state, which
  // can be stale after a pull or merge rewrites files underneath the editor.
  const pendingRef = useRef<{ path: string; text: string } | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    window.api.editor.open(fullName)
      .then(({ tree: nodes, draft, invitees: invited }) => {
        setTree(nodes)
        setIsDraft(draft)
        setInvitees(invited ?? [])
        const pin = store(`gp.main.${fullName}`)
        pinnedRef.current = pin && hasFile(nodes, pin) ? pin : null
        setPinnedMain(pinnedRef.current)
        const remembered = store(`gp.lastFile.${fullName}`)
        const first = remembered && hasFile(nodes, remembered) ? remembered : preferredFile(nodes)
        if (first) openFile(first)
        refreshChanges()
        refreshComments()
        window.api.editor.mergeState(fullName).then(setConflicts) // a merge may be left over from last session
      })
      .catch((e: Error) => setError(e.message))
  }, [fullName])

  // A paper opens on main.tex when it has one, otherwise the first file in the tree.
  function preferredFile(nodes: FileTreeNode[]): string | null {
    return nodes.some((n) => n.type === 'file' && n.path === 'main.tex') ? 'main.tex' : findFirstFile(nodes)
  }

  function findFirstFile(nodes: FileTreeNode[]): string | null {
    for (const n of nodes) {
      if (n.type === 'file') return n.path
      const nested = findFirstFile(n.children ?? [])
      if (nested) return nested
    }
    return null
  }

  function hasFile(nodes: FileTreeNode[], path: string): boolean {
    return nodes.some((n) => (n.type === 'file' ? n.path === path : hasFile(n.children ?? [], path)))
  }

  // Text opens in Monaco; images, PDF figures and other binary files open in the viewer and are never read as text,
  // so nothing can save garbled text over them.
  function openFile(path: string): void {
    const kind = fileKind(path)
    ;(kind === 'text' ? window.api.editor.readFile(fullName, path) : Promise.resolve('')).then((read) => {
      const k: FileKind = kind === 'text' && looksBinary(read) ? 'binary' : kind
      const text = k === 'text' ? read : ''
      setViewKind(k)
      setFigureFile(k === 'text' && /\.tex$/i.test(path) && (isFigureFile(text) || isTableFile(text)) ? path : null)
      setIsolatedTable(k === 'text' && isTableFile(text))
      setActivePath(path)
      setTabs((t) => openTab(t, path))
      setSelectedDir(null)
      setContent(text)
      store(`gp.lastFile.${fullName}`, path) // reopen here next time
      // the preview follows the highlighted .tex file (a chapter that isn't a document of its own leaves it alone)
      window.api.compile.setMain(fullName, pinnedRef.current ?? path).then((m) => { setMainDoc(m); setPdfVersion((v) => v + 1) }).catch(() => {})
    })
  }

  useEffect(() => { store(`gp.tabs.${fullName}`, JSON.stringify(tabs)) }, [tabs, fullName])
  useEffect(() => { if (tree) setTabs((t) => pruneTabs(t, (p) => hasFile(tree, p))) }, [tree]) // deleted, or gone after a pull
  // the main file was deleted, or is gone after a pull: back to following the open document, from main.tex
  useEffect(() => { if (tree && pinnedRef.current && !hasFile(tree, pinnedRef.current)) { pinMain(null); window.api.compile.setMain(fullName, 'main.tex').then(setMainDoc).catch(() => {}) } }, [tree])

  // Right-click → Set as main file: only a document of its own at the paper's root qualifies (chooseMain says no otherwise).
  async function setAsMain(path: string): Promise<void> {
    const m = await window.api.compile.setMain(fullName, path)
    if (m !== path) { setSaveState(`${path} isn't a document of its own (no \\documentclass, or not at the top level), so it can't be the main file`); return }
    pinMain(path); setMainDoc(m); setPdfVersion((v) => v + 1)
  }
  function unsetMain(): void {
    pinMain(null)
    if (activePath) window.api.compile.setMain(fullName, activePath).then((m) => { setMainDoc(m); setPdfVersion((v) => v + 1) }).catch(() => {})
  }

  // Tab right-click: Close all (no file open afterwards) / Close all except the one clicked (which then shows).
  function closeAllTabs(): void { setTabs([]); setActivePath(null); setContent(''); setFigureFile(null) }
  function closeOtherTabs(path: string): void { setTabs([path]); if (path !== activePath) openFile(path) }
  useEffect(() => {
    if (!tabMenu) return
    const close = (): void => setTabMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', close) }
  }, [tabMenu])

  // Closing a tab: if it was showing, the neighbouring tab shows (or nothing, when it was the last).
  function closeFileTab(path: string): void {
    const r = closeTab(tabs, path, activePath)
    setTabs(r.tabs)
    if (r.next === undefined) return
    if (r.next) openFile(r.next)
    else { setActivePath(null); setContent('') }
  }

  function refreshChanges(): void {
    setBlameTick((n) => n + 1)
    window.api.editor.changes(fullName).then(setChanges).catch(() => {})
  }

  async function flush(): Promise<void> {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const p = pendingRef.current
    pendingRef.current = null
    if (p) {
      await window.api.editor.writeFile(fullName, p.path, p.text)
      refreshChanges() // the edit is on disk now, so the "N files changed" line can update
    }
  }

  // The file list is read once when the paper opens, so files added from outside (e.g. in Explorer)
  // need a refresh. This also runs by itself whenever the window regains focus.
  async function refreshFiles(): Promise<void> {
    await flush()
    await reloadFromDisk()
  }

  // Renames or moves a file or folder (Rename… and drag and drop): saves any pending edit first, then follows the open file,
  // refreshes the list and says what happened, including how many comment threads moved with it.
  async function renamePath(from: string, to: string, verb = 'Renamed'): Promise<void> {
    await flush() // a pending edit must be on disk before the file moves
    const r = await window.api.editor.rename(fullName, from, to)
    const nodes = (await window.api.editor.open(fullName)).tree
    setTabs((t) => renameTabs(t, from, r.to)) // before the new tree prunes tabs whose file is "gone"
    setTree(nodes)
    const now = activePath ? movedPath(activePath, from, r.to) : null
    const pin = pinnedRef.current ? movedPath(pinnedRef.current, from, r.to) : null
    if (pin) pinMain(pin)                  // the star moves with a rename
    if (now) openFile(now)
    refreshChanges(); refreshComments()
    setSaveState(r.skippedThreads ? `${verb} to ${r.to}, but ${r.skippedThreads} comment thread${r.skippedThreads === 1 ? '' : 's'} could not follow (sign in and try again, or re-comment)` : `${verb} to ${r.to}${r.movedThreads ? ` — ${r.movedThreads} comment thread${r.movedThreads === 1 ? '' : 's'} moved with it` : ''}`)
  }

  async function dropInto(folder: string): Promise<void> {
    const from = dragPath
    setDragPath(null); setDropOver(null)
    if (folder && collapsed.has(folder)) { const next = new Set(collapsed); next.delete(folder); setClosed(next) } // show where it went
    const to = from ? moveTarget(from, folder) : null
    if (!from || !to) return
    try {
      await renamePath(from, to, 'Moved')
    } catch (e) {
      const m = (e as Error).message
      setSaveState(m.includes('EXISTS') ? `${to.split('/').pop()} already exists in ${folder || 'the top level'}` : `Couldn't move it: ${m.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')}`)
    }
  }

  // Creates an empty file (folders on its path too), then opens it. The name is validated in the main process.
  // Paste image (file list: right-click → Paste image, or Ctrl+V with the list focused): if the clipboard holds an image,
  // offer a free name in that folder in the name box; Enter saves it there as a PNG.
  async function startPasteImage(dir: string): Promise<void> {
    if (!(await window.api.editor.clipboardHasImage().catch(() => false))) { setSaveState('There is no image on the clipboard — copy one, or take a screenshot, first'); return }
    const prefix = dir ? `${dir}/` : ''
    setNewFile({ name: prefix + figureName('pasted-image.png', (n) => !!tree && hasFile(tree, prefix + n)), error: null, paste: true })
  }

  async function createFile(): Promise<void> {
    if (!newFile) return
    try {
      if (newFile.paste) {
        const path = await window.api.editor.pasteImage(fullName, newFile.name)
        setNewFile(null)
        const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
        if (dir && collapsed.has(dir)) { const next = new Set(collapsed); next.delete(dir); setClosed(next) } // show where it went
        setTree((await window.api.editor.open(fullName)).tree)
        refreshChanges()
        setSaveState(`Saved the pasted image as ${path} — Save & push to share it`)
        return
      }
      if (newFile.rename) {
        await renamePath(newFile.rename, newFile.name)
        setNewFile(null)
        return
      }
      if (newFile.folder) {
        await window.api.editor.createFolder(fullName, newFile.name)
        setNewFile(null)
        setTree((await window.api.editor.open(fullName)).tree)
        return
      }
      const path = await window.api.editor.createFile(fullName, newFile.name)
      setNewFile(null)
      await flush() // a pending edit belongs to the file we're leaving
      setTree((await window.api.editor.open(fullName)).tree)
      openFile(path)
      refreshChanges()
    } catch (e) {
      const m = (e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')
      setNewFile({ ...newFile, error: m.includes('NO_IMAGE') ? 'The clipboard no longer holds an image' : m.includes('EXISTS') ? `A ${newFile.folder ? 'folder' : 'file'} with that name already exists` : m.includes('NOT_FOUND') ? 'That file is no longer there' : m })
    }
  }

  // Native file picker; the chosen files are copied into the paper's folder (never overwriting).
  async function addFiles(dir = ''): Promise<void> {
    try {
      const r = await window.api.editor.addFiles(fullName, dir)
      if (!r.added.length && !r.skipped.length) return // picker cancelled
      setTree((await window.api.editor.open(fullName)).tree)
      refreshChanges()
      setSaveState([r.added.length ? `Added ${r.added.join(', ')}` : '', r.skipped.length ? `Skipped (name already exists): ${r.skipped.join(', ')}` : ''].filter(Boolean).join(' · '))
    } catch (e) {
      setSaveState(`Couldn't add files: ${(e as Error).message}`)
    }
  }

  // Images dropped on or pasted into a .tex file: saved under figures/ and inserted as a figure at the drop point / cursor.
  const imageFiles = (list: FileList): File[] => (activePath?.endsWith('.tex') ? [...list].filter((f) => IMAGE_EXT.test(f.name)) : []) // PNG/JPEG/PDF only; other types fall through to Monaco's normal handling
  const hasImage = (list: FileList, items: DataTransferItemList): boolean => !!activePath?.endsWith('.tex') && ([...list].length ? imageFiles(list).length > 0 : [...items].some((i) => i.kind === 'file'))
  async function insertImages(files: File[], x?: number, y?: number): Promise<void> {
    const ed = editorRef.current
    if (!ed) return
    try {
      const at = x === undefined ? null : ed.getTargetAtClientPoint(x, y ?? 0)?.position
      let text = ''
      for (const f of files) {
        const name = f.name === 'image.png' ? 'pasted-image.png' : f.name // a pasted screenshot has no real name
        const saved = await window.api.editor.addFigure(fullName, name,new Uint8Array(await f.arrayBuffer()))
        text += figureSnippet(saved)
      }
      const range = at ? { startLineNumber: at.lineNumber, startColumn: at.column, endLineNumber: at.lineNumber, endColumn: at.column } : ed.getSelection()
      if (range) ed.executeEdits('gp.figure', [{ range, text }])
      setTree((await window.api.editor.open(fullName)).tree)
      refreshChanges()
      setSaveState(`Added ${files.length === 1 ? 'an image' : `${files.length} images`} to ${FIGURE_DIR}/ and inserted ${files.length === 1 ? 'it' : 'them'} as a figure`)
    } catch (e) {
      setSaveState(`Couldn't add the image: ${(e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')}`)
    }
  }

  // The menu closes on any click elsewhere, on Escape, or when the window loses focus.
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') close() }
    window.addEventListener('mousedown', close); window.addEventListener('keydown', esc); window.addEventListener('blur', close)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); window.removeEventListener('blur', close) }
  }, [menu])

  // ── Right-click menu on the file list ─────────────────────────────────────────
  const dirOf = (node: FileTreeNode | null): string => (!node ? '' : node.type === 'dir' ? node.path : node.path.includes('/') ? node.path.slice(0, node.path.lastIndexOf('/')) : '')
  const filesUnder = (node: FileTreeNode): number => (node.type === 'dir' ? (node.children ?? []).reduce((n, c) => n + filesUnder(c), 0) : 1)

  // Copies a file next to itself as name_copy.ext (then _copy2 …) and opens the copy.
  async function duplicateFile(path: string): Promise<void> {
    try {
      await flush() // the copy must include an edit still waiting to be saved
      const to = await window.api.editor.duplicate(fullName, path)
      setTree((await window.api.editor.open(fullName)).tree)
      openFile(to)
      refreshChanges()
      setSaveState(`Copied ${path} to ${to}`)
    } catch (e) {
      setSaveState(`Couldn't duplicate it: ${(e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')}`)
    }
  }

  // Delete… in Figures / Tables: the file list's Delete, with the lines that still use the file named in the question.
  function askDeleteFile(path: string, usedBy: string[]): void {
    if (conflicts) return
    setDeleting({ type: 'file', name: path.slice(path.lastIndexOf('/') + 1), path, usedBy })
  }

  async function deleteNode(node: FileTreeNode): Promise<void> {
    const gone = (p: string): boolean => p === node.path || p.startsWith(node.path + '/')
    // an edit waiting to be saved to a file we're deleting must not bring it back
    if (pendingRef.current && gone(pendingRef.current.path)) { pendingRef.current = null; if (saveTimer.current) clearTimeout(saveTimer.current) }
    try {
      await flush()
      await window.api.editor.deletePath(fullName, node.path)
      const nodes = (await window.api.editor.open(fullName)).tree
      setTree(nodes)
      setSelectedDir(null)
      if (activePath && gone(activePath)) {
        // the neighbouring tab that is still there, else the paper's usual first file
        const left = tabs.filter((t) => !gone(t) && hasFile(nodes, t))
        const next = left.length ? left[Math.min(Math.max(0, tabs.indexOf(activePath)), left.length - 1)] : preferredFile(nodes)
        if (next) openFile(next); else { setActivePath(null); setContent('') }
      }
      refreshChanges()
      setSaveState(`Deleted ${node.path}${node.type === 'dir' ? '/' : ''} — Save & push to remove it from GitHub`)
    } catch (e) {
      setSaveState(`Couldn't delete ${node.path}: ${(e as Error).message}`)
    }
  }

  function openFolder(): void {
    window.api.editor.openFolder(fullName).catch((e: Error) => setSaveState(`Couldn't open the folder: ${e.message}`))
  }

  function onChange(value: string | undefined): void {
    setContent(value ?? '')
    if (!activePath) return
    pendingRef.current = { path: activePath, text: value ?? '' }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(flush, 500)
  }

  // Opening a figure file previews it at once; leaving it goes back to the paper's own PDF (its last result is not kept).
  const figureModeSeen = useRef(false)
  useEffect(() => {
    if (figureFile) { figureModeSeen.current = true; setResult(null); actionsRef.current.compile(); return }
    if (figureModeSeen.current) { figureModeSeen.current = false; setResult(null); setPdfVersion((v) => v + 1) }
  }, [figureFile]) // eslint-disable-line react-hooks/exhaustive-deps

  async function compile(): Promise<void> {
    if (conflicts) return
    if (compilingRef.current) { queuedRef.current = true; return }
    compilingRef.current = true
    setCompiling(true); setCompileError(null); setCompileStatus('Compiling…')
    try {
      await flush() // compile exactly what's on screen
      const fig = figureFileRef.current
      const r = fig ? await window.api.compile.figure(fullName, fig) : await window.api.compile.run(fullName, activePathRef.current ?? undefined)
      setResult(r)
      if (r.hasPdf) setPdfVersion((v) => v + 1) // TeX writes a PDF even when there are errors; show it
    } catch (e) {
      const m = (e as Error).message
      if (m.includes('NOT_TRUSTED')) setAskTrust(true)
      setCompileError(
        m.includes('NOT_TRUSTED') ? 'Not compiled yet: say first that you trust this paper (Compile asks again).'
        : m.includes('NO_TEX') ? 'No LaTeX installation found — install one from Settings → LaTeX.'
        : m.includes('NO_MAIN_TEX') ? `This paper has no ${mainDoc} at its root.`
        : m.includes('NO_DOCUMENT') ? `${mainDoc} has no \\begin{document}, so the figure can't borrow its preamble.`
        : `Compile failed: ${m}`
      )
    } finally {
      compilingRef.current = false
      setCompiling(false); setCompileStatus(null)
      if (queuedRef.current) { queuedRef.current = false; actionsRef.current.compile() }
    }
  }

  // Red/amber squiggles for the open file's messages. Runs after each compile and whenever a file's
  // editor mounts (switching files remounts Monaco, so its model starts without markers).
  function applyMarkers(): void {
    const monaco = monacoRef.current
    const model = editorRef.current?.getModel()
    if (!monaco || !model) return
    const markers = (result?.messages ?? [])
      .filter((m) => m.file === activePath && m.line)
      .map((m) => {
        const line = Math.min(m.line as number, model.getLineCount())
        return {
          severity: m.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
          message: m.message, startLineNumber: line, endLineNumber: line, startColumn: 1, endColumn: model.getLineMaxColumn(line)
        }
      })
    monaco.editor.setModelMarkers(model, 'latex', markers)
  }

  // SyncTeX, source → PDF: show where the cursor's line landed (data is from the last compile)
  async function goToCursor(): Promise<void> {
    const line = editorRef.current?.getPosition()?.lineNumber
    if (!line || !activePath) return
    const r = await window.api.synctex.forward(fullName, activePath, line)
    if (r) setSyncTarget({ id: Date.now(), ...r })
    else setSaveState(`No PDF position for ${activePath} line ${line} yet — press ${keyHint('compile', 'Compile')} to compile first`)
  }

  // SyncTeX, PDF → source: a double-click on the PDF jumps the editor to the line that produced it
  async function jumpFromPdf(page: number, x: number, y: number): Promise<void> {
    const r = await window.api.synctex.reverse(fullName, page, x, y)
    if (r) jumpTo(r.file, r.line)
  }

  // ── Sync: selections and clicks follow between the editor and the PDF ───────────────────────────────

  // Editor → PDF. A cursor move highlights its line (and fades); a selection highlights the words it covers and stays
  // until the selection changes. Typing never drives the PDF — only clicks and arrow keys do.
  async function followEditor(): Promise<void> {
    const ed = editorRef.current
    const model = ed?.getModel()
    const sel = ed?.getSelection()
    if (!ed || !model || !sel || !activePath) return
    if (sel.isEmpty()) {
      const r = await window.api.synctex.forward(fullName, activePath, sel.startLineNumber)
      setSyncTarget(r ? { id: Date.now(), ...r, scroll: 'ifHidden' } : null)
      return
    }
    const lines = Math.min(sel.endLineNumber - sel.startLineNumber + 1, 60)
    const hits = await Promise.all(Array.from({ length: lines }, (_, i) => window.api.synctex.forward(fullName, activePath, sel.startLineNumber + i)))
    const first = hits.find(Boolean)
    if (!first) { setSyncTarget(null); return }
    const rects = hits.flatMap((h) => (h && h.page === first.page ? h.rects : []))
    setSyncTarget({ id: Date.now(), page: first.page, rects, text: model.getValueInRange(sel), persist: true, scroll: 'ifHidden' })
  }

  function onEditorSelection(reason: number): void {
    // 3 = an explicit move (click, arrow keys); typing, undo, paste etc. are other reasons and are ignored
    if (!syncOnRef.current || reason !== 3 || Date.now() < suppressUntil.current) return
    if (followTimer.current) clearTimeout(followTimer.current)
    followTimer.current = setTimeout(() => { followEditor() }, 350)
  }

  // Selects `text` (as copied off the PDF) on lines startLine..endLine, preferring the occurrence nearest `prefer` (a
  // source offset); falls back to the whole lines when the words aren't found verbatim (a citation, an equation).
  function applySelection(startLine: number, endLine: number, text: string, prefer?: number): void {
    const ed = editorRef.current
    const monaco = monacoRef.current
    const model = ed?.getModel()
    if (!ed || !monaco || !model) return
    suppressUntil.current = Date.now() + 700 // our own selection change must not bounce back to the PDF
    const last = model.getLineCount()
    const s = Math.min(Math.max(startLine, 1), last)
    const e = Math.min(Math.max(endLine, s), last)
    let range: Parameters<typeof ed.setSelection>[0] | null = null
    if (text) {
      const from = model.getOffsetAt({ lineNumber: Math.max(1, s - 1), column: 1 })
      const to = model.getOffsetAt({ lineNumber: Math.min(last, e + 1), column: model.getLineMaxColumn(Math.min(last, e + 1)) })
      const hit = locate(model.getValue(), text, { from, to }, prefer)
      if (hit) {
        const a = model.getPositionAt(hit.start)
        const b = model.getPositionAt(hit.end)
        range = new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column)
      } else {
        range = new monaco.Range(s, model.getLineFirstNonWhitespaceColumn(s) || 1, e, model.getLineMaxColumn(e))
      }
    } else {
      const col = prefer === undefined ? model.getLineFirstNonWhitespaceColumn(s) || 1 : model.getPositionAt(prefer).column
      range = new monaco.Range(s, col, s, col)
    }
    ed.setSelection(range)
    ed.revealRangeInCenterIfOutsideViewport(range)
    setSyncTarget(null) // the PDF already shows what the user did there
  }

  // PDF → editor: a click or a selection made on the PDF. With Sync off only a double-click does anything (jump to that
  // line, the long-standing manual behaviour); with it on, clicks and selections all follow.
  async function fromPdf(sel: PdfSelection, force = false): Promise<void> {
    if (!syncOnRef.current && !force) {
      if (sel.clicks === 2) jumpFromPdf(sel.start.page, sel.start.x, sel.start.y)
      return
    }
    const a = await window.api.synctex.reverse(fullName, sel.start.page, sel.start.x, sel.start.y)
    if (!a) return
    const b = sel.collapsed ? a : ((await window.api.synctex.reverse(fullName, sel.end.page, sel.end.x, sel.end.y)) ?? a)
    const sameFile = b.file === a.file
    const startLine = sameFile ? Math.min(a.line, b.line) : a.line
    const endLine = sameFile ? Math.max(a.line, b.line) : a.line
    // Roughly where in the source line the click fell: the line may wrap over several typeset lines, so use which
    // of them it was on and how far along it. (Only meaningful for the first source line.)
    let prefer: number | undefined
    const model = editorRef.current?.getModel()
    const typeset = await window.api.synctex.forward(fullName, a.file, a.line)
    if (model && a.file === activePath && typeset && typeset.page === sel.start.page && a.line <= model.getLineCount()) {
      const k = typeset.rects.findIndex((r) => sel.start.y >= r.y - 2 && sel.start.y <= r.y + r.h + 2)
      if (k >= 0) {
        const r = typeset.rects[k]
        const along = (k + Math.min(1, Math.max(0, (sel.start.x - r.x) / r.w))) / typeset.rects.length
        const lineStart = model.getOffsetAt({ lineNumber: a.line, column: 1 })
        prefer = lineStart + Math.round(along * model.getLineLength(a.line))
      }
    }
    if (!tree || !hasFile(tree, a.file)) return
    if (a.file !== activePath) { pendingSelect.current = { startLine, endLine, text: sel.text, prefer: undefined }; openFile(a.file); return }
    applySelection(startLine, endLine, sel.text, prefer)
  }

  // ── Comments (stored as files in the repo; see shared/comments.ts) ──────────────────────────────────

  // Right-click on selected PDF text → "Add comment": find the words in the source (as the selection sync does, even with
  // Sync off), then open the composer on them.
  async function addCommentFromPdf(sel: PdfSelection): Promise<void> {
    const before = activePath
    await fromPdf(sel, true)
    setTimeout(() => startCommentRef.current(), before === activePath ? 80 : 500) // a different file has to open first
  }

  function refreshComments(): void {
    window.api.comments.list(fullName).then(setThreads).catch(() => {})
  }

  // What autocomplete offers (citation keys, labels, your own commands, files) is read from the paper's files, a moment
  // after they settle: when the paper opens and after saves, pulls and commits.
  useEffect(() => {
    if (!tree) return
    let cancelled = false
    const timer = setTimeout(() => { buildIndex(fullName, tree).then((i) => { if (!cancelled) setProjectIndex(i) }).catch(() => {}) }, 1200)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [tree, blameTick, fullName]) // eslint-disable-line react-hooks/exhaustive-deps

  // Spell check: the words of the open .tex file (not commands, maths, comments or citation keys) that the dictionary
  // doesn't know get a blue squiggle; Ctrl+. on one offers corrections.
  const [spellTick, setSpellTick] = useState(0)
  useEffect(() => onSpellSettingsChange(() => setSpellTick((n) => n + 1)), [])
  useEffect(() => {
    const ed = editorRef.current
    const model = ed?.getModel()
    const monaco = monacoRef.current
    if (!ed || !model || !monaco) return
    if (!spellEnabled() || !activePath || !/\.(tex|sty|cls)$/i.test(activePath)) { monaco.editor.setModelMarkers(model, SPELL_SOURCE, []); return }
    let cancelled = false
    const timer = setTimeout(async () => {
      if (cancelled || model.isDisposed()) return // the editor can go away (another pane) while this waits
      const found = spellWords(model.getValue())
      const bad = await misspelled(found.map((w) => w.word))
      if (cancelled || model.isDisposed()) return
      monaco.editor.setModelMarkers(model, SPELL_SOURCE, found.filter((w) => bad.has(w.word)).map((w) => {
        const a = model.getPositionAt(w.start)
        const b = model.getPositionAt(w.end)
        return { severity: monaco.MarkerSeverity.Info, message: `"${w.word}" may be misspelled`, source: SPELL_SOURCE, startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }
      }))
    }, 700)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [content, activePath, decoTick, spellTick])

  // Grammar check (offline rules, shared/grammar.ts): a squiggle on each slip; Ctrl+. or right-click offers the fix.
  useEffect(() => {
    const model = editorRef.current?.getModel()
    const monaco = monacoRef.current
    if (!model || !monaco) return
    if (!grammarEnabled() || !activePath || !/\.tex$/i.test(activePath)) { monaco.editor.setModelMarkers(model, GRAMMAR_SOURCE, []); return }
    const timer = setTimeout(() => {
      if (model.isDisposed()) return
      monaco.editor.setModelMarkers(model, GRAMMAR_SOURCE, grammarIssues(model.getValue()).map((g) => {
        const a = model.getPositionAt(g.start)
        const b = model.getPositionAt(g.end)
        return { severity: monaco.MarkerSeverity.Info, message: `Grammar: ${g.message}`, source: GRAMMAR_SOURCE, startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }
      }))
    }, 700)
    return () => clearTimeout(timer)
  }, [content, activePath, decoTick, spellTick])

  // \includegraphics of a file that isn't in the paper: a yellow squiggle on the path (pdflatex would stop with an error).
  useEffect(() => {
    const model = editorRef.current?.getModel()
    const monaco = monacoRef.current
    if (!model || !monaco) return
    const nodes = tree ?? []
    const found = activePath && /\.(tex|sty|cls)$/i.test(activePath) ? missingGraphics(model.getValue(), (p) => hasFile(nodes, p)) : []
    monaco.editor.setModelMarkers(model, 'figures', found.map((m) => {
      const a = model.getPositionAt(m.start)
      const b = model.getPositionAt(m.end)
      return { severity: monaco.MarkerSeverity.Warning, message: `Image not found: ${m.path} (drop or paste it into the editor, or use Add files)`, source: 'figures', startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }
    }))
  }, [content, tree, activePath, decoTick]) // eslint-disable-line react-hooks/exhaustive-deps


  // The Authors colouring is always on; a file this big is left without it so typing stays quick.
  const blameOn = !!activePath && content.length < 400000

  // Who wrote each line (git blame, including edits that aren't committed yet), refreshed shortly after typing stops
  // and whenever a save, pull or commit changes the history.
  useEffect(() => {
    if (!blameOn || !activePath || isDraft) { setBlame(null); return }
    let cancelled = false
    const timer = setTimeout(async () => {
      await flush() // blame reads the file from disk
      window.api.history.blame(fullName, activePath).then((b) => { if (!cancelled) setBlame(b) }).catch(() => {})
    }, 1200)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [blameOn, activePath, content, blameTick, fullName, isDraft]) // eslint-disable-line react-hooks/exhaustive-deps

  // The gutter bars. Each line's hover card says who, when, and the commit message.
  useEffect(() => {
    const ed = editorRef.current
    const model = ed?.getModel()
    const monaco = monacoRef.current
    if (!ed || !model || !monaco) return
    const decorations: Parameters<typeof ed.deltaDecorations>[1] = []
    if (blameOn && blame && blame.lines.length === model.getLineCount()) {
      blame.lines.forEach((id, i) => {
        const c = blame.commits[id]
        decorations.push({
          range: new monaco.Range(i + 1, 1, i + 1, 1),
          options: {
            isWholeLine: true,
            linesDecorationsClassName: c ? `gp-blame-${blameColor(c.login)}` : 'gp-blame-new',
            hoverMessage: { value: c ? `**${plainText(nameOf(c.login))}** · ${new Date(c.date).toLocaleDateString()} — ${plainText(c.message)}` : '**You** · not saved to history yet' }
          }
        })
      })
    }
    blameDecoRef.current = ed.deltaDecorations(blameDecoRef.current, decorations)
  }, [blame, blameOn, activePath, decoTick])

  // Mentions and replies meant for the user: everything newer than the last time they had the Comments panel open. The
  // first time a paper is opened nothing counts as new.
  const seenKey = `gp.commentsSeen.${fullName}`
  const [seenAt, setSeenAt] = useState(() => store(seenKey) || (() => { const now = isExample ? new Date(Date.now() - 2 * 86_400_000).toISOString() /* the example's mention is a day old: new to you */ : new Date().toISOString(); store(seenKey, now); return now })())
  const [people, setPeople] = useState<string[]>([])
  useEffect(() => { window.api.papers.listCollaborators(fullName).then((c) => setPeople(c.map((x) => x.login).filter((l) => l.toLowerCase() !== login.toLowerCase()))).catch(() => {}) }, [fullName, login])
  const forMe = newForMe(threads, login, seenAt)
  const markSeen = (): void => { const now = new Date().toISOString(); store(seenKey, now); setSeenAt(now) }

  useEffect(() => () => { markSeen() }, []) // eslint-disable-line react-hooks/exhaustive-deps -- leaving the paper counts as having read what was shown

  // make sure a side pane is showing (a new comment, a click on a numbered marker)
  function showPane(which: 'preview' | 'comments'): void {
    setPaneWidth((w) => {
      if (w[which] > 0) return w
      const last = Number(store(which === 'preview' ? 'gp.previewWidth' : 'gp.commentsWidth')) || share(which)
      store(which === 'preview' ? 'gp.previewHidden' : 'gp.commentsHidden', '0')
      return { ...w, [which]: last }
    })
  }

  // Opens the composer anchored to the selected text, or to the cursor's line when nothing is selected.
  function startComment(): void {
    const ed = editorRef.current
    const model = ed?.getModel()
    const sel = ed?.getSelection()
    if (!ed || !model || !sel || !activePath) return
    // no selection: anchor to the line's text, so the comment can follow it when lines move
    const quote = (sel.isEmpty() ? model.getLineContent(sel.startLineNumber) : model.getValueInRange(sel)).trim().slice(0, 300)
    setComposer({ file: activePath, line: sel.startLineNumber, quote })
    showPane('comments')
  }

  startCommentRef.current = startComment

  async function addEvent(input: { kind: EventKind; thread?: string; target?: string; body?: string; anchor?: Anchor }): Promise<Thread[] | null> {
    try {
      const list = await window.api.comments.add(fullName, input)
      setThreads(list)
      refreshChanges() // the new comment file counts as a change to save & push
      return list
    } catch (e) {
      const m = (e as Error).message
      setSaveState(m.includes('AUTH_EXPIRED') ? 'Session expired — save once to reconnect, then comment again' : `Couldn't save the comment: ${m}`)
      return null
    }
  }

  async function postComment(body: string): Promise<void> {
    if (!composer) return
    const before = new Set(threads.map((t) => t.id))
    const list = await addEvent({ kind: 'comment', body, anchor: composer })
    if (!list) return
    setComposer(null)
    const created = list.find((t) => !before.has(t.id))
    if (created) setActiveThread(created.id)
  }

  async function replyTo(thread: string, body: string): Promise<void> {
    await addEvent({ kind: 'reply', thread, body })
  }

  async function deleteComment(thread: string, target?: string): Promise<void> {
    await addEvent({ kind: 'delete', thread, target })
  }

  async function editComment(thread: string, body: string, reply?: string): Promise<void> {
    await addEvent({ kind: 'edit', thread, body, target: reply })
  }

  async function setResolved(thread: string, resolved: boolean): Promise<void> {
    await addEvent({ kind: resolved ? 'resolve' : 'reopen', thread })
  }

  // Click a comment: select its text in the editor (opening its file if needed) and show it in the PDF.
  function selectThread(t: Thread): void {
    setActiveThread(t.id)
    if (!tree || !hasFile(tree, t.anchor.file)) return
    const show = (): void => {
      const model = editorRef.current?.getModel()
      if (!model) return
      const found = currentAnchor(model.getValue(), t.anchor)
      const line = found?.line ?? Math.min(t.anchor.line, model.getLineCount())
      applySelection(line, line, found ? t.anchor.quote : '')
      window.api.synctex.forward(fullName, t.anchor.file, line).then((r) => {
        if (r) setSyncTarget({ id: Date.now(), ...r, text: found && t.anchor.quote ? t.anchor.quote : undefined, scroll: 'always' })
      })
    }
    if (t.anchor.file === activePath) show()
    else { afterMount.current = show; openFile(t.anchor.file) }
  }

  // Where each open comment's line landed on the PDF (from the last compile), for the numbered markers.
  useEffect(() => {
    let cancelled = false
    const open = threads.filter((t) => !t.resolved)
    ;(async () => {
      const out: PdfMarker[] = []
      for (let i = 0; i < open.length; i++) {
        const t = open[i]
        let line = t.anchor.line
        if (t.anchor.file === activePath) line = liveLines[t.id] ?? line
        const r = await window.api.synctex.forward(fullName, t.anchor.file, line)
        if (r && r.rects.length) out.push({ id: t.id, num: i + 1, page: r.page, rect: r.rects[0], rects: r.rects, text: t.anchor.quote || undefined, title: `${nameOf(t.author)}: ${t.body}`, active: t.id === activeThread })
      }
      if (!cancelled) setMarkers(out)
    })()
    return () => { cancelled = true }
  }, [threads, pdfVersion, activeThread, activePath, previewHasPdf, liveLines])

  // Highlight each open comment's text in the editor (and a dot in the gutter), re-finding it after edits; a comment
  // whose text can't be found any more is flagged "text changed" in the panel instead.
  useEffect(() => {
    const ed = editorRef.current
    const model = ed?.getModel()
    const monaco = monacoRef.current
    if (!ed || !model || !monaco || !activePath) return
    const timer = setTimeout(() => {
      if (model.isDisposed()) return // the editor can go away (another pane) while this waits
      const source = model.getValue()
      const decorations: Parameters<typeof ed.deltaDecorations>[1] = []
      const stale: string[] = []
      const placed: string[] = []
      const lines: Record<string, number> = {}
      for (const t of threads) {
        if (t.resolved || t.anchor.file !== activePath) continue
        // Monaco moves a decoration as the text is edited, so search near where it is now, not where it was saved
        // (for a whole-line comment the line is the tracked line)
        const prev = decoThreadsRef.current.indexOf(t.id)
        const tracked = prev >= 0 ? model.getDecorationRange(decorationsRef.current[prev]) : null
        const found = currentAnchor(source, tracked && !t.anchor.quote ? { ...t.anchor, line: tracked.startLineNumber } : t.anchor, tracked ? model.getOffsetAt(tracked.getStartPosition()) : undefined)
        if (!found) { stale.push(t.id); continue }
        placed.push(t.id)
        lines[t.id] = found.line
        const a = model.getPositionAt(found.start)
        const b = model.getPositionAt(Math.max(found.end, found.start + 1))
        decorations.push({
          range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column),
          options: {
            isWholeLine: !t.anchor.quote,
            className: t.anchor.quote ? undefined : 'gp-comment-line',
            inlineClassName: t.anchor.quote ? 'gp-comment-text' : undefined,
            glyphMarginClassName: 'gp-comment-glyph',
            glyphMarginHoverMessage: { value: `**${plainText(nameOf(t.author))}:** ${plainText(t.body)}` }
          }
        })
      }
      decorationsRef.current = ed.deltaDecorations(decorationsRef.current, decorations)
      decoThreadsRef.current = placed
      setLiveLines((prev) => (JSON.stringify(prev) === JSON.stringify(lines) ? prev : lines))
      setStaleIds((prev) => (prev.join() === stale.join() ? prev : stale))
    }, 250)
    return () => clearTimeout(timer)
  }, [threads, activePath, content, decoTick])

  const MIN_PANE = 150
  function setPaneW(which: 'preview' | 'comments', w: number): void {
    setPaneWidth((p) => ({ ...p, [which]: w }))
    store(which === 'preview' ? 'gp.previewHidden' : 'gp.commentsHidden', w === 0 ? '1' : '0')
    if (w > 0) store(which === 'preview' ? 'gp.previewWidth' : 'gp.commentsWidth', String(Math.round(w)))
  }
  // drag the handle in front of a side pane: left makes it wider, right narrower; too narrow folds it away
  function startResize(which: 'preview' | 'comments', e: React.MouseEvent): void {
    e.preventDefault()
    const startX = e.clientX
    const startW = paneWidth[which]
    // what the other pane really takes in this window (shown), not its saved width, or a drag could only narrow this one
    const max = Math.max(startW, MIN_PANE + 60, window.innerWidth - sideW - 6 - MIN_TEXT - 12 - shown(which === 'preview' ? 'comments' : 'preview'))
    document.body.style.userSelect = 'none'
    const move = (ev: MouseEvent): void => {
      const w = startW + (startX - ev.clientX)
      setPaneW(which, w < MIN_PANE ? 0 : Math.min(max, w))
    }
    const up = (): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.style.userSelect = ''
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  function toggleFold(which: 'preview' | 'comments'): void {
    if (paneWidth[which] > 0) setPaneW(which, 0)
    else showPane(which)
  }
  // The left sidebar's handle: right makes it wider. It doesn't fold (Save & push lives in it); the text keeps MIN_TEXT.
  // ponytail: the right panes give way through shown(), not by shrinking their saved widths
  function startSideResize(e: React.MouseEvent): void {
    e.preventDefault()
    const startX = e.clientX
    const startW = sideW
    const max = Math.max(SIDE_MIN, Math.min(SIDE_MAX, window.innerWidth - 6 - 360 - 12))
    document.body.style.userSelect = 'none'
    const move = (ev: MouseEvent): void => setSideW(Math.round(Math.min(max, Math.max(SIDE_MIN, startW + ev.clientX - startX))))
    const up = (ev: MouseEvent): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.style.userSelect = ''
      store('gp.sideWidth', String(Math.round(Math.min(max, Math.max(SIDE_MIN, startW + ev.clientX - startX)))))
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  function resetSideWidth(): void { setSideW(SIDE_DEFAULT); store('gp.sideWidth', String(SIDE_DEFAULT)) }
  function pickSide(id: SideId): void { setSide(id); store('gp.side', id) }

  function reveal(line: number): void {
    const ed = editorRef.current
    if (!ed) return
    ed.revealLineInCenter(line)
    ed.setPosition({ lineNumber: line, column: 1 })
    ed.focus()
  }

  // Open a file with a match selected (from Search).
  function openAt(file: string, line: number, col: number, length: number): void {
    const show = (): void => {
      const ed = editorRef.current
      if (!ed) return
      ed.revealLineInCenter(line)
      ed.setSelection({ startLineNumber: line, startColumn: col, endLineNumber: line, endColumn: col + length })
      ed.focus()
    }
    if (file === activePath) show()
    else { afterMount.current = show; openFile(file) }
  }

  // Insert cite{key} at the cursor (from the References panel).
  async function insertCite(key: string, bibFile: string): Promise<void> {
    const ed = editorRef.current
    const sel = ed?.getSelection()
    if (!ed || !sel || !activePath || !/\.(tex|sty|cls)$/i.test(activePath)) { setSaveState('Open a .tex file and put the cursor where the citation goes'); return }
    ed.executeEdits('cite', [{ range: sel, text: `\\cite{${key}}` }])
    ed.focus()
    // A citation shows as [?] unless some file switches the bibliography on: offer to add it.
    const texFiles: string[] = []
    const walk = (nodes: FileTreeNode[]): void => nodes.forEach((n) => (n.type === 'dir' ? walk(n.children ?? []) : /\.tex$/i.test(n.path) && texFiles.push(n.path)))
    walk(tree ?? [])
    const texts = await Promise.all(texFiles.slice(0, 60).map((p) => (p === activePath ? Promise.resolve(ed.getModel()?.getValue() ?? '') : window.api.editor.readFile(fullName, p).catch(() => ''))))
    const kinds = texts.map(bibliographyKind)
    if (kinds.includes('bibtex')) return
    setBibPrompt({ bibFile, manual: kinds.includes('manual') })
  }

  // Replace with clipboard image (file list, Figures, viewer): asks first, then overwrites the file under the same name,
  // so every \includegraphics and \ref of it stays as it is.
  async function askReplace(path: string): Promise<void> {
    if (!(await window.api.editor.clipboardHasImage().catch(() => false))) { setSaveState('There is no image on the clipboard — copy one, or take a screenshot, first'); return }
    setReplacing(path)
  }
  async function replaceImage(path: string): Promise<void> {
    setReplacing(null)
    try {
      await window.api.editor.replaceImage(fullName, path)
      setTree((await window.api.editor.open(fullName)).tree) // the viewer and the Figures thumbnails read it again
      refreshChanges()
      setSaveState(`Replaced ${path} with the image on the clipboard — Save & push to share it`)
    } catch (e) {
      const m = (e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')
      setSaveState(m.includes('NO_IMAGE') ? 'The clipboard no longer holds an image' : `Couldn't replace it: ${m}`)
    }
  }
  useEffect(() => { if (menu) window.api.editor.clipboardHasImage().then(setClipImage).catch(() => setClipImage(false)) }, [menu])

  // Ref (Figures / Tables panel): "Figure~\ref{label}" (or Table~…) at the cursor of the open .tex file.
  function insertFigureRef(label: string, word = 'Figure', cmd = 'ref'): void {
    const ed = editorRef.current
    const sel = ed?.getSelection()
    if (!ed || !sel || viewKind !== 'text' || !activePath || !/\.tex$/i.test(activePath)) { setSaveState('Open a .tex file and put the cursor where the reference goes'); return }
    ed.executeEdits('figref', [{ range: sel, text: `${word}~\\${cmd}{${label}}` }])
    ed.focus()
    setSaveState(`Inserted a reference to ${label}`)
  }

  // Insert (Figures panel) / Insert as figure (file list): a figure block for the image on lines of its own at the cursor
  // of the open .tex file: on the cursor's line if it is empty, else after it.
  function insertFigure(path: string): void {
    if (insertOwnLines(figureBlock(path), 'the figure')) setSaveState(`Inserted a figure with ${path} into ${activePath}`)
  }

  // Insert (Figures panel, a figure file): \input{figures/x} on a line of its own at the cursor.
  function insertInput(path: string): void {
    if (insertOwnLines(String.raw`\input{` + path.replace(/\.tex$/i, '') + '}', 'it')) setSaveState(`Put \\input{${path.replace(/\.tex$/i, '')}} into ${activePath}`)
  }

  // `block` on lines of its own at the cursor of the open .tex file (a text file, not a figure being previewed):
  // in place of the cursor's line when it is empty, else after it, at its indent. False (and says why) when there is none.
  function insertOwnLines(block: string, what: string): boolean {
    const ed = editorRef.current
    const m = ed?.getModel()
    const pos = ed?.getPosition()
    if (!ed || !m || !pos || viewKind !== 'text' || !activePath || !/\.tex$/i.test(activePath)) { setSaveState(`Open a .tex file and put the cursor where ${what} goes`); return false }
    const line = m.getLineContent(pos.lineNumber)
    const indent = line.match(/^\s*/)![0]
    const text = block.trimEnd().split('\n').map((l) => indent + l).join('\n')
    const end = m.getLineMaxColumn(pos.lineNumber)
    ed.executeEdits('insert', [line.trim()
      ? { range: { startLineNumber: pos.lineNumber, startColumn: end, endLineNumber: pos.lineNumber, endColumn: end }, text: '\n' + text }
      : { range: { startLineNumber: pos.lineNumber, startColumn: 1, endLineNumber: pos.lineNumber, endColumn: end }, text }])
    ed.focus()
    return true
  }

  // New figure: the picker needs the paper's pictures and whether the main file already loads subcaption.
  async function openNewFigure(): Promise<void> {
    await flush()
    const mainText = mainDoc === activePath && editorRef.current?.getModel() ? editorRef.current.getModel()!.getValue() : await window.api.editor.readFile(fullName, mainDoc).catch(() => '')
    const pics: string[] = []
    const walk = (nodes: FileTreeNode[]): void => nodes.forEach((n) => (n.type === 'dir' ? walk(n.children ?? []) : IMAGE_EXT.test(n.path) && pics.push(n.path)))
    walk(tree ?? [])
    setNewFigure({ pictures: pics.sort(), pkg: subfigurePackage(mainText) })
  }
  const openNewFigureRef = useRef(openNewFigure)

  // \usepackage{pkg} into the main file when `has` says it isn't loaded. When the main file is the one open, into the
  // editor (one inserted line, undoable): writing it to disk behind the editor would be lost at the next autosave.
  async function ensurePackage(pkg: string, has: (text: string) => boolean, options?: string): Promise<void> {
    const ed = editorRef.current
    const m = ed?.getModel()
    if (mainDoc === activePath && ed && m && viewKind === 'text') {
      const before = m.getValue()
      if (has(before)) return
      const after = addPackage(before, pkg, options)
      let i = 0
      while (i < before.length && before[i] === after[i]) i++
      const at = m.getPositionAt(i)
      ed.executeEdits('package', [{ range: { startLineNumber: at.lineNumber, startColumn: at.column, endLineNumber: at.lineNumber, endColumn: at.column }, text: after.slice(i, i + after.length - before.length) }])
      return
    }
    await flush()
    const text = await window.api.editor.readFile(fullName, mainDoc).catch(() => null)
    if (text !== null && !has(text)) await window.api.editor.writeFile(fullName, mainDoc, addPackage(text, pkg, options))
  }

  // New table: inline at the cursor, or as tables/<slug>.tex with \input at the cursor (then opened, previewed on its own).
  // booktabs is added to the main file when its rules are wanted and it isn't loaded.
  async function openNewTable(): Promise<void> {
    await flush()
    const mainText = mainDoc === activePath && editorRef.current?.getModel() ? editorRef.current.getModel()!.getValue() : await window.api.editor.readFile(fullName, mainDoc).catch(() => '')
    setNewTable({ needsBooktabs: !hasBooktabs(mainText) })
  }
  const openNewTableRef = useRef(openNewTable)
  openNewTableRef.current = openNewTable
  async function createTable(t: NewTable): Promise<string | null> {
    const text = tableGrid(t.rows, t.cols, { wide: t.wide, header: t.header, booktabs: t.booktabs, label: `tab:${t.slug}`, caption: t.caption })
    const path = `tables/${t.slug}.tex`
    if (t.asFile) {
      try { await window.api.editor.createFile(fullName, path) } catch (e) {
        return (e as Error).message.includes('EXISTS') ? `${path} already exists: pick another name` : (e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')
      }
      await window.api.editor.writeFile(fullName, path, text)
      if (activePath && viewKind === 'text' && !figureFileRef.current && /\.tex$/i.test(activePath)) insertInput(path)
    } else if (!insertOwnLines(text, 'the table')) return 'Open a .tex file and put the cursor where the table goes'
    if (t.booktabs) await ensurePackage('booktabs', hasBooktabs)
    await flush()
    setNewTable(null)
    if (t.asFile) {
      setTree((await window.api.editor.open(fullName)).tree)
      openFile(path)
      setSaveState(`Created ${path} — it is previewed on its own; ${keyHint('compile', 'Compile')} previews it again after a change`)
    } else setSaveState(`Inserted a ${t.rows} × ${t.cols} table labelled tab:${t.slug}`)
    refreshChanges()
    return null
  }
  openNewFigureRef.current = openNewFigure

  // Writes figures/<slug>.tex from the picker (figureGrid), adds subcaption to the main file if sub-captions need it,
  // puts \input for it at the cursor if asked, then opens it, which previews it on its own.
  async function createFigure(f: NewFigure): Promise<string | null> {
    const path = `figures/${f.slug}.tex`
    try {
      await window.api.editor.createFile(fullName, path)
    } catch (e) {
      return (e as Error).message.includes('EXISTS') ? `figures/${f.slug}.tex already exists: pick another name` : (e as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')
    }
    await window.api.editor.writeFile(fullName, path, figureGrid(f.rows, f.cols, { wide: f.wide, subcaptions: f.subcaptions, label: `fig:${f.slug}`, caption: f.caption, pictures: f.pictures, spans: f.spans, style: newFigure?.pkg === 'subcaption' ? 'subcaption' : 'subfig' }))
    if (f.insert) insertInput(path)
    // sub-captions: subfig (IEEEtran's recommendation) unless the paper already loads one of the two (they clash)
    if (f.subcaptions) await ensurePackage('subfig', (t) => subfigurePackage(t) !== null, SUBFIG_OPTIONS)
    await flush()
    setNewFigure(null)
    setTree((await window.api.editor.open(fullName)).tree)
    refreshChanges()
    openFile(path)
    setSaveState(`Created ${path} — it is previewed on its own; ${keyHint('compile', 'Compile')} previews it again after a change`)
    return null
  }

  // Adds \bibliographystyle and \bibliography before \end{document} of the document being compiled.
  async function addBibliographyToMain(bibFile: string): Promise<void> {
    const ed = editorRef.current
    try {
      if (mainDoc === activePath && ed?.getModel()) {
        const model = ed.getModel()!
        ed.executeEdits('bibliography', [{ range: model.getFullModelRange(), text: useBibtex(model.getValue(), bibFile) }])
      } else {
        await flush()
        await window.api.editor.writeFile(fullName, mainDoc, useBibtex(await window.api.editor.readFile(fullName, mainDoc), bibFile))
        refreshChanges()
      }
      setSaveState(`Added the bibliography to ${mainDoc} — press ${keyHint('compile', 'Compile')} to compile`)
    } catch (e) {
      setSaveState(`Couldn't add the bibliography: ${(e as Error).message}`)
    }
  }

  function jumpTo(file: string | null, line: number | null): void {
    if (!file || !line || !tree || !hasFile(tree, file)) return
    if (file === activePath) reveal(line)
    else { pendingJump.current = line; openFile(file) }
  }

  const onMount: OnMount = (ed, monaco) => {
    editorRef.current = ed
    monacoRef.current = monaco
    // Ctrl + wheel changes the text size (the same A− / A+ steps, remembered); Monaco's own handler would scroll
    ed.getDomNode()?.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); e.stopPropagation(); stepFont(e.deltaY < 0 ? 1 : -1) }, { passive: false, capture: true })
    // switching to the Diff or History pane unmounts the editor: forget it, so nothing later calls a disposed model
    ed.onDidDispose(() => { if (editorRef.current === ed) editorRef.current = null })
    applyMarkers()
    if (pendingJump.current) { reveal(pendingJump.current); pendingJump.current = null }
    setDecoTick((n) => n + 1)
    if (afterMount.current) { const f = afterMount.current; afterMount.current = null; f() }
    if (pendingSelect.current) { const p = pendingSelect.current; pendingSelect.current = null; applySelection(p.startLine, p.endLine, p.text, p.prefer) }
    ed.onDidChangeCursorSelection((e) => {
      actionsRef.current.editorSelection(e.reason)
      setCursorLine(e.selection.positionLineNumber)
      setCursorCol(e.selection.positionColumn)
      const m = ed.getModel()
      setSelWords(m && !e.selection.isEmpty() && /\.(tex|sty|cls)$/i.test(m.uri.path) && m.getValueLengthInRange(e.selection) < 300000 ? wordCount(m.getValueInRange(e.selection)) : 0)
    })
    // Right-click → Insert equation, or Modify equation when the click is inside one (checked only then: it scans the file);
    // on a misspelled word, Spelling suggestions… at the top
    const isTex = ed.createContextKey<boolean>('gpTex', false)
    const inMath = ed.createContextKey<boolean>('gpInMath', false)
    const onMisspelling = ed.createContextKey<boolean>('gpMisspelling', false)
    const onGrammar = ed.createContextKey<boolean>('gpGrammar', false)
    const checkMath = (pos: { lineNumber: number; column: number } | null): void => {
      const m = ed.getModel()
      const tex = !!m && /\.(tex|sty|cls)$/i.test(m.uri.path)
      isTex.set(tex)
      inMath.set(!!(tex && pos && mathAt(m!.getValue(), m!.getOffsetAt(pos))))
      const under = (owner: string): boolean => !!(m && pos && monaco.editor.getModelMarkers({ resource: m.uri, owner }).some((k) =>
        (k.startLineNumber < pos.lineNumber || (k.startLineNumber === pos.lineNumber && k.startColumn <= pos.column)) &&
        (k.endLineNumber > pos.lineNumber || (k.endLineNumber === pos.lineNumber && pos.column <= k.endColumn))))
      onMisspelling.set(under(SPELL_SOURCE))
      onGrammar.set(under(GRAMMAR_SOURCE))
    }
    // Monaco's menu labels are fixed, so the words themselves can't be menu items: this opens the lightbulb's list at the word
    ed.addAction({ id: 'gp.spellSuggestions', label: 'Spelling suggestions…', precondition: 'gpMisspelling', contextMenuGroupId: 'navigation', contextMenuOrder: 0, run: () => ed.trigger('menu', 'editor.action.quickFix', {}) })
    ed.addAction({ id: 'gp.grammarSuggestions', label: 'Grammar suggestions…', precondition: 'gpGrammar', contextMenuGroupId: 'navigation', contextMenuOrder: 1, run: () => ed.trigger('menu', 'editor.action.quickFix', {}) })
    ed.onMouseDown((e) => { if (e.event.rightButton) checkMath(e.target.position ?? ed.getPosition()) })
    ed.onKeyDown((e) => { if (e.browserEvent.key === 'ContextMenu' || (e.shiftKey && e.browserEvent.key === 'F10')) checkMath(ed.getPosition()) })
    // the editor commands that have a shortcut set in Settings (none by default): run the one that matches, if it applies here
    ed.onKeyDown((e) => {
      for (const [id, actions] of EDITOR_SHORTCUTS) {
        if (!isShortcut(e.browserEvent, id)) continue
        checkMath(ed.getPosition()) // the "is this a .tex file / is the cursor in math" flags are otherwise only set when the menu opens
        const action = actions.map((a) => ed.getAction(a)).find((a) => a?.isSupported())
        if (!action) return
        e.preventDefault(); e.stopPropagation()
        void action.run()
        return
      }
    })
    const openEquation = (): void => {
      const m = ed.getModel()
      const sel = ed.getSelection()
      if (!m || !sel) return
      const text = m.getValue()
      const from = m.getOffsetAt(sel.getStartPosition())
      const span = mathAt(text, from)
      if (span) {
        const body = text.slice(span.bodyStart, span.bodyEnd)
        const lead = body.match(/^\s*/)![0]
        const trail = body.slice(lead.length).match(/\s*$/)![0]
        setEquation({ initial: body.trim(), display: span.display, env: span.env, modify: true, from: span.bodyStart, to: span.bodyEnd, lead, trail })
      } else {
        const line = m.getLineContent(sel.startLineNumber)
        const outside = line.slice(0, sel.startColumn - 1) + (sel.endLineNumber === sel.startLineNumber ? line.slice(sel.endColumn - 1) : '')
        setEquation({ initial: m.getValueInRange(sel), display: !outside.trim(), modify: false, from, to: m.getOffsetAt(sel.getEndPosition()), lead: '', trail: '' })
      }
    }
    // Insert figure / equation reference: "Figure~\ref{}" at the cursor, then the label list (only figure / equation labels)
    const insertRef = (text: string, kind: 'figure' | 'equation'): void => {
      const sel = ed.getSelection()
      if (!sel) return
      ed.executeEdits('ref', [{ range: sel, text }])
      const p = ed.getPosition()!
      ed.setPosition({ lineNumber: p.lineNumber, column: p.column - 1 }) // between the braces
      suggestLabelsOf(kind)
      ed.focus()
      ed.trigger('ref', 'editor.action.triggerSuggest', {})
    }
    ed.addAction({ id: 'gp.newTable', label: 'New table…', precondition: 'gpTex', contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 96.5, run: () => { openNewTableRef.current() } })
    ed.addAction({ id: 'gp.newFigure', label: 'New figure…', precondition: 'gpTex', contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 96, run: () => { openNewFigureRef.current() } })
    ed.addAction({ id: 'gp.insertFigureRef', label: 'Insert figure reference', precondition: 'gpTex', contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 97, run: () => insertRef(String.raw`Figure~\ref{}`, 'figure') })
    ed.addAction({ id: 'gp.insertEquationRef', label: 'Insert equation reference', precondition: 'gpTex', contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 97.5, run: () => insertRef(String.raw`Equation~\eqref{}`, 'equation') })
    ed.addAction({ id: 'gp.insertEquation', label: 'Insert equation…', precondition: 'gpTex && !gpInMath', contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 98, run: openEquation })
    ed.addAction({ id: 'gp.modifyEquation', label: 'Modify equation…', precondition: 'gpInMath', contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 98, run: openEquation })
    ed.addAction({ id: 'gp.addComment', label: 'Add comment', contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 99, run: () => startCommentRef.current() })
  }

  useEffect(applyMarkers, [result])

  // ✓ in the equation dialog: a modified equation keeps its delimiters and spacing; a new one goes in as $…$ or as a
  // numbered equation on lines of its own.
  function applyEquation(body: string, display: boolean): void {
    const eq = equation
    setEquation(null)
    const ed = editorRef.current
    const m = ed?.getModel()
    if (!eq || !ed || !m || (!body && !eq.modify)) { ed?.focus(); return }
    let text = eq.lead + body + eq.trail
    if (!eq.modify) {
      const start = m.getPositionAt(eq.from)
      const line = m.getLineContent(start.lineNumber)
      const indent = line.match(/^\s*/)![0]
      if (!display) text = '$' + body + '$'
      else {
        const end = m.getPositionAt(eq.to)
        const nl = '\n' + indent
        const before = line.slice(0, start.column - 1).trim() ? nl : '' // mid-line: the equation still gets lines of its own
        const after = m.getLineContent(end.lineNumber).slice(end.column - 1).trim() ? nl : ''
        text = before + String.raw`\begin{equation}` + nl + '  ' + body.split('\n').join(nl + '  ') + nl + String.raw`\end{equation}` + after
      }
    }
    const a = m.getPositionAt(eq.from)
    const b = m.getPositionAt(eq.to)
    ed.executeEdits('equation', [{ range: { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }, text }])
    ed.focus()
  }

  useEffect(() => setUsages({}), [result])

  // Clicking "Citation `x' undefined": find every place x is still cited. One → go there; several → list them under the problem.
  // ponytail: the search is line by line, so a \cite{…} broken across lines is missed
  async function showUsages(message: string, pattern: string): Promise<void> {
    await flush() // the search reads the files on disk
    const r = await window.api.tools.search(fullName, pattern, { caseSensitive: true, wholeWord: false, regex: true }).catch(() => null)
    const hits = (r?.files ?? []).flatMap((f) => f.matches.map((m) => ({ file: f.file, line: m.line, col: m.col, length: m.length })))
    setUsages((u) => ({ ...u, [message]: hits }))
    if (hits.length === 1) openAt(hits[0].file, hits[0].line, hits[0].col, hits[0].length)
    else if (!hits.length) setSaveState(usagePattern(message) ? 'Not used anywhere any more — compile again to clear the warning' : 'No \\usepackage for it in the paper (another package loads it)')
  }

  useEffect(() => { window.api.store.getSyncSelections().then(setSyncOn).catch(() => {}) }, [])

  useEffect(() => {
    window.api.compile.onStatus(setCompileStatus)
    return () => window.api.compile.offStatus()
  }, [])

  // capture phase so it works wherever focus is, and Monaco never sees a browser "save" shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isShortcut(e, 'compile')) {
        e.preventDefault()
        actionsRef.current.compile()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Re-reads the tree and open file after pull/merge/abort changed the working tree.
  async function reloadFromDisk(): Promise<void> {
    const nodes = (await window.api.editor.open(fullName)).tree
    setTree(nodes)
    const keep = activePath && hasFile(nodes, activePath) ? activePath : preferredFile(nodes)
    if (keep) openFile(keep)
    refreshChanges()
    refreshComments() // a pull may have brought new comments
  }

  // Silent tree + change-count refresh when coming back from another window (never touches the open file).
  useEffect(() => {
    if (!tree) return
    const onFocus = (): void => {
      window.api.editor.open(fullName).then((r) => setTree(r.tree)).catch(() => {})
      refreshChanges()
      refreshComments()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [fullName, tree !== null])

  // Background fetch + SHA compare drives the Pull button's pending-updates dot. Failures (offline,
  // expired token) are ignored here — the next explicit Save/Pull surfaces them properly.
  useEffect(() => {
    if (!tree || isDraft || conflicts) return // tree is set once the clone has finished
    const check = (): void => {
      if (busyRef.current) return
      window.api.papers.checkSync(fullName)
        .then((r) => { if (r.status === 'ok') setBehind(r.behind) })
        .catch(() => {})
    }
    check()
    const t = setInterval(check, 2 * 60_000)
    return () => clearInterval(t)
  }, [fullName, tree !== null, isDraft, conflicts])

  // Re-runs the device flow after a 401, then resumes whatever failed.
  async function reconnect(): Promise<void> {
    try {
      const flow = await window.api.auth.startDeviceFlow()
      setReauth({ code: flow.userCode })
      window.api.auth.onUpdate((update) => {
        window.api.auth.offUpdate()
        if (update.status === 'success') {
          setReauth(null)
          if (retryRef.current === 'pull') actionsRef.current.pull()
          else actionsRef.current.save(true)
        } else {
          setReauth({})
          setSaveState(update.message)
        }
      })
    } catch {
      setSaveState('Could not reach GitHub. Check your connection.')
    }
  }

  useEffect(() => () => { window.api.auth.cancel(); window.api.auth.offUpdate() }, [])

  async function save(resume = false): Promise<void> {
    // first push of a draft creates a private GitHub repo — make that an explicit choice
    if (isDraft && !resume) { setConfirmPublish(true); return }
    setSaveState(isDraft ? 'Publishing…' : 'Saving…')
    busyRef.current = true
    try {
      await flush() // so the commit sees the latest text
      const r = await window.api.editor.save(fullName, message.trim() || 'Update paper')
      if (r.published) setIsDraft(false)
      setSaveState(
        r.rejected ? `${r.rejected.author} pushed${r.rejected.message ? ` "${r.rejected.message}"` : ' newer changes'} ${new Date(r.rejected.at).toLocaleString()}. Your changes are committed locally — pull to merge, then push again.`
        : r.failedInvites.length ? `Published, but couldn't invite: ${r.failedInvites.join(', ')}`
        : r.published ? 'Published to GitHub ✓'
        : r.savedLocally ? 'Saved ✓ (the example paper stays on this computer)'
        : r.pushed ? 'Pushed ✓' : 'Nothing to save'
      )
      if (r.pushed || r.savedLocally) setMessage('')
    } catch (e) {
      const m = (e as Error).message
      setSaveState(
        m.includes('AUTH_EXPIRED') ? 'Session expired — reconnect GitHub to continue'
        : m.includes('MERGE_IN_PROGRESS') ? 'Finish resolving the merge conflicts first'
        : m.includes('NAME_TAKEN') ? `${fullName} already exists on GitHub — pick another name`
        : m.includes('NOT_A_PAPER') ? "Not saved: this repository isn't marked as a paper on GitHub. Its owner needs to give it the topic \"quillpass\"."
        : m.includes('OTHER_ACCOUNT') ? `Not published: this draft was started as ${fullName.split('/')[0]}. Sign in to GitHub with that account to publish it.`
        : m.includes('NOT_LABELLED') ? "Not finished: the repository was created on GitHub, but the paper isn't there yet. Publish again to go on."
        : m.includes('NOT_PUBLISHED') ? 'Not published'
        : m.includes('NOT_PUSHED') ? "Saved on this computer, but GitHub didn't get it. Pull, then try again."
        : m.includes('LOCAL_CLONE_EXISTS') ? 'A local clone with this name already exists — delete it first'
        : `Save failed: ${m}`
      )
      if (m.includes('AUTH_EXPIRED')) { retryRef.current = 'save'; setReauth({}) }
    } finally {
      busyRef.current = false
      refreshChanges()
      reloadHistory() // a save, a pull or a merge adds commits
    }
  }

  async function pull(): Promise<void> {
    setSaveState('Pulling…')
    busyRef.current = true
    try {
      await flush() // a pending edit then counts as "dirty" instead of being clobbered
      const r = await window.api.editor.pull(fullName)
      if (r.status === 'updated' || r.status === 'up-to-date') setBehind(false)
      if (r.status === 'updated' && r.from !== r.to) {
        showArrived(r.from, r.to, false)
      }
      if (r.status === 'updated' || r.status === 'conflict') await reloadFromDisk()
      if (r.status === 'conflict') setConflicts(r.files)
      setSaveState(
        r.status === 'updated' ? 'Pulled latest changes ✓'
        : r.status === 'up-to-date' ? 'Already up to date'
        : r.status === 'dirty' ? 'You have unsaved changes — Save & push first, then pull'
        : r.status === 'conflict' ? `Conflicts in ${r.files.length} file${r.files.length === 1 ? '' : 's'} — resolve them to finish the merge`
        : `Can't merge automatically${r.files.length ? ` (${r.files.join(', ')})` : ''} — nothing was changed. Resolve it on GitHub.`
      )
    } catch (e) {
      const m = (e as Error).message
      setSaveState(m.includes('AUTH_EXPIRED') ? 'Session expired — reconnect GitHub to continue' : `Pull failed: ${m}`)
      if (m.includes('AUTH_EXPIRED')) { retryRef.current = 'pull'; setReauth({}) }
    } finally {
      busyRef.current = false
      refreshChanges()
      reloadHistory() // a save, a pull or a merge adds commits
    }
  }

  // The Diff pane on a given span, or on the unsaved changes when none is given (or on the latest save when nothing is unsaved).
  // A pending edit is written to disk first so the diff sees it.
  async function openDiff(spec?: DiffSpec): Promise<void> {
    await flush()
    const status = await window.api.editor.changes(fullName).catch(() => changes)
    setChanges(status)
    reloadHistory()
    const head = commits?.[0]
    setDiffSpec(spec ?? (status && status.changed > 0 ? { from: head?.oid ?? null, to: WORKING } : head ? { from: head.parents[0] ?? null, to: head.oid } : { from: null, to: WORKING }))
    setPane('diff')
  }
  function openPane(next: 'editor' | 'diff' | 'history'): void {
    if (next === 'diff') { openDiff(diffSpec ?? undefined); return }
    if (next === 'history') reloadHistory()
    setPane(next)
  }

  // After History replaced the files with an older version: back to the editor on the restored files.
  async function restored(changed: boolean, label: string): Promise<void> {
    setPane('editor'); reloadHistory()
    await reloadFromDisk()
    refreshChanges()
    setSaveState(changed ? `Restored "${label}" as a new revision — press Save & push to share it` : 'The paper already matches that version — nothing changed')
  }

  // The banner after a pull or a resolved merge: the incoming commits (not the merge commit itself) and who made them.
  function showArrived(from: string, to: string, merged: boolean): void {
    window.api.history.between(fullName, from, to).then((all) => {
      const cs = all.filter((c) => !/^Merge origin\//.test(c.message))
      if (cs.length) setPulled({ from, to, count: cs.length, authors: [...new Set(cs.map((c) => c.login))], merged })
    }).catch(() => {})
  }

  async function mergeFinished(merge?: { from: string; to: string }): Promise<void> {
    setConflicts(null)
    await reloadFromDisk()
    if (merge) showArrived(merge.from, merge.to, true)
    await save(true) // pushes the merge commit; handles auth expiry / a further rejection like any save
  }

  async function mergeAborted(): Promise<void> {
    setConflicts(null)
    await reloadFromDisk()
    setSaveState('Merge aborted — your local changes are unchanged')
  }

  actionsRef.current = { save, pull, compile, editorSelection: onEditorSelection }

  const errors = result?.messages.filter((m) => m.severity === 'error').length ?? 0
  const warnings = result?.messages.filter((m) => m.severity === 'warning').length ?? 0
  const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
  const problems = result?.messages ?? []

  async function openPdf(): Promise<void> {
    try { await window.api.compile.openPdf(fullName) } catch (e) { setCompileError(`Couldn't open the PDF: ${(e as Error).message}`) }
  }

  if (error) {
    return (
      <div style={{
        width: '100vw', height: '100vh', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', background: 'var(--cb)',
        color: 'var(--ct)', gap: 12, fontFamily: "'IBM Plex Sans', system-ui, sans-serif"
      }}>
        <div>Couldn't open {fullName}</div>
        <div style={{ fontSize: 12, color: 'var(--cm)' }}>{error}</div>
        <button onClick={onBack} style={{
          marginTop: 8, padding: '0 16px', height: 34, borderRadius: 7,
          border: '1px solid var(--cr)', background: 'transparent', color: 'var(--cm)', cursor: 'pointer', ...backButtonLayout
        }}><BackIcon />{guest ? 'Back' : 'Back to papers'}</button>
      </div>
    )
  }

  return (
    <div style={{
      width: '100vw', height: '100vh', display: 'flex', flexDirection: 'column',
      background: 'var(--cb)', color: 'var(--ct)', fontFamily: "'IBM Plex Sans', system-ui, sans-serif"
    }}>
      <div style={{ height: 40, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '0 14px', background: 'var(--cs)', borderBottom: '1px solid var(--cr)', position: 'relative', zIndex: 30 }}>
        <button onClick={onBack} title={guest ? 'Back to the sign-in screen' : 'Back to My Papers'} style={{ background: 'none', border: 'none', color: 'var(--cm)', cursor: 'pointer', fontSize: 12.5, fontFamily: 'inherit', padding: 0, ...backButtonLayout }}><BackIcon />{guest ? 'Sign in' : 'My Papers'}</button>
        <div style={{ width: 1, height: 16, background: 'var(--cr)' }} />
        <span title={fullName} style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{fullName.split('/')[1] ?? fullName}</span>
        <span title="Every paper is saved on one branch" style={{ fontSize: 10.5, fontFamily: "'JetBrains Mono', monospace", color: 'var(--ca)', background: 'rgba(232,168,58,.13)', borderRadius: 4, padding: '2px 7px' }}>main</span>
        <StatusPill status={workflow} onChange={changeWorkflow} />
        {workflowMsg && <span style={{ fontSize: 11.5, color: 'var(--error)' }}>{workflowMsg}</span>}
        <span style={{ flex: 1 }} />
        <div role="tablist" style={{ display: 'flex', border: '1px solid var(--cr)', borderRadius: 7, overflow: 'hidden', flexShrink: 0 }}>
          {([['editor', 'Editor'], ['diff', 'Diff'], ['history', 'History']] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={pane === id} onClick={() => openPane(id)} style={{ height: 28, padding: '0 16px', border: 'none', borderLeft: id === 'editor' ? 'none' : '1px solid var(--cr)', background: pane === id ? 'var(--ca)' : 'transparent', color: pane === id ? 'var(--pt)' : 'var(--cm)', fontSize: 12.5, fontWeight: pane === id ? 600 : 400, cursor: 'pointer', fontFamily: 'inherit' }}>{label}</button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        <ThemeToggle />
        <div style={{ width: 1, height: 16, background: 'var(--cr)' }} />
        <CollaboratorBar fullName={fullName} login={login} isDraft={isDraft} />
        <div style={{ width: 1, height: 16, background: 'var(--cr)' }} />
        <button onClick={onSettings} title="Settings" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, borderRadius: 7, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--cm)', cursor: 'pointer' }}>
          <svg width="14" height="14" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
            <line x1="1" y1="4" x2="14" y2="4" /><circle cx="10" cy="4" r="1.6" fill="currentColor" stroke="none" />
            <line x1="1" y1="7.5" x2="14" y2="7.5" /><circle cx="5" cy="7.5" r="1.6" fill="currentColor" stroke="none" />
            <line x1="1" y1="11" x2="14" y2="11" /><circle cx="9" cy="11" r="1.6" fill="currentColor" stroke="none" />
          </svg>
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}${deleting.type === 'dir' ? '/' : ''}?`}
          message={deleting.type === 'dir'
            ? `This deletes the folder ${deleting.path} and the ${filesUnder(deleting)} file${filesUnder(deleting) === 1 ? '' : 's'} in it from your computer. It leaves GitHub once you Save & push, and stays in the paper history, so it can be recovered.`
            : `This deletes ${deleting.path} from your computer. It leaves GitHub once you Save & push, and stays in the paper history, so it can be recovered.` +
              (deleting.usedBy?.length ? ` It is still used — ${deleting.usedBy.slice(0, 6).join(', ')}${deleting.usedBy.length > 6 ? ` and ${deleting.usedBy.length - 6} more` : ''} — and those lines won't compile until you change them.` : '')}
          confirmLabel="Delete"
          onConfirm={() => { const n = deleting; setDeleting(null); deleteNode(n) }}
          onCancel={() => setDeleting(null)}
        />
      )}
      {tabMenu && (
        <div role="menu" aria-label="Tab" onMouseDown={(e) => e.stopPropagation()}
          style={{ position: 'fixed', left: Math.min(tabMenu.x, window.innerWidth - 250), top: Math.min(tabMenu.y, window.innerHeight - 110), zIndex: 150, minWidth: 200, background: 'var(--sel)', border: '1px solid var(--border2)', borderRadius: 6, boxShadow: '0 6px 20px rgba(0,0,0,.45)', padding: 4 }}>
          {([
            ['Close', () => closeFileTab(tabMenu.path)],
            [`Close all except ${tabLabels(tabs)[tabMenu.path] ?? tabMenu.path}`, () => closeOtherTabs(tabMenu.path)],
            ['Close all', () => closeAllTabs()]
          ] as [string, () => void][]).map(([label, run]) => (
            <button key={label} role="menuitem" onClick={() => { setTabMenu(null); run() }}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--ct)', font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap' }}>{label}</button>
          ))}
        </div>
      )}
      {menu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ position: 'fixed', left: Math.min(menu.x, window.innerWidth - 190), top: Math.min(menu.y, window.innerHeight - 250), zIndex: 150, minWidth: 170, background: 'var(--sel)', border: '1px solid var(--border2)', borderRadius: 6, boxShadow: '0 6px 20px rgba(0,0,0,.45)', padding: 4 }}
        >
          {([
            ['New file', () => setNewFile({ name: dirOf(menu.node) ? `${dirOf(menu.node)}/` : '', error: null })],
            ['New folder', () => setNewFile({ name: dirOf(menu.node) ? `${dirOf(menu.node)}/` : '', error: null, folder: true })],
            ['Add files…', () => { addFiles(dirOf(menu.node)) }],
            ['Paste image', () => { startPasteImage(dirOf(menu.node)) }]
          ] as [string, () => void][]).map(([label, run]) => (
            <button key={label} onClick={() => { setMenu(null); run() }}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--ct)', font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>{label}</button>
          ))}
          {menu.node && (
            <>
              <div style={{ height: 1, background: 'var(--border2)', margin: '4px 0' }} />
              <button onClick={() => { const n = menu.node!; setMenu(null); setNewFile({ name: n.path, error: null, folder: n.type === 'dir', rename: n.path }) }}
                style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--ct)', font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>Rename…</button>
              {menu.node.type === 'file' && (
                <button onClick={() => { const n = menu.node!; setMenu(null); duplicateFile(n.path) }}
                  style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--ct)', font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>Duplicate</button>
              )}
              {menu.node.type === 'file' && /^[^/]+\.tex$/i.test(menu.node.path) && (
                <button onClick={() => { const n = menu.node!; setMenu(null); if (pinnedMain === n.path) unsetMain(); else void setAsMain(n.path) }}
                  title={pinnedMain === menu.node.path ? 'Go back to compiling whichever document was opened last' : 'Always compile this document, whichever file is open'}
                  style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--ct)', font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>{pinnedMain === menu.node.path ? 'Unset main file' : 'Set as main file'}</button>
              )}
              {menu.node.type === 'file' && IMAGE_EXT.test(menu.node.path) && (
                <button onClick={() => { const n = menu.node!; setMenu(null); insertFigure(n.path) }} title="A figure that includes this image, at the cursor of the open .tex file"
                  style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--ct)', font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>Insert as figure</button>
              )}
              {menu.node.type === 'file' && clipImage && /\.(png|jpe?g)$/i.test(menu.node.path) && (
                <button onClick={() => { const n = menu.node!; setMenu(null); askReplace(n.path) }} title="Overwrite this image with the one on the clipboard; its name, and so every reference to it, stays the same"
                  style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--ct)', font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>Replace with clipboard image</button>
              )}
              <button onClick={() => { const n = menu.node; setMenu(null); setDeleting(n) }}
                style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--error)', font: '13px sans-serif', padding: '6px 12px', cursor: 'pointer', borderRadius: 4 }}>Delete{menu.node.type === 'dir' ? ' folder' : ''}</button>
            </>
          )}
        </div>
      )}
      {equation && (
        <EquationDialog initial={equation.initial} initialDisplay={equation.display} env={equation.env} modify={equation.modify}
          onDone={applyEquation} onCancel={() => { setEquation(null); editorRef.current?.focus() }} />
      )}
      {newTable && (
        <NewTableDialog needsBooktabs={newTable.needsBooktabs} mainDoc={mainDoc}
          insertInto={activePath && viewKind === 'text' && !figureFile && /\.tex$/i.test(activePath) ? activePath : null}
          onCreate={createTable} onCancel={() => setNewTable(null)} />
      )}
      {newFigure && (
        <NewFigureDialog pictures={newFigure.pictures} needsSubfig={newFigure.pkg === null} mainDoc={mainDoc}
          insertInto={activePath && viewKind === 'text' && !figureFile && /\.tex$/i.test(activePath) ? activePath : null}
          onCreate={createFigure} onCancel={() => setNewFigure(null)} />
      )}
      {replacing && (
        <ConfirmDialog
          title={`Replace ${replacing.slice(replacing.lastIndexOf('/') + 1)}?`}
          message={`This overwrites ${replacing} with the image on the clipboard. Its name stays the same, so every \\includegraphics and \\ref of it keeps working. The old picture stays in the paper history, so it can be recovered.`}
          confirmLabel="Replace"
          onConfirm={() => replaceImage(replacing)}
          onCancel={() => setReplacing(null)}
        />
      )}
      {bibPrompt && (
        <ConfirmDialog
          title={bibPrompt.manual ? 'Use your .bib file?' : 'Add the bibliography?'}
          message={bibPrompt.manual
            ? `This paper's reference list is typed by hand (a thebibliography list), so it never reads ${bibPrompt.bibFile} and citations to it would show as [?]. Replace that list with a BibTeX bibliography that reads ${bibPrompt.bibFile}? (Its hand-typed entries are removed from ${mainDoc}.)`
            : `Nothing in this paper prints a bibliography yet, so citations would show as [?]. Add a bibliography style and ${bibPrompt.bibFile} before the end of ${mainDoc}?`}
          confirmLabel={bibPrompt.manual ? 'Replace the list' : 'Add bibliography'}
          onConfirm={() => { const b = bibPrompt.bibFile; setBibPrompt(null); addBibliographyToMain(b) }}
          onCancel={() => setBibPrompt(null)}
        />
      )}
      {askTrust && (
        <ConfirmDialog
          title="Do you trust this paper?"
          message={`Compiling runs the LaTeX in ${fullName}, and a harmful paper could use that to read files on this computer and send them to someone. Compile it only if you trust everyone who can edit it. Quillpass asks once per paper.`}
          confirmLabel="Trust and compile"
          onConfirm={() => { setAskTrust(false); window.api.compile.trust(fullName).then(() => { setTrustTick((n) => n + 1); actionsRef.current.compile() }).catch((e: Error) => setCompileError(`Compile failed: ${e.message}`)) }}
          onCancel={() => setAskTrust(false)}
        />
      )}
      {confirmPublish && (
        <ConfirmDialog
          title="Publish to GitHub?"
          message={`This creates the private GitHub repository ${fullName} and pushes this paper to it.${invitees.length ? ` It also sends the invitations you chose for this paper: ${invitees.join(', ')} will be able to read and edit it.` : ''}`}
          confirmLabel="Publish"
          onConfirm={() => { setConfirmPublish(false); save(true) }}
          onCancel={() => setConfirmPublish(false)}
        />
      )}
      {reauth?.code && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', zIndex: 100,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{
            width: 400, background: 'var(--cs)', border: '1px solid var(--cr)', borderRadius: 14,
            padding: 28, textAlign: 'center'
          }}>
            <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Reconnect GitHub</div>
            <div style={{ fontSize: 13, color: 'var(--cm)', lineHeight: 1.5, marginBottom: 18 }}>
              GitHub just opened in your browser. Enter this code there to continue:
            </div>
            <div style={{
              fontFamily: "'JetBrains Mono', monospace", fontSize: 34, fontWeight: 700, letterSpacing: 4,
              color: 'var(--ca)', background: 'var(--ce)', border: '1px solid var(--cr)', borderRadius: 10,
              padding: '14px 0', marginBottom: 14, userSelect: 'all'
            }}>{reauth.code}</div>
            <div style={{ fontSize: 12, color: 'var(--cm)', marginBottom: 18 }}>
              Your {retryRef.current === 'pull' ? 'pull' : 'save'} resumes automatically once you've authorized.
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button
                onClick={() => { navigator.clipboard?.writeText(reauth.code ?? '').catch(() => {}) }}
                style={{ height: 32, padding: '0 16px', borderRadius: 7, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct)', fontSize: 12.5, cursor: 'pointer' }}
              >Copy code</button>
              <button
                onClick={() => { window.api.auth.cancel(); window.api.auth.offUpdate(); setReauth({}) }}
                style={{ height: 32, padding: '0 16px', borderRadius: 7, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--cm)', fontSize: 12.5, cursor: 'pointer' }}
              >Cancel</button>
            </div>
          </div>
        </div>
      )}
      <div style={{ width: sideW, flexShrink: 0, display: 'flex', minHeight: 0 }}>
        <div role="tablist" aria-orientation="vertical" aria-label="Sidebar panels"
          onKeyDown={(e) => {
            const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
            if (!step) return
            e.preventDefault()
            const i = (SIDE_PANELS.findIndex(([id]) => id === side) + step + SIDE_PANELS.length) % SIDE_PANELS.length
            pickSide(SIDE_PANELS[i][0])
            ;(e.currentTarget.children[i] as HTMLElement).focus()
          }}
          style={{ width: SIDE_STRIP, flexShrink: 0, borderRight: '1px solid var(--cr)', display: 'flex', flexDirection: 'column', alignItems: 'stretch', paddingTop: 4, gap: 2 }}>
          {SIDE_PANELS.map(([id, label, icon]) => (
            <button key={id} role="tab" aria-selected={side === id} tabIndex={side === id ? 0 : -1} title={label} onClick={() => pickSide(id)} style={{
              height: 46, border: 'none', borderLeft: `2px solid ${side === id ? 'var(--ca)' : 'transparent'}`, background: side === id ? 'var(--sel)' : 'transparent',
              color: side === id ? 'var(--ct)' : 'var(--cm)', cursor: 'pointer', fontFamily: 'inherit', padding: 0,
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3
            }}>
              <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true"><path d={icon} stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span style={{ fontSize: 9.5, lineHeight: 1 }}>{label}</span>
            </button>
          ))}
        </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {side === 'files' && (<>
        <div style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--cm)' }}>Files</span>
          <div style={{ display: 'flex', gap: 2 }}>
            <button onClick={() => setNewFile(newFile && !newFile.folder ? null : { name: selectedDir ? `${selectedDir}/` : '', error: null })} disabled={!tree || !!conflicts} title="New file" style={{
              width: 24, height: 24, borderRadius: 5, border: 'none', background: newFile && !newFile.folder ? 'var(--sel)' : 'transparent', color: 'var(--cm)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0
            }}>
              <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2.5 1.2h4.3l2.7 2.7v6.9h-7z M6 5.4v3.2 M4.4 7h3.2" stroke="currentColor" strokeWidth="1.1" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button onClick={() => setNewFile(newFile?.folder ? null : { name: selectedDir ? `${selectedDir}/` : '', error: null, folder: true })} disabled={!tree || !!conflicts} title="New folder" style={{
              width: 24, height: 24, borderRadius: 5, border: 'none', background: newFile?.folder ? 'var(--sel)' : 'transparent', color: 'var(--cm)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0
            }}>
              <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M1.2 3.2h3.3l1 1.2h5.3v5.6h-9.6z M6 5.9v2.6 M4.7 7.2h2.6" stroke="currentColor" strokeWidth="1.1" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button onClick={() => addFiles(selectedDir ?? '')} disabled={!tree || !!conflicts} title="Add files from your computer (images, .bib, …)" style={{
              width: 24, height: 24, borderRadius: 5, border: 'none', background: 'transparent', color: 'var(--cm)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0
            }}>
              <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M6 8.6V1.8M3.4 4.2L6 1.6l2.6 2.6 M1.8 8.4v1.8h8.4V8.4" stroke="currentColor" strokeWidth="1.1" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button onClick={refreshFiles} disabled={!tree || !!conflicts} title="Refresh file list" style={{
              width: 24, height: 24, borderRadius: 5, border: 'none', background: 'transparent', color: 'var(--cm)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0
            }}>
              <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M10 6a4 4 0 1 1-1.2-2.85M10 1.5v2.2H7.8" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button onClick={openFolder} title="Open folder in Explorer / Finder" style={{
              width: 24, height: 24, borderRadius: 5, border: 'none', background: 'transparent', color: 'var(--cm)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0
            }}>
              <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M1 3.2h3.4l1 1.1H11v5.7H1z" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
        {newFile && (
          <div style={{ padding: '0 12px 8px' }}>
            <input
              autoFocus
              value={newFile.name}
              onChange={(e) => setNewFile({ ...newFile, name: e.target.value, error: null })}
              onKeyDown={(e) => { if (e.key === 'Enter') createFile(); else if (e.key === 'Escape') setNewFile(null) }}
              placeholder={newFile.paste ? 'figures/plot.png' : newFile.folder ? 'figures/plots' : 'sections/intro.tex'}
              style={{
                width: '100%', height: 28, padding: '0 8px', fontSize: 12, borderRadius: 6,
                border: `1px solid ${newFile.error ? 'var(--error)' : 'var(--cr)'}`, background: 'var(--ce)', color: 'var(--ct)', outline: 'none'
              }}
            />
            <div style={{ fontSize: 10.5, marginTop: 4, lineHeight: 1.4, color: newFile.error ? 'var(--error)' : 'var(--cm)' }}>
              {newFile.error ?? (newFile.paste ? 'Enter to save the pasted image here · Esc to cancel · it is saved as PNG' : newFile.rename ? 'Enter to rename · Esc to cancel · type a different folder to move it · comments on it follow' : newFile.folder ? 'Enter to create · Esc to cancel · an empty folder is only saved to GitHub once it has a file in it' : 'Enter to create · Esc to cancel · .tex is added if you leave off an extension')}
            </div>
          </div>
        )}
        <div
          style={{ flex: 1, overflow: 'auto', outline: dragPath && dropOver === '' ? '1px dashed var(--ca)' : 'none', outlineOffset: -2 }}
          onDragOver={(e) => { if (dragPath && moveTarget(dragPath, '')) { e.preventDefault(); setDropOver('') } }}
          onDrop={(e) => { if (dragPath && moveTarget(dragPath, '')) { e.preventDefault(); dropInto('') } }}
          tabIndex={-1} // focusable, so Ctrl+V reaches it: pastes an image into the highlighted folder (or the top level)
          onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v' && tree && !conflicts && !newFile) { e.preventDefault(); startPasteImage(selectedDir ?? '') } }}
          onClick={() => setSelectedDir(null)} onContextMenu={(e) => { if (tree && !conflicts) { e.preventDefault(); setSelectedDir(null); setMenu({ x: e.clientX, y: e.clientY, node: null }) } }}>
          {tree ? <Tree nodes={tree} main={{ path: mainDoc, pinned: pinnedMain === mainDoc }} activePath={activePath} onOpen={openFile} selectedDir={selectedDir} onSelectDir={setSelectedDir} collapsed={collapsed} onToggle={toggleFolder} dnd={{ dragging: dragPath, over: dropOver, start: setDragPath, end: () => { setDragPath(null); setDropOver(null) }, hover: setDropOver, drop: dropInto }} onContext={(node, e) => { if (conflicts) return; e.preventDefault(); e.stopPropagation(); if (node.type === 'dir') setSelectedDir(node.path); setMenu({ x: e.clientX, y: e.clientY, node }) }} /> : (
            <div style={{ padding: 12, fontSize: 12, color: 'var(--cm)' }}>Cloning repo…</div>
          )}
        </div>
        <PaperPackages fullName={fullName} watch={[tree, result, activePath?.endsWith('.tex') ? content : null]} />
        </>)}
        {side === 'outline' && (
          <OutlinePanel fullName={fullName} rootFile={mainDoc} activePath={activePath} activeText={content} cursorLine={cursorLine} treeVersion={tree} onJump={(file, line) => jumpTo(file, line)} />
        )}
        {side === 'search' && (
          <SearchPanel
            fullName={fullName}
            onOpen={(file, line, col, length) => openAt(file, line, col, length)}
            beforeReplace={flush}
            afterReplace={() => { reloadFromDisk() }}
          />
        )}
        {side === 'refs' && (
          <RefsPanel fullName={fullName} refreshKey={blameTick} onJump={(file, line) => jumpTo(file, line)} onCite={insertCite} beforeChange={flush} afterAdd={() => { reloadFromDisk() }} />
        )}
        {side === 'figures' && (
          <FiguresPanel key={trustTick} fullName={fullName} refreshKey={blameTick} onJump={(file, line) => jumpTo(file, line)} onInsert={insertFigure} onInsertRef={(l) => insertFigureRef(l)} onInsertInput={insertInput} onNewFigure={() => { openNewFigure() }} onOpen={openFile} onReplace={askReplace} onDelete={askDeleteFile} onStatus={setSaveState} />
        )}
        {side === 'tables' && (
          <TablesPanel key={trustTick} fullName={fullName} refreshKey={blameTick} onJump={(file, line) => jumpTo(file, line)} onOpen={openFile} onInsertRef={(l) => insertFigureRef(l, 'Table')} onInsertInput={insertInput} onNewTable={() => { openNewTable() }} onDelete={askDeleteFile} />
        )}
        {side === 'equations' && (
          <EquationsPanel key={trustTick} fullName={fullName} refreshKey={blameTick} onJump={(file, line) => jumpTo(file, line)} onInsertRef={(l) => insertFigureRef(l, 'Eq.', 'eqref')} onStatus={setSaveState} />
        )}
        {side === 'todos' && (
          <TodosPanel fullName={fullName} refreshKey={blameTick} threads={threads} onJump={(file, line) => jumpTo(file, line)} onOpenThread={(t) => { showPane('comments'); selectThread(t) }} />
        )}
        <div style={{ padding: 10, borderTop: '1px solid var(--cr)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Commit message (optional)"
            style={{
              height: 28, padding: '0 8px', fontSize: 12, borderRadius: 6,
              border: '1px solid var(--cr)', background: 'var(--ce)', color: 'var(--ct)'
            }}
          />
          {changes && (
            <div style={{ fontSize: 11, color: changes.changed > 0 || (!isDraft && changes.unpushed) ? 'var(--ca)' : 'var(--cm)' }}>
              {changes.changed > 0
                ? `● ${plural(changes.changed, 'file')} changed${!isDraft && changes.unpushed ? ' · earlier commits unpushed' : ''}`
                : isDraft ? 'Not on GitHub yet'
                : isExample ? 'Nothing unsaved'
                : changes.unpushed ? '↑ Commits not pushed yet'
                : 'No changes to push'}
            </div>
          )}
          <button onClick={() => save()} disabled={!tree || !!conflicts} title={isDraft || isExample ? undefined : "Commits your changes and pushes them to GitHub. It also puts the paper's topics (quillpass, gitpaper) back if they are missing, and gives versions named in GitPaper their new names there."} style={{
            height: 30, borderRadius: 6, border: 'none', background: '#2563eb',
            color: '#fff', fontSize: 12, cursor: 'pointer'
          }}>{isDraft ? 'Publish to GitHub' : isExample ? 'Save' : 'Save & push'}</button>
          {!isDraft && !isExample && (
            <button onClick={pull} disabled={!tree || !!conflicts} style={{
              height: 30, borderRadius: 6, border: '1px solid var(--cr)', background: 'transparent',
              color: 'var(--ct2)', fontSize: 12, cursor: 'pointer'
            }}>Pull{behind && <span title="New commits on GitHub" style={{
              display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: 'var(--ca)', marginLeft: 6
            }} />}</button>
          )}
          {saveState && <div style={{ fontSize: 11, color: 'var(--cm)' }}>{saveState}</div>}
          {selWords > 0 && <div title="Words in the selection (text only: no commands, maths or comments)" style={{ fontSize: 11, color: 'var(--ct2)' }}>{selWords.toLocaleString()} word{selWords === 1 ? '' : 's'} selected</div>}
          {reauth && !reauth.code && (
            <button onClick={reconnect} style={{
              height: 28, borderRadius: 6, border: '1px solid var(--ca)', background: 'transparent',
              color: 'var(--ca)', fontSize: 12, cursor: 'pointer'
            }}>Reconnect GitHub</button>
          )}
        </div>
      </div>
      </div>
      <div onMouseDown={startSideResize} onDoubleClick={resetSideWidth} title="Drag to resize the sidebar; double-click for its usual width"
        style={{ width: 6, flexShrink: 0, cursor: 'col-resize', background: 'var(--cr)' }} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{
          height: 40, flexShrink: 0, borderBottom: '1px solid var(--cr)', padding: '0 12px',
          display: 'flex', alignItems: 'center', gap: 10
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
            <button
              onClick={() => compile()}
              disabled={!tree || !!conflicts}
              title={`Compile${keyFor('compile') ? ` (${keyFor('compile')})` : ''} — saves to disk and rebuilds the PDF; doesn't commit or push`}
              style={{
                height: 28, padding: '0 12px', borderRadius: 6, border: '1px solid var(--cr)',
                background: 'transparent', color: 'var(--ct)', fontSize: 12, cursor: 'pointer', flexShrink: 0
              }}
            >{compiling ? 'Compiling…' : '▶ Compile'}</button>
            <span style={{
              fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              color: compileError || (!compiling && errors > 0) ? 'var(--error)' : 'var(--cm)'
            }}>
              {compiling ? compileStatus
                : compileError ? compileError
                : result ? (result.ok ? `Compiled ✓ in ${result.seconds}s` : `${plural(errors, 'error')}`) +
                  (warnings ? ` · ${plural(warnings, 'warning')}` : '')
                : figureFile ? `${keyHint('compile', 'Compile')} to preview this ${isolatedTable ? 'table' : 'figure'} on its own (with ${mainDoc}'s preamble)` : `${keyHint('compile', 'Compile')} to compile ${mainDoc}`}
            </span>
            {!compiling && (result ? result.hasPdf : previewHasPdf) && (
              <button onClick={openPdf} style={{
                height: 28, padding: '0 10px', borderRadius: 6, border: '1px solid var(--cr)',
                background: 'transparent', color: 'var(--ct2)', fontSize: 12, cursor: 'pointer', flexShrink: 0
              }}>Open PDF</button>
            )}
            {blameOn && blame && [...new Set(Object.values(blame.commits).map((c) => c.login))].slice(0, 5).map((l) => (
              <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--ct2)', flexShrink: 0 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: BLAME_COLORS[blameColor(l)] }} />{nameOf(l)}
              </span>
            ))}
          </div>
        </div>
        {pulled && pane === 'editor' && (
          <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '7px 14px', background: 'var(--cs)', borderBottom: '1px solid var(--cr)', fontSize: 12.5 }}>
            <span style={{ color: 'var(--ca)', fontWeight: 600 }}>{pulled.merged ? 'Merged' : 'Pulled'} {pulled.count} commit{pulled.count === 1 ? '' : 's'}</span>
            <span style={{ color: 'var(--ct2)', display: 'flex', alignItems: 'center', gap: 8 }}>from {pulled.authors.map((l) => (
              <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: BLAME_COLORS[blameColor(l)] }} />{nameOf(l)}</span>
            ))}</span>
            <button onClick={() => openDiff({ from: pulled.from, to: pulled.to, label: pulled.merged ? 'What the merge brought in' : 'Changes since your last pull' })} style={{ height: 24, padding: '0 10px', borderRadius: 6, border: '1px solid var(--ca)', background: 'transparent', color: 'var(--ca)', fontSize: 12, cursor: 'pointer' }}>View changes</button>
            <span style={{ flex: 1 }} />
            <button onClick={() => setPulled(null)} title="Dismiss" style={{ border: 'none', background: 'none', color: 'var(--cm)', fontSize: 15, cursor: 'pointer' }}>×</button>
          </div>
        )}
        {pane === 'history' ? (
          <div style={{ flex: 1, minHeight: 0 }}>
            <HistoryPane fullName={fullName} commits={commits} versions={namedVersions} reload={reloadHistory} selectedOid={historySel} onSelect={setHistorySel} onViewDiff={openDiff} beforeRestore={flush} onRestored={restored} nameTick={nameTick} />
          </div>
        ) : pane === 'diff' ? (
          <div style={{ flex: 1, minHeight: 0 }}>
            <DiffPane fullName={fullName} spec={diffSpec} onSpec={(sp) => setDiffSpec(sp)} commits={commits} versions={namedVersions} />
          </div>
        ) : (
        <>
        {tabs.length > 0 && !conflicts && (() => {
          const labels = tabLabels(tabs)
          return (
            <div role="tablist" aria-label="Open files" className="gp-scroll"
              style={{ height: 30, flexShrink: 0, display: 'flex', alignItems: 'stretch', overflowX: 'auto', overflowY: 'hidden', background: 'var(--cb)', borderBottom: '1px solid var(--cr)' }}>
              {tabs.map((p) => {
                const on = p === activePath
                return (
                  <div key={p} role="tab" aria-selected={on} title={p}
                    onClick={() => { if (!on) openFile(p) }}
                    onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }}
                    onAuxClick={(e) => { if (e.button === 1) closeFileTab(p) }} // middle click closes, as in a browser
                    onContextMenu={(e) => { e.preventDefault(); setTabMenu({ x: e.clientX, y: e.clientY, path: p }) }}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 6px 0 12px', flexShrink: 0, cursor: on ? 'default' : 'pointer', fontSize: 12, whiteSpace: 'nowrap', borderRight: '1px solid var(--cr)', background: on ? 'var(--cp)' : 'transparent', color: on ? 'var(--ct)' : 'var(--cm)', boxShadow: on ? 'inset 0 -2px 0 var(--ca)' : 'none' }}>
                    {labels[p]}
                    <button aria-label={`Close ${p}`} title="Close (middle-click also closes)" onClick={(e) => { e.stopPropagation(); closeFileTab(p) }}
                      style={{ width: 18, height: 18, borderRadius: 4, border: 'none', background: 'transparent', color: 'var(--cm)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', padding: 0 }}>×</button>
                  </div>
                )
              })}
            </div>
          )
        })()}
        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div
          style={{ flex: 1, minWidth: 0 }}
          onDragOverCapture={(e) => { if (hasImage(e.dataTransfer.files, e.dataTransfer.items)) e.preventDefault() }}
          onDropCapture={(e) => { const f = imageFiles(e.dataTransfer.files); if (f.length) { e.preventDefault(); e.stopPropagation(); insertImages(f, e.clientX, e.clientY) } }}
          onPasteCapture={(e) => { const f = imageFiles(e.clipboardData.files); if (f.length) { e.preventDefault(); e.stopPropagation(); insertImages(f) } }}
        >
        {conflicts ? (
          <ConflictResolver fullName={fullName} files={conflicts} onResolved={mergeFinished} onAborted={mergeAborted} />
        ) : activePath && viewKind !== 'text' ? (
          <FileViewer fullName={fullName} path={activePath} kind={viewKind} version={tree} onStatus={setSaveState} onReplace={askReplace} />
        ) : activePath ? (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 26, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '0 12px', borderBottom: '1px solid var(--cr)', background: 'var(--cp)', fontSize: 11.5, color: 'var(--cm)', whiteSpace: 'nowrap' }}>
            <span style={{ color: 'var(--ct)', fontFamily: "'JetBrains Mono', monospace", overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{activePath}</span>
            <span title="Files are read and saved as UTF-8">UTF-8</span>
            <span style={{ flex: 1 }} />
            {(() => { const n = threads.filter((t) => !t.resolved && t.anchor.file === activePath).length; return n > 0 && <span title="Open comments on this file" style={{ color: 'var(--ca)' }}>● {n} comment{n === 1 ? '' : 's'}</span> })()}
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }} title="Editor text size">
              <button onClick={() => stepFont(-1)} disabled={fontSize <= 9} aria-label="Smaller text" style={{ width: 20, height: 18, borderRadius: 4, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct2)', cursor: 'pointer', fontSize: 11, padding: 0 }}>A−</button>
              <span style={{ minWidth: 18, textAlign: 'center', fontFamily: "'JetBrains Mono', monospace" }}>{fontSize}</span>
              <button onClick={() => stepFont(1)} disabled={fontSize >= 28} aria-label="Larger text" style={{ width: 20, height: 18, borderRadius: 4, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct2)', cursor: 'pointer', fontSize: 11, padding: 0 }}>A+</button>
            </span>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", minWidth: 78, textAlign: 'right' }}>Ln {cursorLine}, Col {cursorCol}</span>
          </div>
          <div style={{ flex: 1, minHeight: 0 }}>
          <MonacoEditor
            key={activePath}
            path={activePath}
            language={languageFor(activePath)}
            theme={monacoTheme}
            value={content}
            onChange={onChange}
            onMount={onMount}
            options={{ minimap: { enabled: false }, fontFamily: EDITOR_FONT, fontSize, wordWrap: 'on', wrappingIndent: 'same', glyphMargin: true }}
          />
          </div>
          </div>
        ) : (
          <div style={{ padding: 24, fontSize: 12, color: 'var(--cm)' }}>Select a file to edit</div>
        )}
        </div>
        <div onMouseDown={(e) => startResize('preview', e)} onDoubleClick={() => toggleFold('preview')} title={paneWidth.preview > 0 ? 'Drag to resize the preview; drag it away or double-click to fold it' : 'Drag out, or double-click, to show the preview'} style={{ width: 6, flexShrink: 0, cursor: 'col-resize', background: 'var(--cr)' }} />
        {shown('preview') > 0 && (
          <>
            <div style={{ width: shown('preview'), flexShrink: 0, minWidth: 0, overflow: 'hidden' }}>
              <PdfPreview fullName={fullName} version={pdfVersion} figure={figureFile} figureTitle={isolatedTable ? 'Table preview' : 'Figure preview'} onAvailable={setPreviewHasPdf} onReverse={figureFile ? undefined : jumpFromPdf} onGoToCursor={figureFile ? undefined : goToCursor} onPdfSelect={figureFile ? undefined : (s) => fromPdf(s)} onAddComment={figureFile ? undefined : addCommentFromPdf} target={figureFile ? null : syncTarget} markers={figureFile ? [] : markers} onMarkerClick={(id) => { const t = threads.find((x) => x.id === id); if (t) { showPane('comments'); selectThread(t) } }} />
            </div>
          </>
        )}
        <div onMouseDown={(e) => startResize('comments', e)} onDoubleClick={() => toggleFold('comments')} title={paneWidth.comments > 0 ? 'Drag to resize the comments; drag them away or double-click to fold' : 'Drag out, or double-click, to show the comments'} style={{ width: 6, flexShrink: 0, cursor: 'col-resize', background: 'var(--cr)' }} />
        {shown('comments') > 0 && (
          <div style={{ width: shown('comments'), flexShrink: 0, minWidth: 0, overflow: 'hidden' }}>
            <CommentsPanel
              threads={threads} activeId={activeThread} staleIds={staleIds} composer={composer}
              canComment={!!activePath && !conflicts && viewKind === 'text'}
              onStartComposer={startComment} onCancelComposer={() => setComposer(null)}
              me={login} people={people} forMe={forMe} onEdit={editComment} onPost={postComment} onReply={replyTo} onSetResolved={setResolved} onDelete={deleteComment} onSelect={selectThread}
              onMarkRead={markSeen}
            />
          </div>
        )}
        </div>
        </>
        )}
        {problems.length > 0 && !conflicts && (
          <div style={{ flexShrink: 0, maxHeight: 200, display: 'flex', flexDirection: 'column', borderTop: '1px solid var(--cr)', background: 'var(--cb)' }}>
            <div
              onClick={() => setProblemsOpen((o) => !o)}
              style={{ padding: '6px 12px', fontSize: 12, cursor: 'pointer', color: 'var(--ct2)', display: 'flex', gap: 8, flexShrink: 0 }}
            >
              <span>{problemsOpen ? '▾' : '▸'}</span>
              <span>Problems — {plural(errors, 'error')}, {plural(warnings, 'warning')}</span>
            </div>
            {problemsOpen && (
              <div style={{ overflow: 'auto' }}>
                {problems.map((m, i) => {
                  // an undefined citation/reference: where it is still used; a package warning with no line: where it is loaded
                  const cited = usagePattern(m.message)
                  const pattern = cited ?? (!m.line ? packagePattern(m.message) : null)
                  const used = usages[m.message]
                  return (
                  <div
                    key={i}
                    onClick={() => (pattern ? showUsages(m.message, pattern) : jumpTo(m.file, m.line))}
                    title={cited ? 'Show where this is still used' : pattern ? 'Show where this package is loaded' : undefined}
                    style={{
                      display: 'flex', gap: 10, padding: '5px 12px', fontSize: 12, borderTop: '1px solid var(--cs)',
                      cursor: pattern || (m.file && m.line) ? 'pointer' : 'default'
                    }}
                  >
                    <span style={{ color: m.kind === 'package' ? '#a78bfa' : m.severity === 'error' ? 'var(--error)' : 'var(--ca)', flexShrink: 0 }}>●</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div>{m.message}</div>
                      {m.context && (
                        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: 'var(--cm)', whiteSpace: 'pre-wrap' }}>{m.context}</div>
                      )}
                      {used && used.length > 1 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                          <span style={{ color: 'var(--cm)', fontSize: 11, alignSelf: 'center' }}>{cited ? 'Used at' : 'Loaded at'}</span>
                          {used.map((u) => (
                            <button key={`${u.file}:${u.line}:${u.col}`} onClick={(e) => { e.stopPropagation(); openAt(u.file, u.line, u.col, u.length) }}
                              style={{ height: 20, padding: '0 8px', borderRadius: 4, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct2)', fontFamily: "'JetBrains Mono', monospace", fontSize: 11, cursor: 'pointer' }}
                            >{u.file}:{u.line}</button>
                          ))}
                        </div>
                      )}
                      {used && !used.length && <div style={{ color: 'var(--cm)', fontSize: 11, marginTop: 2 }}>{cited ? 'Not used anywhere any more — compile again to clear it' : 'No \\usepackage for it in the paper (another package loads it)'}</div>}
                    </div>
                    {m.file && (
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: 'var(--cm)', flexShrink: 0 }}>
                        {m.file}{m.line ? `:${m.line}` : ''}
                      </span>
                    )}
                    {m.kind === 'package' && (
                      <button
                        onClick={(e) => { e.stopPropagation(); compile() }}
                        disabled={compiling}
                        title="Try installing the missing package(s) and compiling again"
                        style={{ height: 20, padding: '0 8px', borderRadius: 4, border: '1px solid #a78bfa', background: 'transparent', color: '#a78bfa', fontSize: 11, cursor: 'pointer', flexShrink: 0 }}
                      >Retry install</button>
                    )}
                    {m.file && m.line && (
                      <button
                        onClick={(e) => { e.stopPropagation(); jumpTo(m.file, m.line) }}
                        style={{ height: 20, padding: '0 8px', borderRadius: 4, border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct2)', fontSize: 11, cursor: 'pointer', flexShrink: 0 }}
                      >Line {m.line}</button>
                    )}
                  </div>
                ) })}
              </div>
            )}
          </div>
        )}
      </div>
      </div>
      <HistoryBar
        commits={commits} versions={namedVersions} unsaved={changes?.changed ?? 0}
        activeOid={pane === 'history' ? historySel : pane === 'diff' && diffSpec && diffSpec.to !== WORKING ? diffSpec.to : null}
        onOpen={(c) => openDiff({ from: c.parents[0] ?? null, to: c.oid })}
        onNow={() => openDiff({ from: commits?.[0]?.oid ?? null, to: WORKING })}
        onNameVersion={() => { reloadHistory(); setNameTick((n) => n + 1); setPane('history') }}
        onFullLog={() => openPane('history')}
      />
    </div>
  )
}
