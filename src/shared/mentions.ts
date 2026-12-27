// @mentions in comments. A mention is just text in the comment (nothing is sent anywhere); this finds them, finds what is
// new for the signed-in user, and splits a body for highlighting. GitHub logins are letters, digits and single hyphens.
import type { Thread } from './comments.ts'

const MENTION = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})/g

export const mentionsOf = (body: string): string[] => [...body.matchAll(MENTION)].map((m) => m[2].toLowerCase())

export interface BodyPart { text: string; mention?: boolean }
export function splitMentions(body: string): BodyPart[] {
  const parts: BodyPart[] = []
  let at = 0
  for (const m of body.matchAll(MENTION)) {
    const start = m.index! + m[1].length
    if (start > at) parts.push({ text: body.slice(at, start) })
    parts.push({ text: `@${m[2]}`, mention: true })
    at = start + m[2].length + 1
  }
  if (at < body.length) parts.push({ text: body.slice(at) })
  return parts
}

export interface ForMe { thread: string; reason: 'mention' | 'reply' }

// What is new since `since` and meant for `me`: a comment or reply (by someone else) that @mentions me, or a reply by
// someone else in a thread I started or took part in. One entry per thread (a mention wins over a plain reply).
export function newForMe(threads: Thread[], me: string, since: string): ForMe[] {
  const mine = me.toLowerCase()
  const out: ForMe[] = []
  for (const t of threads) {
    let reason: ForMe['reason'] | null = null
    const items = [{ author: t.author, at: t.at, body: t.body }, ...t.replies]
    items.forEach((x, i) => {
      if (x.author.toLowerCase() === mine || x.at <= since) return
      if (mentionsOf(x.body).includes(mine)) reason = 'mention'
      else if (i > 0 && reason !== 'mention' && items.slice(0, i).some((p) => p.author.toLowerCase() === mine)) reason = 'reply'
    })
    if (reason) out.push({ thread: t.id, reason })
  }
  return out
}

// "…hey @bo" → { start, prefix: 'bo' } when the text ends in a half-typed mention, else null.
export function pendingMention(text: string): { start: number; prefix: string } | null {
  const m = text.match(/(^|[^A-Za-z0-9_@])@([A-Za-z0-9-]*)$/)
  return m ? { start: text.length - m[2].length - 1, prefix: m[2] } : null
}
