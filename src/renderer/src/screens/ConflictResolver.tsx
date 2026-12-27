import React, { useEffect, useMemo, useState } from 'react'
import { findBlocks, parseConflicts } from '../../../shared/conflicts'
import ConflictEditor from './ConflictEditor'
import ConfirmDialog from './ConfirmDialog'

const T = {
  cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)',
  ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ce: 'var(--ce)',
  error: 'var(--error)', ok: 'var(--success)'
}

type Choice = { kind: 'ours' | 'theirs' } | { kind: 'manual'; text: string }
type Mode = 'editor' | 'sideBySide'

const MODE_KEY = 'gp.conflictMode'
function savedMode(): Mode {
  try { return window.localStorage.getItem(MODE_KEY) === 'sideBySide' ? 'sideBySide' : 'editor' } catch { return 'editor' }
}

interface Props {
  fullName: string
  files: string[]
  onResolved: (merge: { from: string; to: string }) => void   // merge commit made (from = your side before it); caller pushes
  onAborted: () => void
}

const key = (path: string, id: number): string => `${path}#${id}`
const eol = (t: string): string => (t && !t.endsWith('\n') ? `${t}\n` : t) // a side's text, ending in a line break

export default function ConflictResolver({ fullName, files, onResolved, onAborted }: Props): React.JSX.Element {
  const [texts, setTexts] = useState<Record<string, string> | null>(null) // each file's text, conflict markers included
  const [mode, setMode] = useState<Mode>(savedMode)
  const [initialTotal, setInitialTotal] = useState(0)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [editing, setEditing] = useState<Record<string, string>>({}) // key → draft text; present = disclosure open
  const [busy, setBusy] = useState(false)
  const [confirmAbort, setConfirmAbort] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all(files.map(async (path) => [path, await window.api.editor.readFile(fullName, path)] as const))
      .then((rows) => {
        const all = Object.fromEntries(rows)
        setTexts(all)
        setInitialTotal(rows.reduce((n, [, t]) => n + findBlocks(t).length, 0))
      })
      .catch((e: Error) => setError(e.message))
  }, [fullName, files])

  // The side-by-side cards are read off the current text; picks made there are folded back into the text when the
  // view is switched or the merge is finished.
  const loaded = useMemo(
    () => (texts ? files.map((path) => ({ path, segments: parseConflicts(texts[path] ?? '') })) : null),
    [texts, files]
  )

  const hunks = (loaded ?? []).flatMap((f) =>
    f.segments.filter((s) => s.type === 'conflict').map((s) => ({ path: f.path, hunk: s }))
  )
  const total = mode === 'sideBySide' ? hunks.length : initialTotal
  const remaining = texts ? files.reduce((n, p) => n + findBlocks(texts[p] ?? '').length, 0) : 0
  const resolved = mode === 'sideBySide'
    ? hunks.filter(({ path, hunk }) => choices[key(path, (hunk as { id: number }).id)]).length
    : initialTotal - remaining

  function setChoice(k: string, c: Choice | null): void {
    setChoices((prev) => {
      const next = { ...prev }
      if (c) next[k] = c; else delete next[k]
      return next
    })
  }

  // The text with the side-by-side picks applied; conflicts not picked yet stay as markers.
  function withChoices(): Record<string, string> {
    const out: Record<string, string> = { ...(texts ?? {}) }
    for (const f of loaded ?? []) {
      out[f.path] = f.segments.map((s) => {
        if (s.type === 'text') return s.text
        const c = choices[key(f.path, s.id)]
        if (!c) return `<<<<<<< yours\n${eol(s.ours)}=======\n${eol(s.theirs)}>>>>>>> GitHub\n`
        return c.kind === 'manual' ? c.text : c.kind === 'ours' ? s.ours : s.theirs
      }).join('')
    }
    return out
  }

  function switchMode(next: Mode): void {
    if (next === mode) return
    if (mode === 'sideBySide') { setTexts(withChoices()); setChoices({}); setEditing({}) }
    setMode(next)
    try { window.localStorage.setItem(MODE_KEY, next) } catch { /* default next time */ }
  }

  async function resolveAndPush(): Promise<void> {
    if (!texts) return
    setBusy(true); setError(null)
    try {
      const final = mode === 'sideBySide' ? withChoices() : texts
      for (const path of files) {
        if (!findBlocks(final[path] ?? '').length && !parseConflicts(final[path] ?? '').some((s) => s.type === 'conflict')) await window.api.editor.writeFile(fullName, path, final[path] ?? '')
        else throw new Error('UNRESOLVED')
      }
      onResolved(await window.api.editor.finishMerge(fullName))
    } catch (e) {
      const m = (e as Error).message
      setError(m.includes('UNRESOLVED') ? 'Conflict markers are still in a file — reopen it and resolve every hunk.' : `Couldn't finish the merge: ${m}`)
      setBusy(false)
    }
  }

  async function abort(): Promise<void> {
    setConfirmAbort(false)
    setBusy(true)
    try {
      await window.api.editor.abortMerge(fullName)
      onAborted()
    } catch (e) {
      setError(`Couldn't abort: ${(e as Error).message}`)
      setBusy(false)
    }
  }

  const btn: React.CSSProperties = {
    height: 28, padding: '0 12px', borderRadius: 6, fontSize: 12, cursor: 'pointer',
    border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontFamily: 'inherit'
  }
  const pre: React.CSSProperties = {
    margin: 0, padding: 10, fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    background: T.ce, borderRadius: 6, fontFamily: "'JetBrains Mono', monospace", color: T.ct, minHeight: 20
  }

  const canResolve = texts !== null && !busy && (mode === 'sideBySide' ? resolved === total : remaining === 0)

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: T.cb }}>
      {confirmAbort && (
        <ConfirmDialog
          title="Abort the merge?"
          message="Your local changes stay as they were; the remote changes are not applied."
          confirmLabel="Abort merge"
          onConfirm={abort}
          onCancel={() => setConfirmAbort(false)}
        />
      )}
      <div style={{ padding: '14px 20px', borderBottom: `1px solid ${T.cr}`, flexShrink: 0, background: T.cb }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Merge conflicts</div>
          <div style={{ fontSize: 12, color: T.cm }}>{resolved} of {total} resolved</div>
          <div style={{ flex: 1 }} />
          <div style={{ display: 'flex', border: `1px solid ${T.cr}`, borderRadius: 6, overflow: 'hidden' }}>
            {([['editor', 'Editor'], ['sideBySide', 'Side by side']] as const).map(([id, label]) => (
              <button key={id} onClick={() => switchMode(id)} style={{ ...btn, height: 26, border: 'none', borderRadius: 0, background: mode === id ? 'var(--sel)' : 'transparent', color: mode === id ? T.ct : T.cm }}>{label}</button>
            ))}
          </div>
          <button onClick={() => setConfirmAbort(true)} disabled={busy} style={btn}>Abort merge</button>
          <button
            onClick={resolveAndPush}
            disabled={!canResolve}
            style={{
              ...btn, border: 'none', fontWeight: 600,
              background: canResolve ? T.ca : T.cr, color: canResolve ? 'var(--pt)' : T.cm,
              cursor: canResolve ? 'pointer' : 'not-allowed'
            }}
          >{busy ? 'Working…' : 'Resolve & Push'}</button>
        </div>
        <div style={{ height: 3, borderRadius: 2, background: T.cr, marginTop: 10 }}>
          <div style={{ height: 3, borderRadius: 2, background: T.ok, width: total ? `${(resolved / total) * 100}%` : '100%', transition: 'width .2s' }} />
        </div>
        {error && <div style={{ marginTop: 8, fontSize: 12, color: T.error }}>{error}</div>}
      </div>

      {mode === 'editor' && texts && (
        <div style={{ flex: 1, minHeight: 0 }}>
          <ConflictEditor files={files} texts={texts} onText={(path, text) => setTexts((prev) => (prev ? { ...prev, [path]: text } : prev))} />
        </div>
      )}
      {mode === 'editor' && !texts && !error && <div style={{ padding: 20, fontSize: 12, color: T.cm }}>Loading conflicts…</div>}
      {mode === 'sideBySide' && (
      <div style={{ flex: 1, overflow: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!loaded && !error && <div style={{ fontSize: 12, color: T.cm }}>Loading conflicts…</div>}
        {loaded && total === 0 && (
          <div style={{ fontSize: 12, color: T.cm }}>No conflict markers left in {files.join(', ')} — Resolve & Push to finish the merge.</div>
        )}
        {hunks.map(({ path, hunk }) => {
          if (hunk.type !== 'conflict') return null
          const k = key(path, hunk.id)
          const choice = choices[k]
          const draft = editing[k]
          return (
            <div key={k} style={{ background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <div style={{ fontSize: 11, color: T.cm, fontFamily: "'JetBrains Mono', monospace" }}>{path} · line {hunk.line}</div>
                <div style={{ flex: 1 }} />
                {choice && (
                  <>
                    <span style={{ fontSize: 11, color: T.ok }}>
                      {choice.kind === 'ours' ? 'Kept yours' : choice.kind === 'theirs' ? 'Kept theirs' : 'Edited manually'}
                    </span>
                    <button onClick={() => setChoice(k, null)} style={{ ...btn, height: 22, padding: '0 8px', fontSize: 11 }}>Reopen</button>
                  </>
                )}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 10.5, color: T.cm, marginBottom: 4 }}>YOURS (local)</div>
                  <pre style={pre}>{hunk.ours}</pre>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 10.5, color: T.cm, marginBottom: 4 }}>THEIRS (GitHub)</div>
                  <pre style={pre}>{hunk.theirs}</pre>
                </div>
              </div>
              {!choice && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <button onClick={() => setChoice(k, { kind: 'ours' })} style={btn}>Accept yours</button>
                    <button onClick={() => setChoice(k, { kind: 'theirs' })} style={btn}>Accept theirs</button>
                    <button
                      onClick={() => setEditing((p) => {
                        const next = { ...p }
                        if (k in next) delete next[k]; else next[k] = hunk.ours
                        return next
                      })}
                      style={{ ...btn, border: 'none', color: T.cm }}
                    >Or edit manually →</button>
                  </div>
                  {draft !== undefined && (
                    <div style={{ marginTop: 8 }}>
                      <textarea
                        value={draft}
                        onChange={(e) => setEditing((p) => ({ ...p, [k]: e.target.value }))}
                        rows={Math.max(4, draft.split('\n').length + 1)}
                        style={{ ...pre, width: '100%', boxSizing: 'border-box', border: `1px solid ${T.cr}`, resize: 'vertical' }}
                      />
                      <button
                        onClick={() => { setChoice(k, { kind: 'manual', text: draft }); setEditing((p) => { const n = { ...p }; delete n[k]; return n }) }}
                        style={{ ...btn, marginTop: 6 }}
                      >Use this text</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      )}
    </div>
  )
}
