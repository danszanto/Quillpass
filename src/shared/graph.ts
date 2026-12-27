// The commit graph for History's Tree view: which column ("lane") each commit sits in and which lines run between rows.
// Commits come newest first (parents after children, as `git log` gives them). Each lane remembers which commit it is
// waiting for; a commit takes the lane that was waiting for it, hands its first parent that same lane, and opens or joins
// a lane for any further parent (a merge). Lanes are reused once they close.

export interface GraphRow {
  oid: string
  lane: number
  top: boolean           // a line arrives at this commit from above (false for the tip of a branch)
  through: number[]      // lanes whose line runs straight through this row (they belong to other commits)
  joining: number[]      // other lanes that end at this commit: their lines curve in from the top
  parents: number[]      // lanes of this commit's parents: the first is straight down in `lane` (when it has a parent), others curve out
  lanes: number          // how many lanes this row needs (for the width)
}

export function layoutGraph(commits: { oid: string; parents: string[] }[]): GraphRow[] {
  const waiting: (string | null)[] = []      // waiting[i]: the commit lane i is heading for
  const free = (): number => { const i = waiting.indexOf(null); if (i >= 0) return i; waiting.push(null); return waiting.length - 1 }
  const rows: GraphRow[] = []
  for (const c of commits) {
    const mine = waiting.map((w, i) => (w === c.oid ? i : -1)).filter((i) => i >= 0)
    const lane = mine.length ? mine[0] : free()
    const through = waiting.map((w, i) => (w !== null && !mine.includes(i) && i !== lane ? i : -1)).filter((i) => i >= 0)
    const joining = mine.filter((i) => i !== lane)
    for (const i of mine) waiting[i] = null
    const parents: number[] = []
    c.parents.forEach((p, k) => {
      if (k === 0) { waiting[lane] = p; parents.push(lane) } // two lanes may wait for the same commit; it takes the left one and the other joins it
      else if (waiting.indexOf(p) >= 0) parents.push(waiting.indexOf(p))
      else { const l = free(); waiting[l] = p; parents.push(l) }
    })
    if (!c.parents.length) waiting[lane] = null
    rows.push({ oid: c.oid, lane, top: mine.length > 0, through, joining, parents, lanes: Math.max(waiting.length, lane + 1, ...parents.map((p) => p + 1), ...joining.map((j) => j + 1)) })
  }
  return rows
}
