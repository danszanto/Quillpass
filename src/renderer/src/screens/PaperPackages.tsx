import React, { useEffect, useState } from 'react'
import type { PaperPackage } from '../../../shared/packagelist'

// "Packages · N" under the file list: the LaTeX packages (and class, and bibliography style) this paper asks for, each marked
// installed or not, and either "All installed" or what to do about the missing ones. Read again shortly after the paper's
// text changes, after a compile, and when files come or go.

const T = { cs: 'var(--cs)', cr: 'var(--cr)', ct: 'var(--ct)', cm: 'var(--cm)', ok: 'var(--success)' }
const VIOLET = '#a78bfa'   // the design's colour for "a package problem" (as in the Problems panel's Retry install)
const SHOWN = 8

export default function PaperPackages({ fullName, watch }: { fullName: string; watch: unknown[] }): React.JSX.Element | null {
  const [data, setData] = useState<{ texFound: boolean; canInstall: boolean; packages: PaperPackage[] } | null>(null)
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => { window.api.tex.paperPackages(fullName).then((d) => { if (!cancelled) setData(d) }).catch(() => {}) }, data ? 2500 : 300)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [fullName, tick, ...watch]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || data.packages.length === 0) return null
  const list = data.packages
  const missing = list.filter((p) => p.installed === false)
  const unknown = list.some((p) => p.installed === null)
  const shown = all ? list : list.slice(0, SHOWN)

  async function install(): Promise<void> {
    setBusy(true); setMsg(null)
    try {
      const r = await window.api.tex.installPaperPackages(fullName)
      if (r.error) setMsg(r.error)
      else if (r.unknown.length) setMsg(`No LaTeX package provides ${r.unknown.join(', ')}.`)
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false); setTick((n) => n + 1)
    }
  }

  return (
    <div style={{ padding: '10px 12px', borderTop: `1px solid ${T.cr}`, flexShrink: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '.07em', textTransform: 'uppercase', color: T.cm, marginBottom: 6 }}>Packages · {list.length}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {shown.map((p) => (
          <span
            key={p.file}
            title={p.installed === false ? `${p.file} — not installed` : p.installed === null ? `${p.file} — not checked` : `${p.file} — installed`}
            style={{ fontSize: 10.5, fontFamily: "'JetBrains Mono', monospace", padding: '1px 7px', borderRadius: 10, border: `1px solid ${p.installed === false ? VIOLET : T.cr}`, color: p.installed === false ? VIOLET : T.ct, background: p.installed === false ? 'rgba(167,139,250,.12)' : 'transparent' }}
          >{p.installed === false ? '! ' : ''}{p.name}</span>
        ))}
        {list.length > SHOWN && (
          <button onClick={() => setAll((a) => !a)} style={{ fontSize: 10.5, padding: '1px 7px', borderRadius: 10, border: `1px dashed ${T.cr}`, background: 'transparent', color: T.cm, cursor: 'pointer', fontFamily: 'inherit' }}>{all ? 'fewer' : `+${list.length - SHOWN}`}</button>
        )}
      </div>
      <div style={{ marginTop: 7, fontSize: 11, lineHeight: 1.45, color: missing.length ? VIOLET : T.ok }}>
        {!data.texFound ? <span style={{ color: T.cm }}>No LaTeX found yet — see Settings → LaTeX.</span>
          : unknown ? <span style={{ color: T.cm }}>Couldn't check which are installed.</span>
          : missing.length === 0 ? '✓ All installed'
          : `${missing.length} not installed`}
      </div>
      {missing.length > 0 && data.texFound && (
        <div style={{ marginTop: 6 }}>
          {data.canInstall ? (
            <button onClick={install} disabled={busy} style={{ height: 24, padding: '0 10px', borderRadius: 6, border: `1px solid ${VIOLET}`, background: 'transparent', color: VIOLET, fontSize: 11.5, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'inherit' }}>
              {busy ? 'Installing…' : msg ? 'Retry install' : `Install ${missing.length === 1 ? 'it' : 'them'}`}
            </button>
          ) : (
            <div style={{ fontSize: 11, color: T.cm, lineHeight: 1.45 }}>Your LaTeX installs missing packages when you compile (or install them with its own package manager).</div>
          )}
          {msg && <div style={{ marginTop: 5, fontSize: 11, color: VIOLET, lineHeight: 1.45 }}>{msg}</div>}
        </div>
      )}
    </div>
  )
}
