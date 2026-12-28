import React, { useEffect, useState } from 'react'

// Shown only on a Linux computer with no keyring, where the saved sign-in can't be protected (weakStorage in src/main/auth.ts)
export default function WeakStorageNote({ style }: { style?: React.CSSProperties }): React.JSX.Element | null {
  const [weak, setWeak] = useState(false)
  useEffect(() => { window.api.auth.weakStorage().then(setWeak).catch(() => {}) }, [])
  if (!weak) return null
  return (
    <div role="note" aria-label="The saved sign-in isn't protected" style={{ boxSizing: 'border-box', width: '100%', textAlign: 'left', border: '1px solid var(--ca)', borderRadius: 10, padding: '12px 16px', fontSize: 12, lineHeight: 1.55, color: 'var(--cm)', ...style }}>
      <div style={{ color: 'var(--ct)', fontWeight: 600, marginBottom: 2 }}>Your sign-in isn't protected on this computer</div>
      Quillpass found no keyring here (such as GNOME Keyring or KWallet), so it can't properly encrypt the saved sign-in. Anyone who gets hold of your files, or a backup of them, could use it to reach your GitHub repositories. To protect it, set up a keyring, restart Quillpass, then sign out and in again.
    </div>
  )
}
