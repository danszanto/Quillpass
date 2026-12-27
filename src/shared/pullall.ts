// The one-line result of "Pull all": what was brought up to date and what was left alone, and why.
export interface PullAllItem { fullName: string; status: string; commits?: number; error?: string }

const list = (names: string[]): string => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`)
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

export function summarizePullAll(items: PullAllItem[], title: (fullName: string) => string = (n) => n.split('/')[1] ?? n): string {
  if (!items.length) return 'No downloaded papers to pull.'
  const names = (statuses: string[]): string[] => items.filter((i) => statuses.includes(i.status)).map((i) => title(i.fullName))
  const updated = items.filter((i) => i.status === 'updated')
  const parts: string[] = []
  if (updated.length) parts.push(`Pulled ${plural(updated.length, 'paper')} (${plural(updated.reduce((n, i) => n + (i.commits ?? 0), 0), 'new commit')}).`)
  const dirty = names(['dirty'])
  if (dirty.length) parts.push(`Skipped ${list(dirty)}: unsaved changes — open it, Save & push, then Pull.`)
  const merge = names(['diverged', 'conflict', 'unsupported'])
  if (merge.length) parts.push(`${list(merge)} changed in both places — open it and Pull to merge.`)
  const failed = names(['error'])
  if (failed.length) parts.push(`Couldn't pull ${list(failed)}.`)
  return parts.length ? parts.join(' ') : `All ${plural(items.length, 'paper')} up to date.`
}
