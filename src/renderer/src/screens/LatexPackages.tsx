import React, { useEffect, useMemo, useState } from 'react'

// Settings → LaTeX packages: what Quillpass's own TinyTeX has installed, with Uninstall and Reinstall. The base pieces
// (engines, BibTeX, the LaTeX kernel, standard fonts) can be reinstalled but not removed. Anything removed that a paper
// needs again is fetched automatically the next time that paper is compiled.

const T = { cs: 'var(--cs)', cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', cb: 'var(--cb)', ce: 'var(--ce)', error: 'var(--error)', ok: 'var(--success)' }
type Pkg = { name: string; description: string; core: boolean }

export default function LatexPackages({ refreshKey }: { refreshKey: number }): React.JSX.Element | null {
  const [list, setList] = useState<Pkg[] | null | undefined>(undefined) // undefined = loading, null = not available
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [working, setWorking] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)

  const load = (): void => { window.api.tex.packages().then(setList).catch(() => setList(null)) }
  useEffect(load, [refreshKey])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (list ?? []).filter((p) => !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
  }, [list, query])

  async function act(name: string, action: 'uninstall' | 'reinstall'): Promise<void> {
    setWorking(name); setConfirm(null); setMsg(null)
    const err = await window.api.tex.packageAction(name, action).catch((e: Error) => e.message)
    setWorking(null)
    setMsg(err ? { text: `Couldn't ${action} ${name}: ${err}`, error: true } : { text: `${action === 'uninstall' ? 'Removed' : 'Reinstalled'} ${name}.` })
    load()
  }

  if (list === null) return null // another LaTeX distribution manages its own packages
  const btn: React.CSSProperties = { height: 24, padding: '0 10px', borderRadius: 6, fontSize: 11.5, cursor: 'pointer', border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontFamily: 'inherit' }

  return (
    <div style={{ background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>LaTeX packages</div>
      <div style={{ fontSize: 12.5, color: T.cm, marginBottom: 12, lineHeight: 1.5 }}>
        {list === undefined ? 'Loading…' : `${list.length} packages are installed in Quillpass's TinyTeX.`} Packages a paper needs are added automatically when you compile it.
      </div>
      <button onClick={() => setOpen((o) => !o)} style={{ ...btn, height: 30, padding: '0 14px', fontSize: 12.5 }}>{open ? 'Hide the list' : 'Show installed packages'}</button>
      {msg && <div style={{ marginTop: 10, fontSize: 12, color: msg.error ? T.error : T.ok }}>{msg.text}</div>}
      {open && list && (
        <div style={{ marginTop: 12 }}>
          <input
            value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search packages…"
            style={{ width: '100%', boxSizing: 'border-box', height: 30, padding: '0 10px', borderRadius: 6, border: `1px solid ${T.cr}`, background: T.ce, color: T.ct, fontSize: 12.5, fontFamily: 'inherit', outline: 'none' }}
          />
          <div style={{ marginTop: 8, maxHeight: 360, overflow: 'auto', border: `1px solid ${T.cr}`, borderRadius: 8 }}>
            {shown.length === 0 && <div style={{ padding: 12, fontSize: 12, color: T.cm }}>No packages match.</div>}
            {shown.map((p) => (
              <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderBottom: `1px solid ${T.cr}`, fontSize: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{p.name}{p.core && <span title="Part of the base installation: can be reinstalled, not removed" style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 400, color: T.cm }}>base</span>}</div>
                  <div style={{ color: T.cm, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.description}</div>
                </div>
                {working === p.name ? <span style={{ color: T.cm }}>Working…</span> : confirm === p.name ? (
                  <>
                    <span style={{ color: T.error }}>Remove?</span>
                    <button onClick={() => act(p.name, 'uninstall')} style={{ ...btn, color: T.error, borderColor: T.error }}>Remove</button>
                    <button onClick={() => setConfirm(null)} style={btn}>Keep</button>
                  </>
                ) : (
                  <>
                    <button disabled={working !== null} onClick={() => act(p.name, 'reinstall')} style={btn}>Reinstall</button>
                    <button disabled={p.core || working !== null} onClick={() => setConfirm(p.name)} title={p.core ? 'Base package — can’t be removed' : 'Remove this package'} style={{ ...btn, opacity: p.core ? 0.4 : 1, cursor: p.core ? 'not-allowed' : 'pointer' }}>Uninstall</button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
