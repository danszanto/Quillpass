// What is left to do in a paper (the To-dos tab), gathered from places that already exist: `% TODO:` / `% FIXME:`
// comments and todonotes' \todo{…} in the .tex files, and the unchecked `- [ ]` items of notes.md.

export interface TodoItem { line: number; tag: 'TODO' | 'FIXME' | 'todo' | 'note'; text: string }

export function todosIn(text: string, kind: 'tex' | 'md'): TodoItem[] {
  const out: TodoItem[] = []
  text.split('\n').forEach((raw, i) => {
    const l = raw.replace(/\r$/, '')
    if (kind === 'md') {
      const m = /^\s*[-*+]\s+\[ \]\s+(.*\S)/.exec(l)
      if (m) out.push({ line: i + 1, tag: 'note', text: m[1] })
      return
    }
    const c = /(?:^|[^\\])%+\s*(TODO|FIXME)\b[\s:.-]*(.*)$/i.exec(l) // an escaped \% is not a comment
    if (c) { out.push({ line: i + 1, tag: c[1].toUpperCase() as 'TODO' | 'FIXME', text: c[2].trim() }); return }
    const code = l.replace(/(^|[^\\])%.*$/, '$1')
    for (const t of code.matchAll(/\\todo\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) out.push({ line: i + 1, tag: 'todo', text: t[1].trim() })
  })
  return out
}
