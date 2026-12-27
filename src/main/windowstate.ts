// Where the window was left. Pure: index.ts passes in the display areas and the saved JSON, so windowstate.check.mjs can test it.
export interface Rect { x: number; y: number; width: number; height: number }
export interface WindowState extends Rect { maximized: boolean }

export const MIN_SIZE = { width: 960, height: 600 }
const VISIBLE = 100 // px, both across and down, of the saved window that must still be on some screen, or the screen it was on has gone

const across = (a0: number, a1: number, b0: number, b1: number): number => Math.min(a1, b1) - Math.max(a0, b0)
const visible = (a: Rect, b: Rect): boolean => across(a.x, a.x + a.width, b.x, b.x + b.width) >= VISIBLE && across(a.y, a.y + a.height, b.y, b.y + b.height) >= VISIBLE

// What to open with: the saved state if it is sound and still on a screen; null = nothing usable (a first launch, a damaged
// file, a monitor that is no longer there), and the caller opens maximized.
export function usableState(saved: unknown, areas: Rect[]): WindowState | null {
  const s = saved as Partial<WindowState> | null
  if (!s || typeof s !== 'object') return null
  const ints = [s.x, s.y, s.width, s.height]
  if (!ints.every((n) => Number.isInteger(n)) || typeof s.maximized !== 'boolean') return null
  const r = { x: s.x as number, y: s.y as number, width: s.width as number, height: s.height as number }
  if (r.width < MIN_SIZE.width || r.height < MIN_SIZE.height) return null
  if (!areas.some((a) => visible(r, a))) return null
  return { ...r, maximized: s.maximized }
}
