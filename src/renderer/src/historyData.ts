import { useCallback, useEffect, useState } from 'react'
import type { CommitInfo } from '../../shared/history'
import type { Version } from '../../shared/versions'

// The paper's commits and named versions, shared by the History and Diff panes and the bar along the bottom. `reload`
// is called after anything that changes them (a save, a pull, a restore, a merge, a version added or removed).
export function useHistoryData(fullName: string): { commits: CommitInfo[] | null; versions: Version[]; reload: () => void } {
  const [commits, setCommits] = useState<CommitInfo[] | null>(null)
  const [versions, setVersions] = useState<Version[]>([])
  const reload = useCallback(() => {
    window.api.history.commits(fullName).then(setCommits).catch(() => setCommits([]))
    window.api.versions.list(fullName).then(setVersions).catch(() => {})
  }, [fullName])
  useEffect(reload, [reload])
  return { commits, versions, reload }
}

export const ago = (iso: string): string => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`
  return `${Math.round(mins / (60 * 24))}d ago`
}
