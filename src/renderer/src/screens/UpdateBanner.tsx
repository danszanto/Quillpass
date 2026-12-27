import React, { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../../main/updater'

// A small card in the corner when a newer Quillpass is available: download it now, or defer (it asks again next time
// the app starts). Once downloaded it installs on restart, or when the app is next closed.
export default function UpdateBanner(): React.JSX.Element | null {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [deferred, setDeferred] = useState(false)

  useEffect(() => { window.api.updates.onStatus((s) => { setStatus(s); if (s.state === 'ready') setDeferred(false) }) }, [])

  if (!status || status.state === 'error' || (deferred && status.state === 'available')) return null
  const btn: React.CSSProperties = { height: 26, padding: '0 12px', borderRadius: 6, fontSize: 12, cursor: 'pointer', border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct)', fontFamily: 'inherit' }
  return (
    <div style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 100, width: 280, background: 'var(--cs)', border: '1px solid var(--ca)', borderRadius: 10, padding: 12, color: 'var(--ct)', fontSize: 12.5, boxShadow: '0 6px 24px rgba(0,0,0,.45)' }}>
      {status.state === 'available' && (
        <>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Quillpass {status.version} is available</div>
          <div style={{ color: 'var(--cm)', marginBottom: 10 }}>Download it now and it installs the next time you restart.</div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => setDeferred(true)} style={btn}>Later</button>
            <button onClick={() => window.api.updates.download()} style={{ ...btn, border: 'none', background: 'var(--ca)', color: 'var(--pt)', fontWeight: 600 }}>Download</button>
          </div>
        </>
      )}
      {status.state === 'downloading' && (
        <>
          <div style={{ marginBottom: 8 }}>Downloading update… {status.percent}%</div>
          <div style={{ height: 4, borderRadius: 2, background: 'var(--cr)' }}><div style={{ height: 4, borderRadius: 2, background: 'var(--ca)', width: `${status.percent}%` }} /></div>
        </>
      )}
      {status.state === 'ready' && !deferred && (
        <>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Quillpass {status.version} is ready</div>
          <div style={{ color: 'var(--cm)', marginBottom: 10 }}>Restart to finish updating, or it installs when you close Quillpass. Unsaved edits are not lost, but Save first to be safe.</div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => setDeferred(true)} style={btn}>Later</button>
            <button onClick={() => window.api.updates.install()} style={{ ...btn, border: 'none', background: 'var(--ca)', color: 'var(--pt)', fontWeight: 600 }}>Restart now</button>
          </div>
        </>
      )}
    </div>
  )
}
