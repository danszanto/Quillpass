import React, { useCallback, useEffect, useState } from 'react'
import type { Collaborator } from '../../../shared/types'
import { isExamplePerson } from '../../../shared/example'
import { fullNameOf, githubProfile, nameOf, useNames } from '../names'

const T = {
  cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)',
  ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ce: 'var(--ce)',
  error: 'var(--error)', ok: 'var(--success)'
}
const AVATAR_COLORS = ['#3d7c5f', '#5a52b5', '#b5525a', '#4a86b0']
const ACTIVE_WITHIN_MS = 15 * 60 * 1000

interface Props {
  fullName: string
  login: string        // signed-in user, excluded from the ping list
  isDraft: boolean     // no GitHub repo yet — nothing to show or invite
}

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 60) return `${mins}m ago`
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`
  return `${Math.round(mins / (60 * 24))}d ago`
}

const isActive = (c: Collaborator): boolean =>
  !!c.lastActiveAt && Date.now() - new Date(c.lastActiveAt).getTime() < ACTIVE_WITHIN_MS

// link: clicking opens their GitHub profile in the browser (not in the ping list, where a click picks the person)
function Avatar({ c, i, ring, overlap, link }: { c: Collaborator; i: number; ring?: boolean; overlap?: boolean; link?: boolean }): React.JSX.Element {
  const linked = link && !isExamplePerson(c.login)
  return (
    <div
      role={linked ? 'link' : undefined}
      onClick={linked ? (e) => { e.stopPropagation(); window.open(githubProfile(c.login)) } : undefined}
      title={`${fullNameOf(c.login)} · ${c.lastActiveAt ? `active ${ago(c.lastActiveAt)}` : 'no recent activity'}${linked ? ' · click for their GitHub profile' : ''}`}
      style={{
        position: 'relative', width: 24, height: 24, borderRadius: '50%', flexShrink: 0,
        background: AVATAR_COLORS[i % AVATAR_COLORS.length], border: `2px solid ${ring ? T.cb : T.cs}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 9.5, color: '#fff', fontWeight: 700, marginLeft: overlap ? -7 : 0, cursor: linked ? 'pointer' : undefined
      }}
    >
      {c.login.charAt(0).toUpperCase()}
      {isActive(c) && (
        <span style={{ position: 'absolute', right: -2, bottom: -2, width: 8, height: 8, borderRadius: '50%', background: T.ok, border: `2px solid ${T.cb}` }} />
      )}
    </div>
  )
}

export default function CollaboratorBar({ fullName, login, isDraft }: Props): React.JSX.Element | null {
  useNames()
  const [collabs, setCollabs] = useState<Collaborator[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [pingOpen, setPingOpen] = useState(false)
  const [username, setUsername] = useState('')
  const [inviteMsg, setInviteMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [pingTo, setPingTo] = useState<string | null>(null)   // who the ping is addressed to
  const [pingNote, setPingNote] = useState('')                // the optional short message
  const [pingMsg, setPingMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(() => {
    if (isDraft) return
    window.api.papers.presence(fullName).then(setCollabs).catch(() => setCollabs([]))
  }, [fullName, isDraft])

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 60_000) // keeps the active dots roughly current
    return () => clearInterval(t)
  }, [refresh])

  // popovers close on outside click, like the rest of the app
  useEffect(() => {
    const close = (): void => setPingOpen(false)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  if (isDraft) return null

  async function invite(): Promise<void> {
    const name = username.trim().replace(/^@/, '')
    if (!name) return
    setBusy(true); setInviteMsg(null)
    try {
      if (!(await window.api.papers.inviteCollaborator(fullName, name))) return // cancelled in the confirmation
      setInviteMsg({ text: `Invite sent to ${name} — they appear here once they accept.` })
      setUsername('')
      refresh()
    } catch (e) {
      const m = (e as Error).message
      setInviteMsg({
        error: true,
        text: m.includes('only on this computer') ? 'The example paper is only on this computer, so there is nobody to invite to it.' : m.includes('USER_NOT_FOUND') ? `No GitHub user "${name}".` : "Couldn't send the invite. You need admin access to the repo."
      })
    } finally {
      setBusy(false)
    }
  }

  async function ping(c: Collaborator): Promise<void> {
    setPingMsg(null)
    try {
      await window.api.papers.ping(fullName, c.login, pingNote)
      setPingNote('')
      setPingMsg({ text: `Pinged ${nameOf(c.login)} — GitHub emails them your message (if their notification settings allow it).` })
    } catch (e) {
      setPingMsg({
        error: true,
        text: (e as Error).message.includes('only on this computer') ? 'The example paper is only on this computer, so a ping would not reach anyone.' : (e as Error).message.includes('AUTH_EXPIRED') ? 'Session expired — save once to reconnect, then ping again.' : "Couldn't ping — check your connection and that you can write to this repo."
      })
    }
  }

  const btn: React.CSSProperties = {
    height: 28, padding: '0 12px', borderRadius: 6, fontSize: 12, cursor: 'pointer',
    border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontFamily: 'inherit'
  }
  const others = collabs.filter((c) => c.login !== login)

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', paddingRight: 4 }}>
        {collabs.map((c, i) => <Avatar key={c.login} c={c} i={i} ring overlap={i > 0} link />)}
      </div>
      <button onClick={() => { setInviteOpen(true); setInviteMsg(null) }} style={btn}>Invite</button>

      <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
        <button onClick={() => { setPingOpen((o) => !o); setPingMsg(null) }} title="Ping a collaborator" style={{ ...btn, padding: '0 9px' }}>🔔</button>
        {pingOpen && (
          <div style={{
            position: 'absolute', top: 34, right: 0, width: 290, background: T.cs, zIndex: 20,
            border: `1px solid ${T.cr}`, borderRadius: 10, padding: 10, boxShadow: '0 12px 40px rgba(0,0,0,.4)'
          }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Ping a collaborator</div>
            {others.length === 0 && <div style={{ fontSize: 12, color: T.cm }}>No one else on this paper yet.</div>}
            {others.map((c, i) => {
              const picked = (pingTo ?? (others.length === 1 ? c.login : null)) === c.login
              return (
                <div key={c.login} onClick={() => setPingTo(c.login)} style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px', margin: '0 -6px', borderRadius: 6, cursor: 'pointer',
                  background: picked ? 'var(--sel)' : 'transparent', outline: picked ? `1px solid ${T.ca}` : 'none'
                }}>
                  <Avatar c={c} i={i} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12 }}>{nameOf(c.login)}{nameOf(c.login) !== c.login && <span style={{ color: T.cm }}> @{c.login}</span>}</div>
                    <div style={{ fontSize: 10.5, color: T.cm }}>{c.lastActiveAt ? `active ${ago(c.lastActiveAt)}` : 'no recent activity'}</div>
                  </div>
                </div>
              )
            })}
            {others.length > 0 && (() => {
              const target = others.find((c) => c.login === (pingTo ?? (others.length === 1 ? others[0].login : null))) ?? null
              return (
                <div style={{ marginTop: 8 }}>
                  <textarea
                    value={pingNote} onChange={(e) => setPingNote(e.target.value.slice(0, 280))} rows={3} maxLength={280}
                    placeholder={target ? `Add a short message to ${nameOf(target.login)} (optional)…` : 'Pick someone above, then add a short message (optional)…'}
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 6, border: `1px solid ${T.cr}`, background: T.ce, color: T.ct, fontSize: 12, fontFamily: 'inherit', resize: 'none', outline: 'none' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: T.cm, margin: '2px 0 6px' }}>
                    <span>{target ? `Sends ${nameOf(target.login)} an email` : 'Sends one person an email'}</span><span>{pingNote.length}/280</span>
                  </div>
                  <div style={{ fontSize: 10.5, color: T.cm, lineHeight: 1.45, marginBottom: 8 }}>
                    {target ? `Only ${nameOf(target.login)} is mentioned: GitHub emails them your message (if their notification settings allow it). ` : 'Only the person you pick is mentioned: GitHub emails them your message. '}
                    This is a note to one collaborator, not the whole team. It appears as a comment on the latest commit, so people watching the repo can see it on GitHub.
                  </div>
                  <button onClick={() => target && ping(target)} disabled={!target} style={{ ...btn, width: '100%', border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600, opacity: target ? 1 : 0.5 }}>
                    {target ? `Send ping to ${nameOf(target.login)}` : 'Send ping'}
                  </button>
                </div>
              )
            })()}
            {pingMsg && <div style={{ marginTop: 6, fontSize: 11, color: pingMsg.error ? T.error : T.ok }}>{pingMsg.text}</div>}
          </div>
        )}
      </div>

      {inviteOpen && (
        <div onClick={() => setInviteOpen(false)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 50,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div onClick={(e) => e.stopPropagation()} style={{
            width: 380, background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 14, padding: 22
          }}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Invite a collaborator</div>
            <div style={{ fontSize: 12, color: T.cm, marginBottom: 14 }}>
              They'll get a GitHub invitation to {fullName}, and can read and edit all of it once they accept. Use their GitHub username — email invites aren't supported.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') invite() }}
                placeholder="GitHub username"
                style={{
                  flex: 1, height: 32, padding: '0 10px', borderRadius: 6, border: `1px solid ${T.cr}`,
                  background: T.ce, color: T.ct, fontSize: 12, fontFamily: 'inherit', outline: 'none'
                }}
              />
              <button onClick={invite} disabled={busy || !username.trim()} style={{
                ...btn, height: 32, border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600
              }}>{busy ? 'Sending…' : 'Send'}</button>
            </div>
            {inviteMsg && <div style={{ marginTop: 8, fontSize: 12, color: inviteMsg.error ? T.error : T.ok }}>{inviteMsg.text}</div>}
            <div style={{ marginTop: 16, fontSize: 11, color: T.cm, textTransform: 'uppercase', letterSpacing: '.04em' }}>Current collaborators</div>
            <div style={{ marginTop: 6, maxHeight: 160, overflow: 'auto' }}>
              {collabs.map((c, i) => (
                <div key={c.login} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', fontSize: 12 }}>
                  <Avatar c={c} i={i} link />
                  {nameOf(c.login)}{nameOf(c.login) !== c.login && <span style={{ color: T.cm }}>&nbsp;@{c.login}</span>}{c.login === login && <span style={{ color: T.cm }}> (you)</span>}
                </div>
              ))}
            </div>
            <div style={{ textAlign: 'right', marginTop: 12 }}>
              <button onClick={() => setInviteOpen(false)} style={btn}>Done</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
