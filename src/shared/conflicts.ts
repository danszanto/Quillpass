// Parses git conflict markers (<<<<<<< / ======= / >>>>>>>, optional ||||||| base section)
// into text segments and conflict hunks, and puts a resolved file back together.

export type Segment =
  | { type: 'text'; text: string }
  | { type: 'conflict'; id: number; line: number; ours: string; theirs: string }  // line: 1-based, of the <<<<<<< marker

const isMarker = (line: string, mark: string): boolean =>
  line.startsWith(mark) && (line.length === mark.length || /[ \r\n]/.test(line[mark.length]))

export function parseConflicts(text: string): Segment[] {
  const lines = text.split(/(?<=\n)/) // keep line terminators so text round-trips exactly
  const out: Segment[] = []
  let state: 'text' | 'ours' | 'base' | 'theirs' = 'text'
  let buf = ''
  let raw = ''
  let ours = ''
  let theirs = ''
  let line0 = 0
  let nextId = 0

  lines.forEach((line, i) => {
    if (state === 'text') {
      if (isMarker(line, '<<<<<<<')) {
        if (buf) out.push({ type: 'text', text: buf })
        buf = ''; raw = line; ours = ''; theirs = ''; line0 = i + 1; state = 'ours'
      } else buf += line
      return
    }
    raw += line
    if (state === 'ours' || state === 'base') {
      if (state === 'ours' && isMarker(line, '|||||||')) state = 'base'
      else if (isMarker(line, '=======') && line.replace(/\r?\n$/, '') === '=======') state = 'theirs'
      else if (state === 'ours') {
        // A side that lacks a trailing newline gets the marker glued onto its last line.
        const glued = line.match(/^(.+)=======(\r?\n)?$/)
        if (glued) { ours += glued[1]; state = 'theirs' } else ours += line
      }
    } else if (isMarker(line, '>>>>>>>')) {
      out.push({ type: 'conflict', id: nextId++, line: line0, ours, theirs })
      state = 'text'
    } else {
      const glued = line.match(/^(.+?)>>>>>>> .*$/)
      if (glued) {
        theirs += glued[1]
        out.push({ type: 'conflict', id: nextId++, line: line0, ours, theirs })
        state = 'text'
      } else theirs += line
    }
  })
  if (state !== 'text') buf = raw // unterminated marker block: leave it as plain text
  if (buf) out.push({ type: 'text', text: buf })
  return out
}

export const hasConflicts = (text: string): boolean => parseConflicts(text).some((s) => s.type === 'conflict')

// resolutions: conflict id → the text to keep for that hunk.
export function resolveText(segments: Segment[], resolutions: Record<number, string>): string {
  return segments.map((s) => (s.type === 'text' ? s.text : resolutions[s.id] ?? '')).join('')
}

// ── for the editor-style resolver: where each conflict sits in a file's lines ──

export interface Block { start: number; mid: number; end: number } // 1-based lines of <<<<<<<, =======, >>>>>>>

export function findBlocks(text: string): Block[] {
  const lines = text.split('\n')
  const out: Block[] = []
  let start = 0
  let mid = 0
  lines.forEach((raw, i) => {
    const line = raw.replace(/\r$/, '')
    if (!start) { if (isMarker(line, '<<<<<<<')) start = i + 1 }
    else if (!mid) { if (line === '=======') mid = i + 1 }
    else if (isMarker(line, '>>>>>>>')) { out.push({ start, mid, end: i + 1 }); start = 0; mid = 0 }
  })
  return out
}

// The lines a conflict turns into when one side (or both, yours first) is accepted.
export function pickLines(lines: string[], b: Block, which: 'ours' | 'theirs' | 'both'): string[] {
  const ours = lines.slice(b.start, b.mid - 1)
  const theirs = lines.slice(b.mid, b.end - 1)
  return which === 'ours' ? ours : which === 'theirs' ? theirs : [...ours, ...theirs]
}
