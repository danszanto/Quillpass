// A ping is an @mention comment on the paper's latest commit; GitHub turns the mention into a notification (an email,
// if the person's notification settings allow it). The optional short message is shown under the mention.

export const PING_MESSAGE_MAX = 280

// One line, trimmed and capped; an "@" in it can't mention anyone else (a zero-width space after it stops GitHub
// treating the next word as a username), and a "#12" can't link to an issue.
export function cleanPingMessage(message: string): string {
  return message
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PING_MESSAGE_MAX)
    .replace(/@/g, '@​')
    .replace(/(^|\s)#(?=\d)/g, '$1#​')
}

export function pingBody(username: string, from: string, message?: string): string {
  const note = cleanPingMessage(message ?? '')
  const head = `@${username} — ${from.replace(/\s+/g, ' ').trim() || 'a collaborator'} is pinging you from Quillpass.`
  return note ? `${head}\n\n> ${note}` : head
}
