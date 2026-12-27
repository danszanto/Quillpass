import { useEffect, useState } from 'react'

// People are stored by GitHub username; this shows their display name instead ("Daniel Szanto" for danszanto).
// nameOf() answers at once — the name when known, else the username — and asks the main process for unknown ones
// (batched); components that call useNames() re-render when answers arrive.

const known = new Map<string, string>()   // login → display name ('' = they have none, show the login)
const asked = new Set<string>()
const listeners = new Set<() => void>()
let queue: string[] = []

function request(login: string): void {
  if (asked.has(login)) return
  asked.add(login)
  queue.push(login)
  if (queue.length > 1) return
  setTimeout(() => {
    const batch = queue
    queue = []
    window.api.people.names(batch)
      .then((names) => { for (const l of batch) known.set(l, names[l] ?? ''); listeners.forEach((f) => f()) })
      .catch(() => { for (const l of batch) asked.delete(l) }) // offline: try again on a later render
  }, 0)
}

export function nameOf(login: string): string {
  if (!login) return login
  const n = known.get(login)
  if (n === undefined) request(login)
  return n || login
}

// "Daniel Szanto (@danszanto)", or just the username when there is no display name: for tooltips, to tell people apart.
export function fullNameOf(login: string): string {
  const n = nameOf(login)
  return n === login ? `@${login}` : `${n} (@${login})`
}

export function githubProfile(login: string): string {
  return `https://github.com/${encodeURIComponent(login)}`
}

// Re-renders the calling component when names arrive.
export function useNames(): void {
  const [, bump] = useState(0)
  useEffect(() => {
    const f = (): void => bump((n) => n + 1)
    listeners.add(f)
    return () => { listeners.delete(f) }
  }, [])
}
