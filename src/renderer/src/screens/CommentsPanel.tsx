import { isExamplePerson } from '../../../shared/example'
import React, { useState } from 'react'
import type { Anchor, Thread } from '../../../shared/comments'
import { pendingMention, splitMentions } from '../../../shared/mentions'
import type { ForMe } from '../../../shared/mentions'
import { fullNameOf, githubProfile, nameOf, useNames } from '../names'
import { isShortcut } from '../shortcutKeys'

const T = {
  cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ce: 'var(--ce)',
  error: 'var(--error)', ok: 'var(--success)'
}
const AVATAR_COLORS = ['#3d7c5f', '#5a52b5', '#b5525a', '#4a86b0']

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`
  return `${Math.round(mins / (60 * 24))}d ago`
}

// GitHub serves every user's avatar at github.com/<login>.png; offline or unknown users fall back to an initial.
// Clicking it opens their GitHub profile in the browser (not for the example paper's made-up people).
export function Avatar({ login, size = 22 }: { login: string; size?: number }): React.JSX.Element {
  useNames()
  const [failed, setFailed] = useState(() => isExamplePerson(login)) // made-up people: never ask GitHub for their picture
  const color = AVATAR_COLORS[Array.from(login).reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_COLORS.length]
  const real = !isExamplePerson(login)
  const pic = failed ? (
    <div style={{ width: size, height: size, borderRadius: '50%', background: color, color: '#fff', fontSize: size * 0.45, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {login.charAt(0).toUpperCase()}
    </div>
  ) : (
    <img src={`https://github.com/${encodeURIComponent(login)}.png?size=${size * 2}`} width={size} height={size} alt="" onError={() => setFailed(true)}
      style={{ borderRadius: '50%', flexShrink: 0, background: T.cr, display: 'block' }} />
  )
  return (
    <span role={real ? 'link' : undefined} title={real ? `${fullNameOf(login)} — open GitHub profile` : nameOf(login)}
      onClick={real ? (e) => { e.stopPropagation(); e.preventDefault(); window.open(githubProfile(login)) } : undefined}
      style={{ display: 'inline-flex', flexShrink: 0, borderRadius: '50%', cursor: real ? 'pointer' : 'default' }}>
      {pic}
    </span>
  )
}

interface Props {
  threads: Thread[]
  activeId: string | null
  staleIds: string[]                          // threads whose quoted text can no longer be found in the file
  composer: Anchor | null                     // set while the "new comment" box is open
  canComment: boolean                         // a file is open to attach a comment to
  onStartComposer: () => void
  onCancelComposer: () => void
  onPost: (body: string) => Promise<void>
  onReply: (threadId: string, body: string) => Promise<void>
  onSetResolved: (threadId: string, resolved: boolean) => Promise<void>
  onDelete: (threadId: string, replyId?: string) => Promise<void>
  me: string                                  // the signed-in user: only their own comments can be edited
  people: string[]                            // the paper's collaborators, offered when typing @
  forMe: ForMe[]                              // threads with something new that mentions or answers the user
  onEdit: (threadId: string, body: string, replyId?: string) => Promise<void>
  onSelect: (t: Thread) => void
  onMarkRead: () => void                      // the user has seen what is new for them
}

// While the text ends in a half-typed @name, the matching collaborators (by username or display name) appear as buttons that
// finish it with their username.
// ponytail: assumes the caret is at the end of the text (it nearly always is); a real caret-aware popup if that bites.
function MentionHints({ text, people, onPick }: { text: string; people: string[]; onPick: (text: string) => void }): React.JSX.Element | null {
  useNames()
  const m = pendingMention(text)
  if (!m) return null
  const pre = m.prefix.toLowerCase()
  const opts = people.filter((l) => (l.toLowerCase().startsWith(pre) || nameOf(l).toLowerCase().split(/\s+/).some((w) => w.startsWith(pre))) && l.toLowerCase() !== pre).slice(0, 5)
  if (!opts.length) return null
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
      {opts.map((l) => (
        <button key={l} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(`${text.slice(0, m.start)}@${l} `)}
          style={{ height: 20, padding: '0 8px', borderRadius: 10, border: `1px solid ${T.cr}`, background: 'var(--sel)', color: T.ca, fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>@{l}{nameOf(l) !== l && <span style={{ color: T.cm, marginLeft: 5 }}>{nameOf(l)}</span>}</button>
      ))}
    </div>
  )
}

// A comment's text with its @mentions highlighted.
const Body = ({ text }: { text: string }): React.JSX.Element => (
  <>{splitMentions(text).map((p, i) => (p.mention ? <span key={i} title={fullNameOf(p.text.slice(1))} style={{ color: T.ca, fontWeight: 600 }}>{p.text}</span> : <React.Fragment key={i}>{p.text}</React.Fragment>))}</>
)

export default function CommentsPanel(p: Props): React.JSX.Element {
  useNames()
  const [tab, setTab] = useState<'active' | 'resolved'>('active')
  const [draft, setDraft] = useState('')
  const [replies, setReplies] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null) // the comment or reply being edited
  const [confirm, setConfirm] = useState<string | null>(null) // thread or reply id awaiting "Delete?" confirmation

  const active = p.threads.filter((t) => !t.resolved)
  const resolved = p.threads.filter((t) => t.resolved)
  const shown = tab === 'active' ? active : resolved

  async function run(fn: () => Promise<void>): Promise<void> {
    setBusy(true)
    try { await fn() } finally { setBusy(false) }
  }
  const post = (): Promise<void> => run(async () => { await p.onPost(draft); setDraft('') })

  const btn: React.CSSProperties = { height: 26, padding: '0 10px', borderRadius: 6, fontSize: 12, cursor: 'pointer', border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontFamily: 'inherit' }
  const tabBtn = (id: 'active' | 'resolved', label: string, n: number): React.JSX.Element => (
    <button onClick={() => setTab(id)} style={{ ...btn, border: 'none', height: 24, padding: '0 6px', whiteSpace: 'nowrap', background: tab === id ? 'var(--sel)' : 'transparent', color: tab === id ? T.ct : T.cm }}>{label} ({n})</button>
  )
  // A small Delete link; the first click asks "Delete?", the second does it.
  const del = (id: string, thread: string, what: 'comment' | 'reply'): React.JSX.Element => confirm === id ? (
    <span onClick={(e) => e.stopPropagation()} style={{ marginLeft: 'auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, alignItems: 'center', fontSize: 11, color: T.error, whiteSpace: 'nowrap' }}>
      Delete {what}?
      <button disabled={busy} onClick={() => run(async () => { await p.onDelete(thread, what === 'reply' ? id : undefined); setConfirm(null) })} style={{ ...btn, height: 22, color: T.error, borderColor: T.error }}>Delete</button>
      <button onClick={() => setConfirm(null)} style={{ ...btn, height: 22 }}>Keep</button>
    </span>
  ) : (
    <button title={`Delete this ${what}`} onClick={(e) => { e.stopPropagation(); setConfirm(id) }} style={{ ...btn, height: what === 'reply' ? 18 : 26, border: 'none', color: T.cm, padding: '0 6px', marginLeft: what === 'reply' ? 'auto' : 0, fontSize: 11 }}>Delete</button>
  )
  // The text of a comment or reply: plain, or a box with Save/Cancel while its author is editing it.
  const bodyOf = (id: string, thread: string, reply: boolean, body: string, editedAt?: string): React.JSX.Element => editing?.id === id ? (
    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 4 }}>
      <textarea
        autoFocus rows={3} value={editing.text} style={input}
        onChange={(e) => setEditing({ id, text: e.target.value })}
        onKeyDown={(e) => {
          if (isShortcut(e, 'comment.post') && editing.text.trim()) { e.preventDefault(); run(async () => { await p.onEdit(thread, editing.text.trim(), reply ? id : undefined); setEditing(null) }) }
          else if (e.key === 'Escape') setEditing(null)
        }}
      />
      <MentionHints text={editing.text} people={p.people} onPick={(text) => setEditing({ id, text })} />
      <div style={{ display: 'flex', gap: 6, marginTop: 6, justifyContent: 'flex-end' }}>
        <button onClick={() => setEditing(null)} style={btn}>Cancel</button>
        <button disabled={busy || !editing.text.trim() || editing.text.trim() === body} onClick={() => run(async () => { await p.onEdit(thread, editing.text.trim(), reply ? id : undefined); setEditing(null) })} style={{ ...btn, border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600, opacity: editing.text.trim() && editing.text.trim() !== body ? 1 : 0.5 }}>Save</button>
      </div>
    </div>
  ) : (
    <div style={{ fontSize: 12.5, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: reply ? 2 : 0 }}>
      <Body text={body} />
      {editedAt && <span title={`Edited ${ago(editedAt)}`} style={{ marginLeft: 6, fontSize: 10.5, color: T.cm }}>(edited)</span>}
    </div>
  )
  const edit = (id: string, body: string, author: string, reply: boolean): React.JSX.Element | null => author === p.me && editing?.id !== id ? (
    <button title={`Edit this ${reply ? 'reply' : 'comment'}`} onClick={(e) => { e.stopPropagation(); setEditing({ id, text: body }) }} style={{ ...btn, height: reply ? 18 : 26, border: 'none', color: T.cm, padding: '0 6px', marginLeft: reply ? 'auto' : 0, fontSize: 11 }}>Edit</button>
  ) : null
  const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 6, border: `1px solid ${T.cr}`, background: T.ce, color: T.ct, fontSize: 12.5, fontFamily: 'inherit', resize: 'vertical', outline: 'none' }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: T.cb, color: T.ct, minWidth: 0 }}>
      <div style={{ height: 34, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, padding: '0 8px 0 10px', borderBottom: `1px solid ${T.cr}`, fontSize: 12 }}>
        <span style={{ marginRight: 4, whiteSpace: 'nowrap' }}>Comments</span>
        {tabBtn('active', 'Active', active.length)}
        {tabBtn('resolved', 'Resolved', resolved.length)}
        <span style={{ flex: 1 }} />
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {p.forMe.length > 0 && <button onClick={p.onMarkRead} title="Clear the @ you / new reply tags" style={{ ...btn, border: 'none', color: T.ca, padding: 0, alignSelf: 'flex-end', height: 18, fontSize: 11.5 }}>Mark {p.forMe.length} read</button>}
        {p.composer ? (
          <div style={{ background: T.cs, border: `1px solid ${T.ca}`, borderRadius: 10, padding: 10 }}>
            <div style={{ fontSize: 11, color: T.cm, marginBottom: 6, lineHeight: 1.45 }}>
              Commenting on {p.composer.quote ? <em style={{ color: T.ct }}>“{p.composer.quote.length > 80 ? p.composer.quote.slice(0, 80) + '…' : p.composer.quote}”</em> : 'the line'} · {p.composer.file}:{p.composer.line}
            </div>
            <textarea
              autoFocus value={draft} rows={3} placeholder="Write a comment…" style={input}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (isShortcut(e, 'comment.post') && draft.trim()) { e.preventDefault(); post() } else if (e.key === 'Escape') p.onCancelComposer() }}
            />
            <MentionHints text={draft} people={p.people} onPick={setDraft} />
            <div style={{ display: 'flex', gap: 6, marginTop: 6, justifyContent: 'flex-end' }}>
              <button onClick={() => { setDraft(''); p.onCancelComposer() }} style={btn}>Cancel</button>
              <button onClick={post} disabled={busy || !draft.trim()} style={{ ...btn, border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600, opacity: draft.trim() ? 1 : 0.5 }}>Comment</button>
            </div>
          </div>
        ) : (
          <button onClick={p.onStartComposer} disabled={!p.canComment} title="Comment on the selected text, or on the cursor's line" style={{ ...btn, height: 30, border: `1px dashed ${T.cr}`, color: T.ca, opacity: p.canComment ? 1 : 0.5 }}>
            + Add comment
          </button>
        )}

        {shown.length === 0 && !p.composer && (
          <div style={{ fontSize: 12, color: T.cm, lineHeight: 1.6, padding: '8px 2px' }}>
            {tab === 'active'
              ? 'No open comments. Select some text in the editor (or just put the cursor on a line) and click “+ Add comment”.'
              : 'Nothing resolved yet.'}
          </div>
        )}

        {shown.map((t, i) => (
          <div
            key={t.id}
            onClick={() => p.onSelect(t)}
            style={{ background: T.cs, border: `1px solid ${p.activeId === t.id ? T.ca : T.cr}`, borderRadius: 10, padding: 10, cursor: 'pointer', opacity: t.resolved ? 0.85 : 1 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {!t.resolved && <span title="Matches the number on the PDF" style={{ width: 18, height: 18, borderRadius: '50%', background: T.ca, color: 'var(--pt)', fontSize: 10.5, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{i + 1}</span>}
              <Avatar login={t.author} />
              <div title={fullNameOf(t.author)} style={{ fontSize: 12.5, fontWeight: 600 }}>{nameOf(t.author)}</div>
              <div style={{ fontSize: 11, color: T.cm }}>{ago(t.at)}</div>
              {p.forMe.find((f) => f.thread === t.id) && (
                <span title="New since you last had the comments open" style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 600, color: 'var(--pt)', background: T.ca, borderRadius: 8, padding: '1px 7px' }}>
                  {p.forMe.find((f) => f.thread === t.id)!.reason === 'mention' ? '@ you' : 'new reply'}
                </span>
              )}
            </div>
            <div style={{ fontSize: 11, color: T.cm, margin: '6px 0 4px', lineHeight: 1.4 }}>
              {t.anchor.quote ? <em>“{t.anchor.quote.length > 90 ? t.anchor.quote.slice(0, 90) + '…' : t.anchor.quote}”</em> : 'whole line'} · {t.anchor.file}:{t.anchor.line}
              {p.staleIds.includes(t.id) && <span title="The commented text has been edited or removed" style={{ marginLeft: 6, color: T.error }}>· text changed</span>}
            </div>
            {bodyOf(t.id, t.id, false, t.body, t.editedAt)}

            {t.replies.map((r) => (
              <div key={r.id} style={{ marginTop: 8, paddingLeft: 10, borderLeft: `2px solid ${T.cr}` }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <Avatar login={r.author} size={16} />
                  <span title={fullNameOf(r.author)} style={{ fontSize: 12, fontWeight: 600 }}>{nameOf(r.author)}</span>
                  <span style={{ fontSize: 11, color: T.cm }}>{ago(r.at)}</span>
                  {edit(r.id, r.body, r.author, true)}
                  {del(r.id, t.id, 'reply')}
                </div>
                {bodyOf(r.id, t.id, true, r.body, r.editedAt)}
              </div>
            ))}

            {t.resolved && t.resolvedBy && (
              <div style={{ fontSize: 11, color: T.ok, marginTop: 8 }}>Resolved by {nameOf(t.resolvedBy)} · {ago(t.resolvedAt ?? t.at)}</div>
            )}

            <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 8 }}>
              <textarea
                rows={1} placeholder="Reply…" value={replies[t.id] ?? ''} style={{ ...input, resize: 'none' }}
                onChange={(e) => setReplies((r) => ({ ...r, [t.id]: e.target.value }))}
                onKeyDown={(e) => {
                  const text = (replies[t.id] ?? '').trim()
                  if (isShortcut(e, 'comment.post') && text) {
                    e.preventDefault()
                    run(async () => { await p.onReply(t.id, text); setReplies((r) => ({ ...r, [t.id]: '' })) })
                  }
                }}
              />
              <MentionHints text={replies[t.id] ?? ''} people={p.people} onPick={(text) => setReplies((r) => ({ ...r, [t.id]: text }))} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, justifyContent: 'flex-end' }}>
                {(replies[t.id] ?? '').trim() && (
                  <button disabled={busy} onClick={() => run(async () => { await p.onReply(t.id, (replies[t.id] ?? '').trim()); setReplies((r) => ({ ...r, [t.id]: '' })) })} style={btn}>Reply</button>
                )}
                {edit(t.id, t.body, t.author, false)}
                {del(t.id, t.id, 'comment')}
                <button disabled={busy} onClick={() => run(() => p.onSetResolved(t.id, !t.resolved))} style={{ ...btn, color: t.resolved ? T.ct : T.ok }}>
                  {t.resolved ? 'Reopen' : 'Resolve'}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
