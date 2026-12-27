import { summarizePullAll } from '../../../shared/pullall'
import { WORKFLOW_META, WORKFLOW_ORDER } from './StatusPill'
import { Avatar } from './CommentsPanel'
import type { ActivityItem } from '../../../shared/types'
import { fullNameOf, githubProfile, nameOf, useNames } from '../names'
import { isExamplePerson } from '../../../shared/example'
import React, { useState, useEffect, useCallback, useRef } from 'react'
import type { GitHubUser, WorkflowStatus, Paper, QuillpassRepo } from '../../../shared/types'

// Raw shape returned by window.api.papers.list
type ApiPaper = QuillpassRepo & { meta: { workflowStatus: WorkflowStatus; lastSyncedAt: string | null }; local: boolean; hidden: boolean }

function toPaper(raw: ApiPaper): Paper {
  return {
    id: raw.id,
    full_name: raw.full_name,
    title: raw.description || raw.name.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    workflowStatus: raw.meta.workflowStatus,
    lastEditedAt: raw.updated_at,
    lastSyncedAt: raw.meta.lastSyncedAt,
    collaborators: [],
    draft: raw.draft,
    example: raw.example,
    local: raw.local,
    hidden: raw.hidden,
  }
}

// ─── Constants ────────────────────────────────────────────────────────────────

const AVATAR_COLORS = ['#3d7c5f', '#5a52b5', '#b5525a', '#4a86b0']


const BUILT_IN_TEMPLATES = [
  { key: 'blank',   label: 'Blank',       sub: 'Empty main.tex' },
  { key: 'article', label: 'Article',     sub: 'One column, filled-in example' },
  { key: 'ieee',    label: 'IEEE Conference', sub: 'IEEEtran, two-column' },
  { key: 'ieee-journal', label: 'IEEE Journal', sub: 'IEEEtran Transactions style' },
  { key: 'thesis',  label: 'Thesis',      sub: 'Report with chapters/' },
]

// ─── Helpers ─────────────────────────────────────────────────────────────────

function slugify(str: string): string {
  return str.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
}

function relativeTime(iso: string | null): string {
  if (!iso) return 'never'
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 60) return `${mins}m ago`
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`
  return `${Math.round(mins / (60 * 24))}d ago`
}

function isStale(iso: string | null, limitMinutes: number): boolean {
  if (!iso) return true
  return Date.now() - new Date(iso).getTime() > limitMinutes * 60 * 1000
}

function initials(login: string): string {
  return login.charAt(0).toUpperCase()
}

let startupPullDone = false // the start-up pull runs once per app launch, not every time the list is shown

function paperTitle(p: Paper): string {
  return p.title || p.full_name.split('/')[1]
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface Props {
  user: GitHubUser
  onOpenPaper: (fullName: string) => void
  onSettings: () => void
  startWithNewPaper?: boolean // arriving from the walkthrough's "Create a new paper"
}

interface CustomTemplate {
  key: string
  label: string
  sub: string
  repoUrl: string
}

interface ToastState {
  msg: string
  visible: boolean
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ProjectPicker({ user, onOpenPaper, onSettings, startWithNewPaper }: Props): React.JSX.Element {
  useNames()
  // Data
  const [papers, setPapers] = useState<Paper[]>([])
  const [loading, setLoading] = useState(true)
  const [pullingAll, setPullingAll] = useState(false)
  const [activity, setActivity] = useState<ActivityItem[]>([])   // "Recent activity": the newest commits across the papers

  // View state
  const [view, setView] = useState<'active' | 'published'>('active')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent')

  // Per-card open state
  const [menuOpenId, setMenuOpenId] = useState<number | null>(null)
  const [statusMenuOpenId, setStatusMenuOpenId] = useState<number | null>(null)
  const [inviteOpenId, setInviteOpenId] = useState<number | null>(null)
  const [inviteValue, setInviteValue] = useState('')
  const [checkingSyncId, setCheckingSyncId] = useState<number | null>(null)
  const [staleLimit, setStaleLimit] = useState(1440)            // minutes; the Settings threshold
  const [behindNames, setBehindNames] = useState<string[]>([])  // checked this session and GitHub is ahead

  // Workflow overrides (local, not yet persisted)
  const [workflowOverrides, setWorkflowOverrides] = useState<Record<number, WorkflowStatus>>({})

  // Confirm modals
  const [confirmRemovePaper, setConfirmRemovePaper] = useState<Paper | null>(null)
  const [removeInfo, setRemoveInfo] = useState<{ draft: boolean; changed: number; unpushed: boolean } | null>(null) // what removing the local copy would lose
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  type Where = 'all' | 'local' | 'remote' | 'hidden'
  const [where, setWhere] = useState<Where>(() => { try { const v = window.localStorage.getItem('gp.pickerWhere'); return v === 'local' || v === 'remote' || v === 'hidden' ? v : 'all' } catch { return 'all' } })
  const chooseWhere = (w: Where): void => { setWhere(w); try { window.localStorage.setItem('gp.pickerWhere', w) } catch { /* default next time */ } }
  const [confirmDeletePaper, setConfirmDeletePaper] = useState<Paper | null>(null)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')

  // New Paper modal
  const [newPaperOpen, setNewPaperOpen] = useState(false)
  const [newPaperMode, setNewPaperMode] = useState<'create' | 'existing'>('create')
  const [newPaperTitle, setNewPaperTitle] = useState('')
  const [newPaperRepo, setNewPaperRepo] = useState('')
  const [repoTouched, setRepoTouched] = useState(false)
  const [repoTaken, setRepoTaken] = useState(false)
  const [repoChecking, setRepoChecking] = useState(false)
  const [newPaperTemplate, setNewPaperTemplate] = useState('blank')
  const [newPaperInviteValue, setNewPaperInviteValue] = useState('')
  const [invitees, setInvitees] = useState<string[]>([])
  const [templatesExpanded, setTemplatesExpanded] = useState(false)
  const [addTemplateOpen, setAddTemplateOpen] = useState(false)
  const [addTemplateName, setAddTemplateName] = useState('')
  const [addTemplateRepo, setAddTemplateRepo] = useState('')
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>([])
  const [defaultTemplateKey, setDefaultTemplateKey] = useState('blank')
  const [existingRepoInput, setExistingRepoInput] = useState('')
  const [existingRepoError, setExistingRepoError] = useState('')
  const [creating, setCreating] = useState(false)
  const [addingExisting, setAddingExisting] = useState(false)

  // Toast
  const [toast, setToast] = useState<ToastState>({ msg: '', visible: false })
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const repoCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ─── Load papers ─────────────────────────────────────────────────────────

  const loadPapers = useCallback(async () => {
    setLoading(true)
    try {
      await window.api.papers.ensureExample().catch(() => false) // a new installation gets its example paper here, once
      const list = await window.api.papers.list(user.login)
      const loaded = list.map(toPaper)
      setPapers(loaded)
      // Fill in the avatar stacks in the background. Drafts have no repo, and listing needs push
      // access, so a failure just leaves that card's stack empty.
      const remote = loaded.filter((p) => !p.draft)
      const people = loaded.filter((p) => !p.draft || p.example) // the example paper has made-up collaborators too
      window.api.papers.activity(remote.filter((p) => !p.hidden).sort((a, b) => b.lastEditedAt.localeCompare(a.lastEditedAt)).map((p) => p.full_name)).then(setActivity).catch(() => setActivity([]))
      // Statuses live in each repo's status file — pull any newer ones into the cards.
      window.api.papers.refreshWorkflows(remote.map((p) => p.full_name)).then((found) => {
        setPapers((prev) => prev.map((p) => (found[p.full_name] ? { ...p, workflowStatus: found[p.full_name] } : p)))
        setWorkflowOverrides({}) // the refreshed values are now authoritative
      }).catch(() => {})
      Promise.allSettled(people.map(async (p) =>
        [p.full_name, await window.api.papers.listCollaborators(p.full_name)] as const
      )).then((results) => {
        const byName = new Map(results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])))
        setPapers((prev) => prev.map((p) => (byName.has(p.full_name) ? { ...p, collaborators: byName.get(p.full_name)! } : p)))
      })
    } catch {
      showToast('Failed to load papers')
    } finally {
      setLoading(false)
    }
  }, [user.login])

  useEffect(() => { loadPapers() }, [loadPapers])
  // once per launch: the "Pull all on startup" setting
  useEffect(() => {
    if (startupPullDone) return
    startupPullDone = true
    window.api.store.getPullAllOnStartup().then((on) => { if (on) pullAll(true) }).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (startWithNewPaper) openNewPaper() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    window.api.store.getStaleLimitMinutes().then(setStaleLimit).catch(() => {})
  }, [])

  // ─── Load templates from store ───────────────────────────────────────────

  useEffect(() => {
    window.api.store.getTemplates().then(({ custom, defaultKey }) => {
      setCustomTemplates(custom.map(t => ({ ...t, sub: 'Custom · this device only' })))
      // a saved default whose template no longer exists falls back to Blank
      const key = BUILT_IN_TEMPLATES.some(t => t.key === defaultKey) || custom.some(t => t.key === defaultKey) ? defaultKey : 'blank'
      setDefaultTemplateKey(key)
      setNewPaperTemplate(key)
    }).catch(() => {})
  }, [])

  // ─── Close popovers on outside click ────────────────────────────────────

  useEffect(() => {
    const handler = () => {
      setMenuOpenId(null)
      setStatusMenuOpenId(null)
      setInviteOpenId(null)
    }
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [])

  // ─── Toast ───────────────────────────────────────────────────────────────

  function showToast(msg: string, ms = 2600) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ msg, visible: true })
    toastTimerRef.current = setTimeout(() => setToast(t => ({ ...t, visible: false })), ms)
  }

  // Brings every downloaded paper up to date (never touching one with unsaved changes or needing a merge). `auto`: the
  // start-up run, which stays quiet when there was nothing to do.
  async function pullAll(auto = false) {
    setPullingAll(true)
    try {
      const items = await window.api.papers.pullAll()
      const ok = items.filter((i) => i.status === 'up-to-date' || i.status === 'updated').map((i) => i.fullName)
      setBehindNames((prev) => prev.filter((n) => !ok.includes(n)))
      const allQuiet = items.every((i) => i.status === 'up-to-date')
      if (!(auto && allQuiet)) showToast(summarizePullAll(items, (n) => { const p = papers.find((x) => x.full_name === n); return p ? paperTitle(p) : n }), 7000)
    } catch (e) {
      if (!auto || String(e).includes('AUTH_EXPIRED')) showToast(String(e).includes('AUTH_EXPIRED') ? 'Session expired — sign in again' : "Couldn't pull — are you online?")
    } finally {
      setPullingAll(false)
    }
  }

  // ─── Derived data ────────────────────────────────────────────────────────

  const enriched = papers.map(p => ({
    ...p,
    workflowStatus: workflowOverrides[p.id] ?? p.workflowStatus,
  }))

  // Where a paper lives: on this computer, only on GitHub, or hidden by the user (hidden ones show only under Hidden)
  const notHidden = enriched.filter(p => !p.hidden)
  const counts = {
    all: notHidden.length,
    local: notHidden.filter(p => p.local).length,
    remote: notHidden.filter(p => !p.local).length,
    hidden: enriched.filter(p => p.hidden).length,
  }
  const byWhere = where === 'hidden' ? enriched.filter(p => p.hidden)
    : where === 'local' ? notHidden.filter(p => p.local)
    : where === 'remote' ? notHidden.filter(p => !p.local)
    : notHidden

  const viewFiltered = byWhere.filter(p =>
    view === 'published' ? p.workflowStatus === 'published' : p.workflowStatus !== 'published'
  )

  const q = search.trim().toLowerCase()
  const filtered = q
    ? viewFiltered.filter(p =>
        paperTitle(p).toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.collaborators.some(c => c.login.toLowerCase().includes(q))
      )
    : viewFiltered

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === 'name') return paperTitle(a).localeCompare(paperTitle(b))
    return new Date(b.lastEditedAt).getTime() - new Date(a.lastEditedAt).getTime()
  })

  const activeCount = byWhere.filter(p => p.workflowStatus !== 'published').length
  const publishedCount = byWhere.filter(p => p.workflowStatus === 'published').length
  const isZeroState = !loading && papers.length === 0

  // ─── Actions ─────────────────────────────────────────────────────────────

  function openNewPaper() {
    setNewPaperOpen(true)
    setNewPaperMode('create')
    setNewPaperTitle('')
    setNewPaperRepo('')
    setRepoTouched(false)
    setRepoTaken(false)
    setNewPaperTemplate(defaultTemplateKey)
    setNewPaperInviteValue('')
    setInvitees([])
    setTemplatesExpanded(false)
    setAddTemplateOpen(false)
    setExistingRepoInput('')
    setExistingRepoError('')
  }

  function closeNewPaper() {
    setNewPaperOpen(false)
  }

  async function handleSetWorkflow(paperId: number, fullName: string, status: WorkflowStatus) {
    setWorkflowOverrides(prev => ({ ...prev, [paperId]: status }))
    setStatusMenuOpenId(null)
    try {
      await window.api.papers.setWorkflow(fullName, status)
      showToast(`Status updated to ${WORKFLOW_META[status].label}`)
    } catch (e) {
      setWorkflowOverrides(prev => { const next = { ...prev }; delete next[paperId]; return next }) // revert
      const m = String(e)
      showToast(
        m.includes('NO_WRITE_ACCESS') ? 'You need write access to change the status'
        : m.includes('STATUS_CONFLICT') ? 'Someone changed the status at the same time — try again'
        : 'Failed to update status'
      )
    }
  }

  // Real fetch + SHA compare against the local clone; refreshes the cached last-checked time.
  async function handleCheckSync(paper: Paper) {
    if (checkingSyncId === paper.id || paper.draft) return
    setCheckingSyncId(paper.id)
    try {
      const r = await window.api.papers.checkSync(paper.full_name)
      if (r.status === 'not-cloned') {
        showToast('Open this paper once to download it — then it can be checked')
      } else {
        setPapers(prev => prev.map(p => (p.id === paper.id ? { ...p, lastSyncedAt: r.checkedAt } : p)))
        setBehindNames(prev => (r.behind ? [...new Set([...prev, paper.full_name])] : prev.filter(n => n !== paper.full_name)))
        showToast(r.behind ? `"${paperTitle(paper)}" has new commits on GitHub — open it and Pull` : `"${paperTitle(paper)}" is up to date`)
      }
    } catch (e) {
      showToast(String(e).includes('AUTH_EXPIRED') ? 'Session expired — sign in again' : "Couldn't check — are you online?")
    } finally {
      setCheckingSyncId(null)
    }
  }

  // Asks what removing the local copy would lose before showing the confirmation.
  async function askRemove(p: Paper) {
    try {
      setRemoveInfo(await window.api.papers.localState(p.full_name))
    } catch {
      setRemoveInfo({ draft: !!p.draft, changed: 0, unpushed: false })
    }
    setConfirmRemovePaper(p)
  }

  async function handleRemove() {
    if (!confirmRemovePaper) return
    const p = confirmRemovePaper
    setConfirmRemovePaper(null)
    setRemoveInfo(null)
    try {
      await window.api.papers.remove(p.full_name)
      // a published paper stays in the list as "only on GitHub"; a draft had no other copy, so it is gone
      setPapers(prev => (p.draft ? prev.filter(x => x.id !== p.id) : prev.map(x => (x.id === p.id ? { ...x, local: false } : x))))
      showToast(p.example ? "Deleted the example paper from this computer" : p.draft ? `Deleted the draft "${paperTitle(p)}"` : `Removed "${paperTitle(p)}" from this computer — it is still on GitHub`)
    } catch {
      showToast('Failed to remove the local copy')
    }
  }

  async function handleDownload(p: Paper) {
    setDownloadingId(p.id)
    try {
      await window.api.papers.download(p.full_name)
      setPapers(prev => prev.map(x => (x.id === p.id ? { ...x, local: true, lastSyncedAt: new Date().toISOString() } : x)))
      showToast(`Downloaded "${paperTitle(p)}"`)
    } catch (e) {
      showToast(String(e).includes('AUTH_EXPIRED') ? 'Session expired — sign in again' : "Couldn't download — are you online?")
    } finally {
      setDownloadingId(null)
    }
  }

  async function handleHide(p: Paper, hide: boolean) {
    try {
      await (hide ? window.api.papers.hide(p.full_name) : window.api.papers.unhide(p.full_name))
      setPapers(prev => prev.map(x => (x.id === p.id ? { ...x, hidden: hide } : x)))
      showToast(hide ? `Hid "${paperTitle(p)}" — it's under Hidden` : `"${paperTitle(p)}" is back in your list`)
    } catch {
      showToast(hide ? 'Failed to hide the paper' : 'Failed to unhide the paper')
    }
  }

  async function handleDelete() {
    if (!confirmDeletePaper) return
    if (deleteConfirmText.trim() !== confirmDeletePaper.full_name) return
    const p = confirmDeletePaper
    setConfirmDeletePaper(null)
    setDeleteConfirmText('')
    try {
      if (!(await window.api.papers.delete(p.full_name))) return // cancelled
      setPapers(prev => prev.filter(x => x.id !== p.id))
      showToast(`Deleted ${p.full_name} on GitHub`)
    } catch (e) {
      console.error('Delete repo failed:', e)
      showToast('Failed to delete repository')
    }
  }

  function checkRepoName(repoName: string) {
    if (repoCheckTimerRef.current) clearTimeout(repoCheckTimerRef.current)
    if (!repoName.trim()) { setRepoTaken(false); return }
    repoCheckTimerRef.current = setTimeout(async () => {
      setRepoChecking(true)
      try {
        const taken = await window.api.papers.checkRepoName(user.login, repoName.trim())
        setRepoTaken(taken)
      } catch {
        setRepoTaken(false)
      } finally {
        setRepoChecking(false)
      }
    }, 400)
  }

  function handleTitleInput(val: string) {
    setNewPaperTitle(val)
    if (!repoTouched) {
      const slug = slugify(val)
      setNewPaperRepo(slug)
      checkRepoName(slug)
    }
  }

  function handleRepoInput(val: string) {
    setNewPaperRepo(val)
    setRepoTouched(true)
    checkRepoName(val)
  }

  async function handleCreate() {
    if (!newPaperTitle.trim() || !newPaperRepo.trim() || repoTaken || repoChecking) return
    setCreating(true)
    try {
      const customTpl = customTemplates.find(t => t.key === newPaperTemplate)
      await window.api.papers.create({
        name: newPaperRepo.trim(),
        description: newPaperTitle.trim(),
        templateKey: newPaperTemplate,
        templateRepoUrl: customTpl?.repoUrl,
        invitees,
      })
      await loadPapers()
      closeNewPaper()
      showToast(`"${newPaperTitle.trim()}" created as a local draft — pushed to GitHub on first save`)
    } catch (e) {
      const m = String(e)
      showToast(m.includes('DRAFT_EXISTS') ? 'A local draft with that name already exists'
        : m.includes('BAD_TEMPLATE') ? 'That template is not a GitHub repo address'
        : customTemplates.some(t => t.key === newPaperTemplate) ? "Couldn't download the template — is the repo public, and are you online?"
        : 'Failed to create paper')
    } finally {
      setCreating(false)
    }
  }

  async function handleAddExisting() {
    const raw = existingRepoInput.trim()
    if (!raw) return
    const urlMatch = raw.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i)
    const shortMatch = raw.match(/^([\w.-]+)\/([\w.-]+)$/)
    const m = urlMatch || shortMatch
    if (!m) {
      setExistingRepoError("Doesn't look like a GitHub repo — paste a URL or owner/repo")
      return
    }
    const fullName = `${m[1]}/${m[2].replace(/\.git$/i, '')}`
    const already = papers.find(p => p.full_name.toLowerCase() === fullName.toLowerCase())
    if (already?.hidden) { await handleHide(already, false); closeNewPaper(); return }
    if (already) {
      setExistingRepoError('This repo is already on your papers list.')
      return
    }
    setAddingExisting(true)
    try {
      const added = await window.api.papers.addExisting(fullName)
      if (!added) return // cancelled in the confirmation
      await loadPapers()
      closeNewPaper()
      showToast(added.tagged ? `"${fullName}" added` : `You can't change "${fullName}"'s topics on GitHub, so it won't appear in your list. Ask its owner to add it to Quillpass.`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('NOT_QUILLPASS_FORMAT')) {
        setExistingRepoError('This repo does not follow Quillpass project format.')
      } else {
        setExistingRepoError('Failed to add repository.')
      }
    } finally {
      setAddingExisting(false)
    }
  }

  function addInvitee() {
    const val = newPaperInviteValue.trim()
    if (!val || invitees.includes(val)) { setNewPaperInviteValue(''); return }
    setInvitees(prev => [...prev, val])
    setNewPaperInviteValue('')
  }

  async function handleSaveTemplate() {
    const label = addTemplateName.trim()
    const repoUrl = addTemplateRepo.trim()
    if (!label || !repoUrl) return
    try {
      const saved = await window.api.store.addTemplate(label, repoUrl)
      const t: CustomTemplate = { key: saved.key, label, sub: 'Custom · this device only', repoUrl }
      setCustomTemplates(prev => [...prev, t])
      setNewPaperTemplate(saved.key)
      setAddTemplateOpen(false)
      setAddTemplateName('')
      setAddTemplateRepo('')
    } catch (e) {
      showToast(String(e).includes('BAD_REPO') ? 'Enter a GitHub repo like owner/repo or https://github.com/owner/repo' : 'Failed to save template')
    }
  }

  async function handleSetDefault(key: string, e: React.MouseEvent) {
    e.stopPropagation()
    setDefaultTemplateKey(key)
    try {
      await window.api.store.setDefaultTemplate(key)
    } catch { /* ignore */ }
  }

  // ─── Inline styles ────────────────────────────────────────────────────────

  const s = {
    cb: 'var(--cb)',
    cs: 'var(--cs)',
    cr: 'var(--cr)',
    ca: 'var(--ca)',
    ca2: 'rgba(232,168,58,.13)',
    ct: 'var(--ct)',
    cm: 'var(--cm)',
    ce: 'var(--ce)',
    error: 'var(--error)',
  } as const

  const btnBase: React.CSSProperties = {
    border: 'none',
    cursor: 'pointer',
    fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
  }

  // ─── Render helpers ───────────────────────────────────────────────────────

  function renderTemplateCard(t: { key: string; label: string; sub: string; custom?: boolean }, isMore = false) {
    const active = newPaperTemplate === t.key
    const isDef = defaultTemplateKey === t.key
    return (
      <div
        key={t.key}
        onClick={() => setNewPaperTemplate(t.key)}
        style={{
          padding: '9px 8px', borderRadius: 7, cursor: 'pointer', textAlign: 'center',
          border: `1.5px solid ${active ? s.ca : s.cr}`,
          background: active ? s.ca2 : s.ce,
          color: active ? s.ca : s.ct,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 600 }}>{t.label}</div>
            {isMore && t.custom && (
              <span style={{
                fontSize: 8, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.03em',
                color: s.cm, border: `1px solid ${s.cr}`, borderRadius: 3, padding: '1px 4px',
              }}>Custom</span>
            )}
          </div>
          <span
            onClick={(e) => handleSetDefault(t.key, e)}
            title="Set as default template"
            style={{
              fontSize: 11, cursor: 'pointer', lineHeight: 1, flexShrink: 0,
              color: isDef ? s.ca : active ? 'rgba(232,168,58,.35)' : 'var(--border2)',
            }}
          >★</span>
        </div>
        <div style={{ fontSize: 10, color: s.cm, marginTop: 2 }}>{t.sub}</div>
      </div>
    )
  }

  function renderCard(p: Paper & { workflowStatus: WorkflowStatus }) {
    const wf = WORKFLOW_META[p.workflowStatus]
    const menuOpen = menuOpenId === p.id
    const statusMenuOpen = statusMenuOpenId === p.id
    const inviteOpen = inviteOpenId === p.id
    const checking = checkingSyncId === p.id
    const stale = isStale(p.lastSyncedAt, staleLimit)
    const behind = behindNames.includes(p.full_name)
    const remoteOnly = !p.local && !p.draft            // on GitHub, not on this computer
    const downloading = downloadingId === p.id

    const syncLabel = p.example
      ? 'Example — only on this computer'
      : p.draft
      ? 'Local draft — not on GitHub yet'
      : checking
      ? 'Checking…'
      : behind
      ? 'New commits on GitHub — open and Pull'
      : stale
      ? 'Not verified recently'
      : `Synced ${relativeTime(p.lastSyncedAt)}`

    return (
      <div
        key={p.id}
        onClick={() => onOpenPaper(p.full_name)}
        style={{
          background: remoteOnly ? 'var(--cp)' : s.cs, border: `1px ${remoteOnly ? 'dashed' : 'solid'} ${s.cr}`, borderRadius: 12,
          padding: 18, display: 'flex', flexDirection: 'column', gap: 12,
          cursor: 'pointer', position: 'relative', opacity: p.hidden ? 0.7 : 1,
        }}
      >
        {/* Title */}
        <div style={{ fontSize: 14.5, fontWeight: 600, color: s.ct, lineHeight: 1.35 }}>
          {paperTitle(p)}
        </div>

        {/* Repo + view-only badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 11, color: s.cm, fontFamily: "'JetBrains Mono', monospace" }}>
            {p.full_name}
          </div>
          {p.draft && (
            <span style={{
              fontSize: 9, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em',
              color: s.cm, border: `1px solid ${s.cr}`, borderRadius: 4, padding: '1px 5px',
            }}>{p.example ? 'Example' : 'Not pushed'}</span>
          )}
          {remoteOnly && (
            <span title="Not downloaded to this computer" style={{
              display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 9, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em',
              color: s.cm, border: `1px solid ${s.cr}`, borderRadius: 4, padding: '1px 5px',
            }}>
              <svg width="11" height="8" viewBox="0 0 14 10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 9h7a2.5 2.5 0 0 0 .3-4.98A3.5 3.5 0 0 0 4.1 3.6 2.7 2.7 0 0 0 3.5 9z" /></svg>
              GitHub only
            </span>
          )}
          {p.hidden && (
            <span style={{ fontSize: 9, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', color: s.cm, border: `1px solid ${s.cr}`, borderRadius: 4, padding: '1px 5px' }}>Hidden</span>
          )}
        </div>

        {/* Workflow status pill */}
        <div style={{ position: 'relative' }}>
          <button
            onClick={(e) => {
              e.stopPropagation()
              setStatusMenuOpenId(statusMenuOpen ? null : p.id)
              setMenuOpenId(null)
              setInviteOpenId(null)
            }}
            style={{
              ...btnBase, display: 'inline-flex', alignItems: 'center', gap: 5,
              padding: '2px 8px 2px 6px', borderRadius: 12, border: `1px solid ${s.cr}`,
              background: s.ce,
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: wf.color, flexShrink: 0 }} />
            <span style={{ fontSize: 10.5, fontWeight: 600, color: s.ct }}>{wf.label}</span>
            <svg width="7" height="7" viewBox="0 0 8 8" style={{ color: s.cm, flexShrink: 0 }}>
              <path d="M1 2.5l3 3 3-3" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {statusMenuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute', top: 26, left: 0, width: 172, background: s.cb,
                border: `1px solid ${s.cr}`, borderRadius: 9, padding: 5, zIndex: 60,
                boxShadow: '0 12px 40px rgba(0,0,0,.4)',
              }}
            >
              {WORKFLOW_ORDER.map(key => {
                const meta = WORKFLOW_META[key]
                const on = key === p.workflowStatus
                return (
                  <button
                    key={key}
                    onClick={(e) => { e.stopPropagation(); handleSetWorkflow(p.id, p.full_name, key) }}
                    style={{
                      ...btnBase, display: 'flex', alignItems: 'center', gap: 8,
                      width: '100%', textAlign: 'left', padding: '7px 10px', borderRadius: 6,
                      background: on ? 'rgba(255,255,255,.06)' : 'transparent',
                      color: s.ct, fontSize: 12,
                    }}
                  >
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: meta.color, flexShrink: 0 }} />
                    {meta.label}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Sync row — or, for a paper that is only on GitHub, a Download button */}
        {remoteOnly ? (
          <button
            onClick={(e) => { e.stopPropagation(); handleDownload(p) }}
            disabled={downloading}
            title="Download this paper to your computer"
            style={{ ...btnBase, alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 12px', borderRadius: 12, border: `1px solid ${s.ca}`, background: 'transparent', color: s.ca, fontSize: 11, fontWeight: 600, opacity: downloading ? 0.7 : 1 }}
          >
            {downloading ? (
              <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', border: `1.5px solid ${s.cr}`, borderTopColor: s.ca, animation: 'gp-spin .7s linear infinite' }} />
            ) : (
              <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M6 1.5v6.5M3.3 5.5L6 8.2l2.7-2.7M2 10.5h8" /></svg>
            )}
            {downloading ? 'Downloading…' : 'Download'}
          </button>
        ) : (
        <div
          onClick={(e) => { e.stopPropagation(); handleCheckSync(p) }}
          title="Check for updates from GitHub"
          style={{
            display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', alignSelf: 'flex-start',
            padding: '3px 8px 3px 7px', borderRadius: 12, border: `1px solid ${s.cr}`, background: s.ce,
            opacity: stale && !behind && !checking ? 0.75 : 1,
          }}
        >
          {checking ? (
            <span style={{
              display: 'inline-block', width: 9, height: 9, borderRadius: '50%',
              border: `1.5px solid ${s.cr}`, borderTopColor: s.cm,
              animation: 'gp-spin .7s linear infinite',
            }} />
          ) : behind ? (
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: s.ca, flexShrink: 0 }} />
          ) : stale ? (
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: s.cm, opacity: .5, flexShrink: 0 }} />
          ) : null}
          <span style={{ fontSize: 10.5, color: s.cm }}>{syncLabel}</span>
          {!p.draft && !checking && (
            <svg width="10" height="10" viewBox="0 0 12 12" style={{ color: s.cm, flexShrink: 0 }} aria-hidden="true">
              <path d="M10 6a4 4 0 1 1-1.2-2.85M10 1.5v2.2H7.8" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>
        )}

        {/* Footer row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {/* Avatar stack */}
            <div style={{ display: 'flex', alignItems: 'center' }}>
              {p.collaborators.map((c, i) => (
                <div
                  key={c.login}
                  title={isExamplePerson(c.login) ? nameOf(c.login) : `${fullNameOf(c.login)} — open GitHub profile`}
                  onClick={isExamplePerson(c.login) ? undefined : (e) => { e.stopPropagation(); window.open(githubProfile(c.login)) }}
                  style={{
                    width: 24, height: 24, borderRadius: '50%',
                    background: AVATAR_COLORS[i % AVATAR_COLORS.length],
                    border: `2px solid ${s.cs}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 9.5, color: '#fff', fontWeight: 700,
                    marginLeft: i === 0 ? 0 : -7, flexShrink: 0, cursor: isExamplePerson(c.login) ? 'default' : 'pointer',
                  }}
                >
                  {initials(c.login)}
                </div>
              ))}
            </div>

            {/* Invite button */}
              <div style={{ position: 'relative' }}>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setInviteOpenId(inviteOpen ? null : p.id)
                  setInviteValue('')
                  setMenuOpenId(null)
                }}
                title="Add collaborator"
                style={{
                  ...btnBase, width: 24, height: 24, borderRadius: '50%',
                  border: '1.5px dashed var(--border2)', background: 'transparent',
                  color: s.cm, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  padding: 0, flexShrink: 0,
                }}
              >
                <svg width="11" height="11" viewBox="0 0 11 11">
                  <path d="M5.5 1v9M1 5.5h9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </button>
        {inviteOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute', bottom: 30, left: 0, width: 236, background: s.cb,
              border: `1px solid ${s.cr}`, borderRadius: 10, padding: 14, zIndex: 50,
              boxShadow: '0 12px 40px rgba(0,0,0,.4)',
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 600, color: s.ct, marginBottom: 4 }}>Invite a collaborator</div>
            <div style={{ fontSize: 11, color: s.cm, lineHeight: 1.5, marginBottom: 9 }}>They can read and edit the whole paper once they accept.</div>
            <input
              value={inviteValue}
              onChange={(e) => setInviteValue(e.target.value)}
              placeholder="GitHub username"
              style={{
                width: '100%', height: 32, padding: '0 10px', borderRadius: 6,
                border: `1px solid ${s.cr}`, background: s.ce, color: s.ct,
                fontSize: 12, fontFamily: 'inherit', outline: 'none', marginBottom: 9, boxSizing: 'border-box',
              }}
            />
            <button
              onClick={async (e) => {
                e.stopPropagation()
                const val = inviteValue.trim()
                if (!val) return
                try {
                  const sent = await window.api.papers.inviteCollaborator(p.full_name, val)
                  if (sent) showToast(p.draft ? `${val} will be invited on first push` : `Invite sent to ${val}`)
                } catch (err) {
                  showToast(String(err).includes('USER_NOT_FOUND') ? `No GitHub user "${val}"` : 'Failed to send invite')
                }
                setInviteOpenId(null)
                setInviteValue('')
              }}
              style={{
                ...btnBase, width: '100%', height: 30, borderRadius: 6,
                background: s.ca, color: 'var(--pt)', fontWeight: 600, fontSize: 12,
              }}
            >
              Send invite
            </button>
          </div>
        )}
              </div>

            {/* More actions */}
            <div style={{ position: 'relative' }}>
            <button
              onClick={(e) => {
                e.stopPropagation()
                setMenuOpenId(menuOpen ? null : p.id)
                setInviteOpenId(null)
              }}
              title="More actions"
              style={{
                ...btnBase, width: 24, height: 24, borderRadius: 6,
                background: 'transparent', color: s.cm,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: 0, flexShrink: 0,
              }}
            >
              <svg width="13" height="13" viewBox="0 0 13 13" fill="currentColor">
                <circle cx="2.5" cy="6.5" r="1.4" />
                <circle cx="6.5" cy="6.5" r="1.4" />
                <circle cx="10.5" cy="6.5" r="1.4" />
              </svg>
            </button>
        {menuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute', bottom: 30, left: 0, width: 200, background: s.cb,
              border: `1px solid ${s.cr}`, borderRadius: 10, padding: 6, zIndex: 50,
              boxShadow: '0 12px 40px rgba(0,0,0,.4)',
            }}
          >
            {p.local && (
              <button
                onClick={(e) => { e.stopPropagation(); setMenuOpenId(null); askRemove(p) }}
                style={{ ...btnBase, display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 6, background: 'transparent', color: s.ct, fontSize: 12 }}
              >
                {p.example ? 'Delete the example…' : p.draft ? 'Delete draft…' : 'Remove from this computer…'}
              </button>
            )}
            {!p.draft && (
              <button
                onClick={(e) => { e.stopPropagation(); setMenuOpenId(null); handleHide(p, !p.hidden) }}
                style={{ ...btnBase, display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 6, background: 'transparent', color: s.ct, fontSize: 12 }}
              >
                {p.hidden ? 'Unhide' : 'Hide from my list'}
              </button>
            )}
            {!p.draft && (
              <button
                onClick={(e) => { e.stopPropagation(); setConfirmDeletePaper(p); setDeleteConfirmText(''); setMenuOpenId(null) }}
                style={{ ...btnBase, display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 6, background: 'transparent', color: s.error, fontSize: 12 }}
              >
                Delete GitHub repo…
              </button>
            )}
          </div>
        )}

            </div>
          </div>

          <div style={{ fontSize: 11, color: s.cm }}>{relativeTime(p.lastEditedAt)}</div>
        </div>

      </div>
    )
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  const canCreate = newPaperTitle.trim().length > 0 && newPaperRepo.trim().length > 0 && !repoTaken && !repoChecking
  const canAddExisting = existingRepoInput.trim().length > 0
  const deleteConfirmMatches = confirmDeletePaper && deleteConfirmText.trim() === confirmDeletePaper.full_name
  const canSaveTemplate = addTemplateName.trim().length > 0 && addTemplateRepo.trim().length > 0

  const allTemplates = BUILT_IN_TEMPLATES
  const mainTemplates = allTemplates.slice(0, 3)
  const moreTemplates = [...allTemplates.slice(3), ...customTemplates]

  const userInitial = (user.name || user.login).charAt(0).toUpperCase()
  const displayName = user.name || user.login

  return (
    <div
      style={{
        width: '100%', height: '100vh', display: 'flex', flexDirection: 'column',
        fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
        background: s.cb, color: s.ct,
        overflow: 'hidden',
      }}
    >
      {/* ── Top bar ── */}
      <div style={{
        display: 'flex', alignItems: 'center', height: 56, padding: '0 24px', flexShrink: 0,
        background: s.cs, borderBottom: `1px solid ${s.cr}`,
      }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: s.ca, letterSpacing: '-.5px' }}>Quillpass</div>
        <div style={{ width: 1, height: 16, background: s.cr, margin: '0 16px' }} />
        <div style={{ fontSize: 13, color: s.ct, fontWeight: 500 }}>My Papers</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto' }}>
          <div
            title={displayName}
            style={{
              width: 30, height: 30, borderRadius: '50%', background: AVATAR_COLORS[0],
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 12, color: '#fff', fontWeight: 700,
            }}
          >
            {userInitial}
          </div>
          <span style={{ fontSize: 12.5, color: s.cm }}>{displayName}</span>
          <button
            onClick={onSettings}
            title="Settings"
            style={{
              ...btnBase, display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 32, height: 32, borderRadius: 8, border: `1px solid ${s.cr}`,
              background: 'transparent', color: s.cm,
            }}
          >
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
              <line x1="1" y1="4" x2="14" y2="4" />
              <circle cx="10" cy="4" r="1.6" fill="currentColor" stroke="none" />
              <line x1="1" y1="7.5" x2="14" y2="7.5" />
              <circle cx="5" cy="7.5" r="1.6" fill="currentColor" stroke="none" />
              <line x1="1" y1="11" x2="14" y2="11" />
              <circle cx="9" cy="11" r="1.6" fill="currentColor" stroke="none" />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="gp-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
      <div style={{ maxWidth: 1560, margin: '0 auto', padding: '36px 28px 96px' }}> {/* the bottom room lets a last-row card's dropdown open below it */}

        {/* Header row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 26, gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 600, margin: '0 0 4px', letterSpacing: '-.3px', color: s.ct }}>Your papers</h1>
            <div style={{ fontSize: 12.5, color: s.cm }}>
              {loading
                ? 'Loading…'
                : isZeroState
                ? 'Get started by creating your first paper'
                : `${papers.length} repositor${papers.length === 1 ? 'y' : 'ies'} synced from GitHub`}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => pullAll()}
            disabled={loading || pullingAll}
            title="Pull every downloaded paper from GitHub. Papers with unsaved changes, or that need a merge, are left alone."
            style={{
              ...btnBase, display: 'flex', alignItems: 'center', gap: 7,
              padding: '0 16px', height: 40, borderRadius: 8,
              background: 'transparent', color: s.ct, border: `1px solid ${s.cr}`, fontSize: 13.5,
              opacity: loading || pullingAll ? 0.6 : 1, cursor: loading || pullingAll ? 'default' : 'pointer',
            }}
          >
            {pullingAll ? 'Pulling…' : 'Pull all'}
          </button>
          <button
            onClick={() => loadPapers()}
            disabled={loading}
            title="Reload your papers and their collaborators and statuses from GitHub"
            style={{
              ...btnBase, display: 'flex', alignItems: 'center', gap: 7,
              padding: '0 16px', height: 40, borderRadius: 8,
              background: 'transparent', color: s.ct, border: `1px solid ${s.cr}`, fontSize: 13.5,
              opacity: loading ? 0.6 : 1, cursor: loading ? 'default' : 'pointer',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={loading ? { animation: 'gp-spin 1s linear infinite' } : undefined}>
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9" />
              <path d="M13.5 2.5v3h-3" />
            </svg>
            Refresh
          </button>
          <button
            onClick={openNewPaper}
            style={{
              ...btnBase, display: 'flex', alignItems: 'center', gap: 7,
              padding: '0 20px', height: 40, borderRadius: 8,
              background: s.ca, color: 'var(--pt)', fontWeight: 600, fontSize: 13.5,
              boxShadow: '0 4px 16px rgba(232,168,58,.25)',
            }}
          >
            <svg width="13" height="13" viewBox="0 0 13 13">
              <path d="M6.5 1v11M1 6.5h11" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            </svg>
            New Paper
          </button>
          </div>
        </div>

        <div className="gp-picker-body">
        <div style={{ minWidth: 0 }}>
        {/* Zero state */}
        {isZeroState && (
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            textAlign: 'center', padding: '70px 24px', background: s.cs,
            border: `1px solid ${s.cr}`, borderRadius: 14, marginBottom: 44,
          }}>
            <div style={{
              width: 56, height: 56, borderRadius: 14, border: '1.5px dashed var(--border2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 18,
            }}>
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke={s.cm} strokeWidth="1.4">
                <rect x="4" y="2.5" width="14" height="17" rx="1.5" />
                <path d="M7.5 7h7M7.5 11h7M7.5 15h4" />
              </svg>
            </div>
            <div style={{ fontSize: 16, fontWeight: 600, color: s.ct, marginBottom: 6 }}>No papers yet</div>
            <div style={{ fontSize: 12.5, color: s.cm, maxWidth: 340, lineHeight: 1.6, marginBottom: 22 }}>
              Every paper is a GitHub repository. Create a fresh one from a template, or attach one you already have access to.
            </div>
            <button
              onClick={openNewPaper}
              style={{
                ...btnBase, display: 'flex', alignItems: 'center', gap: 7,
                padding: '0 20px', height: 38, borderRadius: 8,
                background: s.ca, color: 'var(--pt)', fontWeight: 600, fontSize: 13,
              }}
            >
              <svg width="12" height="12" viewBox="0 0 13 13">
                <path d="M6.5 1v11M1 6.5h11" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
              </svg>
              New Paper
            </button>
          </div>
        )}

        {/* Populated state */}
        {!isZeroState && !loading && (
          <>
            {/* Toolbar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22, flexWrap: 'wrap' }}>
              {/* View tabs */}
              <div style={{ display: 'flex', border: `1px solid ${s.cr}`, borderRadius: 6, overflow: 'hidden', flexShrink: 0 }}>
                {(['active', 'published'] as const).map(v => {
                  const count = v === 'active' ? activeCount : publishedCount
                  const on = view === v
                  return (
                    <button
                      key={v}
                      onClick={() => setView(v)}
                      style={{
                        ...btnBase, padding: '0 13px', height: 28, fontSize: 11.5,
                        background: on ? s.ca : 'transparent',
                        color: on ? 'var(--pt)' : s.cm,
                        fontWeight: on ? 600 : 400, border: 'none',
                      }}
                    >
                      {v.charAt(0).toUpperCase() + v.slice(1)} ({count})
                    </button>
                  )
                })}
              </div>

              {/* Search */}
              <div style={{ position: 'relative', flex: 1, minWidth: 220, maxWidth: 340 }}>
                <svg width="14" height="14" viewBox="0 0 14 14" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: s.cm }}>
                  <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.4" fill="none" />
                  <path d="M9.5 9.5L13 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search papers or collaborators…"
                  style={{
                    width: '100%', height: 36, padding: '0 12px 0 32px', borderRadius: 7,
                    border: `1px solid ${s.cr}`, background: s.cs, color: s.ct,
                    fontSize: 12.5, fontFamily: 'inherit', outline: 'none',
                  }}
                />
              </div>

              {/* Sort */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
                <span style={{ fontSize: 11.5, color: s.cm }}>Sort</span>
                <div style={{ display: 'flex', border: `1px solid ${s.cr}`, borderRadius: 6, overflow: 'hidden' }}>
                  {(['recent', 'name'] as const).map(o => {
                    const on = sortBy === o
                    return (
                      <button
                        key={o}
                        onClick={() => setSortBy(o)}
                        style={{
                          ...btnBase, padding: '0 13px', height: 28, fontSize: 11.5, border: 'none',
                          background: on ? s.ca : 'transparent',
                          color: on ? 'var(--pt)' : s.cm,
                          fontWeight: on ? 600 : 400,
                        }}
                      >
                        {o.charAt(0).toUpperCase() + o.slice(1)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Where the papers are */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: -8, marginBottom: 18, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, color: s.cm, marginRight: 2 }}>Show</span>
              {([['all', 'All'], ['local', 'On this computer'], ['remote', 'Only on GitHub'], ['hidden', 'Hidden']] as const)
                .filter(([id]) => id !== 'hidden' || counts.hidden > 0 || where === 'hidden')
                .map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => chooseWhere(id)}
                    style={{
                      ...btnBase, height: 26, padding: '0 11px', borderRadius: 13, fontSize: 11.5,
                      border: `1px solid ${where === id ? s.ca : s.cr}`,
                      background: where === id ? 'rgba(232,168,58,.12)' : 'transparent',
                      color: where === id ? s.ca : s.cm,
                    }}
                  >
                    {label} ({counts[id]})
                  </button>
                ))}
            </div>

            {/* Paper grid: it grows with the papers; the screen has the one scroll bar */}
            <div style={{ marginBottom: 28 }}> {/* the bottom padding leaves room for a card's menu to open below the last row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px,1fr))', gap: 16 }}>
                {sorted.map(p => renderCard(p))}
              </div>
            </div>

            {/* No results */}
            {sorted.length === 0 && (
              <div style={{ textAlign: 'center', padding: '40px 0', color: s.cm, fontSize: 13 }}>
                {search ? <>No papers match &ldquo;{search}&rdquo;.</> : where === 'remote' ? 'Every paper is already on this computer.' : where === 'hidden' ? 'No hidden papers.' : where === 'local' ? 'No papers are on this computer yet.' : 'Nothing here.'}
              </div>
            )}

          </>
        )}
        </div>
        {!isZeroState && !loading && activity.length > 0 && (
          <div className="gp-picker-activity">
            <div style={{ fontSize: 15, fontWeight: 600, color: s.ct, marginBottom: 12 }}>Recent activity</div>
            <div style={{ background: s.cs, border: `1px solid ${s.cr}`, borderRadius: 12 }}>
              {activity.map((a, i) => {
                const paper = papers.find((p) => p.full_name === a.paper)
                return (
                  <div key={a.paper + a.at + i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i ? `1px solid ${s.cr}` : 'none' }}>
                    <Avatar login={a.login} size={26} />
                    <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: s.cm, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <strong style={{ color: s.ct, fontWeight: 600 }}>{a.login === user.login ? 'You' : nameOf(a.login)}</strong> saved <strong style={{ color: s.ct, fontWeight: 600 }}>{paper ? paperTitle(paper) : a.paper.split('/')[1]}</strong>
                      {a.message ? <span> — “{a.message}”</span> : null}
                    </div>
                    <span style={{ fontSize: 11, color: s.cm, fontFamily: "'JetBrains Mono', monospace", flexShrink: 0 }}>{relativeTime(a.at)}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        </div>
      </div>
      </div>

      {/* ── Remove confirmation modal ── */}
      {confirmRemovePaper && (
        <div
          onClick={() => { setConfirmRemovePaper(null); setRemoveInfo(null) }}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,.65)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 320, backdropFilter: 'blur(3px)',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 400, background: s.cs, borderRadius: 14, padding: 26,
              border: `1px solid ${s.cr}`, boxShadow: '0 32px 80px rgba(0,0,0,.6)',
            }}
          >
            <div style={{ fontSize: 17, fontWeight: 600, color: s.ct, marginBottom: 8 }}>
              {confirmRemovePaper.example ? 'Delete the example paper' : confirmRemovePaper.draft ? 'Delete the draft' : 'Remove from this computer:'} &ldquo;{paperTitle(confirmRemovePaper)}&rdquo;?
            </div>
            <div style={{ fontSize: 12.5, color: s.cm, marginBottom: removeInfo && (removeInfo.draft || removeInfo.changed > 0 || removeInfo.unpushed) ? 12 : 20, lineHeight: 1.6 }}>
              {confirmRemovePaper.example
                ? 'This is the made-up paper that comes with Quillpass. Deleting it only removes it from this computer; Settings → Papers and sync can add it back.'
                : confirmRemovePaper.draft
                ? 'This paper has never been pushed to GitHub, so this computer has the only copy. Deleting it cannot be undone.'
                : 'Deletes the copy on this computer. The paper stays in your list as "GitHub only" and on GitHub; you can download it again any time.'}
            </div>
            {removeInfo && !removeInfo.draft && (removeInfo.changed > 0 || removeInfo.unpushed) && (
              <div style={{ fontSize: 12.5, color: s.error, border: `1px solid ${s.error}`, borderRadius: 8, padding: '10px 12px', marginBottom: 20, lineHeight: 1.55 }}>
                <strong>Unpushed work would be lost.</strong>{' '}
                {removeInfo.changed > 0 && `${removeInfo.changed} file${removeInfo.changed === 1 ? ' has' : 's have'} changes that were never saved & pushed. `}
                {removeInfo.unpushed && 'Some saved changes were never pushed to GitHub. '}
                Open the paper and press Save &amp; push first, unless you want to throw these away.
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => { setConfirmRemovePaper(null); setRemoveInfo(null) }}
                style={{ ...btnBase, padding: '0 18px', height: 37, borderRadius: 7, border: `1px solid ${s.cr}`, background: 'transparent', color: s.cm, fontSize: 13 }}
              >
                Cancel
              </button>
              <button
                onClick={handleRemove}
                style={{ ...btnBase, padding: '0 18px', height: 37, borderRadius: 7, background: removeInfo && (removeInfo.draft || removeInfo.changed > 0 || removeInfo.unpushed) ? s.error : s.ca, color: removeInfo && (removeInfo.draft || removeInfo.changed > 0 || removeInfo.unpushed) ? '#fff' : 'var(--pt)', fontWeight: 600, fontSize: 13 }}
              >
                {confirmRemovePaper.example ? 'Delete the example' : confirmRemovePaper.draft ? 'Delete draft' : removeInfo && (removeInfo.changed > 0 || removeInfo.unpushed) ? 'Remove anyway' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete confirmation modal ── */}
      {confirmDeletePaper && (
        <div
          onClick={() => setConfirmDeletePaper(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 320, backdropFilter: 'blur(3px)',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 420, background: s.cs, borderRadius: 14, padding: 26,
              border: `1px solid ${s.error}`, boxShadow: '0 32px 80px rgba(0,0,0,.6)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 8 }}>
              <div style={{
                width: 24, height: 24, borderRadius: '50%', background: 'rgba(224,85,90,.15)',
                color: s.error, display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, fontWeight: 700, flexShrink: 0,
              }}>!</div>
              <div style={{ fontSize: 17, fontWeight: 600, color: s.ct }}>Permanently delete this repository?</div>
            </div>
            <div style={{ fontSize: 12.5, color: s.cm, marginBottom: 16, lineHeight: 1.6 }}>
              This deletes{' '}
              <strong style={{ color: s.ct, fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>
                {confirmDeletePaper.full_name}
              </strong>{' '}
              on GitHub, including all history, branches, and comments. This cannot be undone.
            </div>
            <label style={{ display: 'block', fontSize: 12, color: s.ct, marginBottom: 6 }}>
              Type the repository name to confirm
            </label>
            <input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={confirmDeletePaper.full_name}
              style={{
                width: '100%', height: 36, padding: '0 12px', borderRadius: 7,
                border: `1px solid ${s.cr}`, background: s.ce, color: s.ct,
                fontSize: 12.5, fontFamily: "'JetBrains Mono', monospace",
                outline: 'none', boxSizing: 'border-box', marginBottom: 18,
              }}
            />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setConfirmDeletePaper(null)}
                style={{ ...btnBase, padding: '0 18px', height: 37, borderRadius: 7, border: `1px solid ${s.cr}`, background: 'transparent', color: s.cm, fontSize: 13 }}
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={!deleteConfirmMatches}
                style={{
                  ...btnBase, padding: '0 18px', height: 37, borderRadius: 7, fontWeight: 600, fontSize: 13,
                  background: deleteConfirmMatches ? s.error : s.cr,
                  color: deleteConfirmMatches ? '#fff' : s.cm,
                  cursor: deleteConfirmMatches ? 'pointer' : 'not-allowed',
                }}
              >
                Delete repository
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── New Paper modal ── */}
      {newPaperOpen && (
        <div
          onClick={closeNewPaper}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,.65)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 300, backdropFilter: 'blur(3px)', animation: 'gp-fadein .12s ease',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 460, maxHeight: '86vh', overflowY: 'auto',
              background: s.cs, borderRadius: 14, padding: 28,
              border: `1px solid ${s.cr}`, boxShadow: '0 32px 80px rgba(0,0,0,.6)',
              scrollbarWidth: 'none',
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 600, color: s.ct, marginBottom: 4 }}>Create a new paper</div>
            <div style={{ fontSize: 12, color: s.cm, marginBottom: 16, lineHeight: 1.5 }}>
              Every paper is a GitHub repository — create a fresh one, or attach one you already have access to.
            </div>

            {/* Mode tabs */}
            <div style={{ display: 'flex', border: `1px solid ${s.cr}`, borderRadius: 7, overflow: 'hidden', marginBottom: 22 }}>
              {(['create', 'existing'] as const).map(m => {
                const on = newPaperMode === m
                return (
                  <button
                    key={m}
                    onClick={() => setNewPaperMode(m)}
                    style={{
                      ...btnBase, flex: 1, padding: '0 13px', height: 32, fontSize: 12, border: 'none',
                      background: on ? s.ca : 'transparent',
                      color: on ? 'var(--pt)' : s.cm,
                      fontWeight: on ? 600 : 400,
                    }}
                  >
                    {m === 'create' ? 'Create new' : 'Add existing'}
                  </button>
                )
              })}
            </div>

            {/* Add Existing tab */}
            {newPaperMode === 'existing' && (
              <>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: s.ct, marginBottom: 6 }}>
                  GitHub repo URL or owner/repo
                </label>
                <input
                  value={existingRepoInput}
                  onChange={(e) => { setExistingRepoInput(e.target.value); setExistingRepoError('') }}
                  placeholder="github.com/priyanair/loss-landscapes-v2"
                  style={{
                    width: '100%', height: 36, padding: '0 12px', borderRadius: 7,
                    border: `1px solid ${s.cr}`, background: s.ce, color: s.ct,
                    fontSize: 12.5, fontFamily: "'JetBrains Mono', monospace",
                    outline: 'none', boxSizing: 'border-box',
                  }}
                />
                {existingRepoError && (
                  <div style={{ fontSize: 10.5, color: s.error, marginTop: 6 }}>{existingRepoError}</div>
                )}
                <div style={{ fontSize: 11, color: s.cm, marginTop: 12, lineHeight: 1.6 }}>
                  The repo needs a main.tex at its top level. Quillpass adds the topics “quillpass” and “gitpaper” to it on GitHub, which is what puts it in your list, so you have to be its owner or an administrator.
                </div>
                <div style={{ fontSize: 11, color: s.cm, marginTop: 8, lineHeight: 1.6 }}>
                  Add only papers from people you trust: compiling a paper runs its LaTeX on your computer.
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 24 }}>
                  <button
                    onClick={closeNewPaper}
                    style={{ ...btnBase, padding: '0 18px', height: 37, borderRadius: 7, border: `1px solid ${s.cr}`, background: 'transparent', color: s.cm, fontSize: 13 }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAddExisting}
                    disabled={addingExisting || !canAddExisting}
                    style={{
                      ...btnBase, padding: '0 22px', height: 37, borderRadius: 7, fontWeight: 600, fontSize: 13,
                      background: canAddExisting ? s.ca : s.cr,
                      color: canAddExisting ? 'var(--pt)' : s.cm,
                      cursor: canAddExisting ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {addingExisting ? 'Adding…' : 'Add Paper'}
                  </button>
                </div>
              </>
            )}

            {/* Create tab */}
            {newPaperMode === 'create' && (
              <>
                {/* Title */}
                <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: s.ct, marginBottom: 6 }}>Title</label>
                <input
                  value={newPaperTitle}
                  onChange={(e) => handleTitleInput(e.target.value)}
                  placeholder="e.g. Scaling Laws for Sparse Attention"
                  style={{
                    width: '100%', height: 36, padding: '0 12px', borderRadius: 7,
                    border: `1px solid ${s.cr}`, background: s.ce, color: s.ct,
                    fontSize: 13, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box', marginBottom: 16,
                  }}
                />

                {/* Repository */}
                <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: s.ct, marginBottom: 6 }}>Repository</label>
                <div style={{
                  display: 'flex', alignItems: 'center',
                  border: `1px solid ${repoTaken ? s.error : s.cr}`,
                  borderRadius: 7, background: s.ce, overflow: 'hidden',
                }}>
                  <span style={{ padding: '0 0 0 12px', fontSize: 12, color: s.cm, fontFamily: "'JetBrains Mono', monospace", flexShrink: 0 }}>
                    {user.login}/
                  </span>
                  <input
                    value={newPaperRepo}
                    onChange={(e) => handleRepoInput(e.target.value)}
                    placeholder="repo-name"
                    style={{
                      flex: 1, height: 36, padding: '0 12px 0 4px', border: 'none',
                      background: 'transparent', color: s.ct, fontSize: 12,
                      fontFamily: "'JetBrains Mono', monospace", outline: 'none', minWidth: 0,
                    }}
                  />
                </div>
                {repoTaken && (
                  <div style={{ fontSize: 10.5, color: s.error, marginTop: 5 }}>
                    A paper already uses this repository name.
                  </div>
                )}
                <div style={{ marginBottom: 18 }} />

                {/* Templates */}
                <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: s.ct, marginBottom: 2 }}>Start from</label>
                <div style={{ fontSize: 10, color: s.cm, marginBottom: 8 }}>
                  Click ★ to set a template as your default for new papers (saved on this device)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 8 }}>
                  {mainTemplates.map(t => renderTemplateCard(t))}
                </div>

                {templatesExpanded && (
                  <div style={{
                    display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8,
                    marginBottom: 8, maxHeight: 150, overflowY: 'auto', paddingRight: 2,
                    scrollbarWidth: 'none',
                  }}>
                    {moreTemplates.map(t => renderTemplateCard({ ...t, custom: 'repoUrl' in t }, true))}
                  </div>
                )}

                {addTemplateOpen && (
                  <div style={{
                    background: s.ce, border: `1px solid ${s.cr}`, borderRadius: 8, padding: 12, marginBottom: 8,
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 500, color: s.ct, marginBottom: 8 }}>Add a template from GitHub</div>
                    <input
                      value={addTemplateName}
                      onChange={(e) => setAddTemplateName(e.target.value)}
                      placeholder="Template name, e.g. Springer LNCS"
                      style={{
                        width: '100%', height: 32, padding: '0 10px', borderRadius: 6,
                        border: `1px solid ${s.cr}`, background: s.cs, color: s.ct,
                        fontSize: 12, fontFamily: 'inherit', outline: 'none',
                        boxSizing: 'border-box', marginBottom: 8,
                      }}
                    />
                    <input
                      value={addTemplateRepo}
                      onChange={(e) => setAddTemplateRepo(e.target.value)}
                      placeholder="github.com/owner/template-repo"
                      style={{
                        width: '100%', height: 32, padding: '0 10px', borderRadius: 6,
                        border: `1px solid ${s.cr}`, background: s.cs, color: s.ct,
                        fontSize: 12, fontFamily: "'JetBrains Mono', monospace",
                        outline: 'none', boxSizing: 'border-box', marginBottom: 10,
                      }}
                    />
                    <div style={{ fontSize: 10, color: s.cm, lineHeight: 1.5, marginBottom: 10 }}>
                      Saved to this device only — custom templates aren't synced or shared with collaborators.
                    </div>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <span
                        onClick={() => setAddTemplateOpen(false)}
                        style={{ fontSize: 11.5, color: s.cm, cursor: 'pointer', padding: '6px 10px' }}
                      >
                        Cancel
                      </span>
                      <button
                        onClick={handleSaveTemplate}
                        disabled={!canSaveTemplate}
                        style={{
                          ...btnBase, padding: '0 14px', height: 30, borderRadius: 6,
                          fontWeight: 600, fontSize: 11.5,
                          background: canSaveTemplate ? s.ca : s.cr,
                          color: canSaveTemplate ? 'var(--pt)' : s.cm,
                          cursor: canSaveTemplate ? 'pointer' : 'not-allowed',
                        }}
                      >
                        Add template
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 14, marginBottom: 20 }}>
                  <span
                    onClick={() => setTemplatesExpanded(t => !t)}
                    style={{ fontSize: 11, color: 'var(--ct2)', cursor: 'pointer', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    {templatesExpanded
                      ? '− Fewer templates'
                      : `+ More templates (${moreTemplates.length})`}
                  </span>
                  <span
                    onClick={() => { setAddTemplateOpen(true); setTemplatesExpanded(true); setAddTemplateName(''); setAddTemplateRepo('') }}
                    style={{ fontSize: 11, color: 'var(--ct2)', cursor: 'pointer', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    + Add template
                  </span>
                </div>

                {/* Invitees */}
                <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: s.ct, marginBottom: 6 }}>
                  Invite collaborators{' '}
                  <span style={{ fontWeight: 400, color: s.cm }}>(optional)</span>
                </label>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    value={newPaperInviteValue}
                    onChange={(e) => setNewPaperInviteValue(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addInvitee() } }}
                    placeholder="GitHub username"
                    style={{
                      flex: 1, height: 34, padding: '0 10px', borderRadius: 6,
                      border: `1px solid ${s.cr}`, background: s.ce, color: s.ct,
                      fontSize: 12, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box',
                    }}
                  />
                  <button
                    onClick={addInvitee}
                    style={{
                      ...btnBase, padding: '0 14px', height: 34, borderRadius: 6,
                      border: `1px solid ${s.cr}`, background: 'rgba(255,255,255,.07)',
                      color: s.ct, fontSize: 12, fontWeight: 500, flexShrink: 0,
                    }}
                  >
                    Add
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 20, minHeight: 2 }}>
                  {invitees.map((inv, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '4px 6px 4px 10px', borderRadius: 14,
                        background: 'rgba(232,168,58,.13)', color: s.ca,
                        fontSize: 11.5, fontWeight: 500,
                      }}
                    >
                      {inv}
                      <span
                        onClick={() => setInvitees(prev => prev.filter((_, idx) => idx !== i))}
                        style={{ cursor: 'pointer', fontWeight: 700, padding: '0 3px' }}
                      >×</span>
                    </div>
                  ))}
                </div>

                {/* Footer */}
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button
                    onClick={closeNewPaper}
                    style={{ ...btnBase, padding: '0 18px', height: 37, borderRadius: 7, border: `1px solid ${s.cr}`, background: 'transparent', color: s.cm, fontSize: 13 }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleCreate}
                    disabled={!canCreate || creating}
                    style={{
                      ...btnBase, padding: '0 22px', height: 37, borderRadius: 7, fontWeight: 600, fontSize: 13,
                      background: canCreate ? s.ca : s.cr,
                      color: canCreate ? 'var(--pt)' : s.cm,
                      cursor: canCreate ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {creating ? 'Creating…' : 'Create Paper'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Toast ── */}
      <div style={{
        position: 'fixed', bottom: 28, left: '50%',
        transform: `translateX(-50%) translateY(${toast.visible ? '0' : '14px'})`,
        background: 'var(--cp)', border: `1px solid ${s.ca}`, borderRadius: 8,
        padding: '10px 22px', fontSize: 12.5, color: s.ca, zIndex: 400,
        opacity: toast.visible ? 1 : 0,
        transition: 'opacity .3s, transform .3s',
        pointerEvents: 'none', whiteSpace: 'nowrap', fontWeight: 500,
        boxShadow: '0 4px 20px rgba(0,0,0,.4)',
      }}>
        {toast.msg}
      </div>
    </div>
  )
}
