import React, { useEffect, useRef } from 'react'
import { Avatar } from './CommentsPanel'
import { nameOf, useNames } from '../names'
import { authorColor } from './authorColors'
import { ago } from '../historyData'
import type { CommitInfo } from '../../../shared/history'
import type { Version } from '../../../shared/versions'

// The History bar along the bottom of the editor, in every pane: the paper's revisions as a row of chips, oldest to newest,
// ending in "Now". A ★ marks a named version. Click a chip to see that revision in the Diff pane; "Now" opens the unsaved changes.

const T = { cs: 'var(--cs)', cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)' }
const SHOWN = 40   // ponytail: the newest 40 revisions; "View full log" has the rest

interface Props {
  commits: CommitInfo[] | null
  versions: Version[]
  unsaved: number                           // files changed since the last save
  activeOid: string | null                  // the revision the current pane is showing
  onOpen: (c: CommitInfo) => void
  onNow: () => void
  onNameVersion: () => void
  onFullLog: () => void
}

export default function HistoryBar({ commits, versions, unsaved, activeOid, onOpen, onNow, onNameVersion, onFullLog }: Props): React.JSX.Element {
  useNames()
  const row = useRef<HTMLDivElement>(null)
  const list = [...(commits ?? []).slice(0, SHOWN)].reverse() // oldest first
  useEffect(() => { if (row.current) row.current.scrollLeft = row.current.scrollWidth }, [commits?.[0]?.oid]) // start at "Now"
  const btn: React.CSSProperties = { height: 26, padding: '0 10px', borderRadius: 6, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 11.5, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }

  return (
    <div style={{ height: 76, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 14, padding: '0 14px', borderTop: `1px solid ${T.cr}`, background: T.cs }}>
      <div style={{ flexShrink: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600 }}>History</div>
        <div style={{ fontSize: 11, color: T.cm }}>{commits ? `${commits.length} revision${commits.length === 1 ? '' : 's'}` : '…'}</div>
      </div>
      <div ref={row} className="gp-scroll" style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', overflowX: 'auto', overflowY: 'hidden', padding: '6px 2px' }}>
        {list.map((c) => {
          const v = versions.filter((x) => x.oid === c.oid)
          const on = c.oid === activeOid
          return (
            <React.Fragment key={c.oid}>
              <div
                onClick={() => onOpen(c)}
                title={`${c.message || '(no message)'}\n${nameOf(c.login)} ·${new Date(c.date).toLocaleString()}${v.length ? '\n★ ' + v.map((x) => x.label).join(', ') : ''}`}
                style={{ flexShrink: 0, width: 132, height: 52, padding: '5px 8px', borderRadius: 8, cursor: 'pointer', borderStyle: 'solid', borderWidth: '3px 1px 1px', borderColor: `${authorColor(c.login)} ${on ? T.ca : T.cr} ${on ? T.ca : T.cr}`, background: on ? 'var(--sel)' : 'transparent', boxSizing: 'border-box', overflow: 'hidden' /* the sides set apart, not `border` + `borderTop`: when `border` changed with `on`, React rewrote it and the author-coloured top line was lost */ }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Avatar login={c.login} size={14} />
                  <span style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1, minWidth: 0 }}>{v.length ? <span style={{ color: T.ca, fontWeight: 700 }}>★ {v[0].label}</span> : (c.message || '(no message)')}</span>
                </div>
                <div style={{ fontSize: 10.5, color: T.cm, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.length ? c.message : nameOf(c.login)}{' · '}{ago(c.date)}</div>
              </div>
              <div style={{ flexShrink: 0, width: 12, height: 2, background: T.cr }} />
            </React.Fragment>
          )
        })}
        <div onClick={onNow} title={unsaved > 0 ? 'See your unsaved changes' : 'Nothing unsaved'} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '0 4px' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: unsaved > 0 ? T.ca : 'var(--success)', boxShadow: unsaved > 0 ? undefined : '0 0 0 3px rgba(46,201,122,.18)' }} />
          <span style={{ fontSize: 12, fontWeight: 600 }}>Now</span>
          {unsaved > 0 && <span style={{ fontSize: 10.5, color: T.ca }}>{unsaved} unsaved</span>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        <button onClick={onNameVersion} title="Mark the paper as it is now, for example when you submit it" style={btn}>★ Name version</button>
        <button onClick={onFullLog} style={btn}>View full log</button>
      </div>
    </div>
  )
}
