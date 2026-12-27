import React from 'react'

// An in-app confirmation. The browser's window.confirm() is avoided on purpose: in Electron on Windows, after a native
// confirm/alert dialog closes, text boxes in the window can stop accepting typing until the window loses and regains focus.
interface Props {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel }: Props): React.JSX.Element {
  const btn: React.CSSProperties = { height: 32, padding: '0 16px', borderRadius: 7, fontSize: 12.5, cursor: 'pointer', border: '1px solid var(--cr)', background: 'transparent', color: 'var(--ct)', fontFamily: 'inherit' }
  return (
    <div
      onClick={onCancel}
      onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ width: 400, background: 'var(--cs)', border: '1px solid var(--cr)', borderRadius: 14, padding: 22, color: 'var(--ct)' }}>
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>{title}</div>
        <div style={{ fontSize: 12.5, color: 'var(--ct2)', lineHeight: 1.6, marginBottom: 18 }}>{message}</div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button onClick={onCancel} style={btn}>Cancel</button>
          <button autoFocus onClick={onConfirm} style={{ ...btn, border: 'none', background: 'var(--ca)', color: 'var(--pt)', fontWeight: 600 }}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}
