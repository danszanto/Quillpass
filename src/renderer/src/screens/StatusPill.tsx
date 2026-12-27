import React, { useEffect, useState } from 'react'
import type { WorkflowStatus } from '../../../shared/types'

// The paper's workflow status (In Revision, Awaiting Response, Submitted, Published): its colours and labels, and the
// pill with a dropdown used in the editor's top bar. (My Papers draws the same pill on each card.)
export const WORKFLOW_META: Record<WorkflowStatus, { label: string; color: string }> = {
  in_revision:       { label: 'In Revision',       color: '#8a97a8' },
  awaiting_response: { label: 'Awaiting Response',  color: '#e8a83a' },
  submitted:         { label: 'Submitted',          color: '#4f9de8' },
  published:         { label: 'Published',          color: '#2ec97a' },
}
export const WORKFLOW_ORDER: WorkflowStatus[] = ['in_revision', 'awaiting_response', 'submitted', 'published']

export default function StatusPill({ status, onChange }: { status: WorkflowStatus; onChange: (s: WorkflowStatus) => void }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = (): void => setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  const meta = WORKFLOW_META[status]
  return (
    <div style={{ position: 'relative' }} onMouseDown={(e) => e.stopPropagation()}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="Where this paper is in its life — anyone on the paper can change it"
        style={{ display: 'flex', alignItems: 'center', gap: 6, height: 24, padding: '0 9px', borderRadius: 12, border: '1px solid var(--cr)', background: 'var(--ce)', color: 'var(--ct)', fontSize: 11.5, cursor: 'pointer', fontFamily: 'inherit' }}
      >
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: meta.color }} />
        {meta.label}
        <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M1.5 3L4 5.5 6.5 3" /></svg>
      </button>
      {open && (
        <div style={{ position: 'absolute', top: 30, left: 0, width: 172, background: 'var(--cb)', border: '1px solid var(--cr)', borderRadius: 9, padding: 5, zIndex: 60, boxShadow: '0 12px 40px rgba(0,0,0,.4)' }}>
          {WORKFLOW_ORDER.map((key) => (
            <button
              key={key}
              onClick={() => { setOpen(false); if (key !== status) onChange(key) }}
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', padding: '7px 10px', borderRadius: 6, border: 'none', background: key === status ? 'rgba(255,255,255,.06)' : 'transparent', color: 'var(--ct)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: WORKFLOW_META[key].color, flexShrink: 0 }} />
              {WORKFLOW_META[key].label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
