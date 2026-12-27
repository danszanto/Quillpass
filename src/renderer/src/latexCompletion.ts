import * as monaco from './monacoApi'
import { BIB_STYLES, COMMANDS, DOCUMENT_CLASSES, ENVIRONMENTS, PACKAGES, completionContext, unclosedEnvironment } from '../../shared/latex'
import type { BibEntry, LabelKind } from '../../shared/latex'
import { indexText } from './latexIndex'

// Autocomplete for LaTeX: commands after "\", citation keys from your .bib files inside \cite{…}, labels inside
// \ref{…}, image and chapter files, environments (with the matching \end), packages and document classes.

export interface ProjectIndex {
  bib: BibEntry[]
  labels: string[]
  labelKinds: Record<string, LabelKind> // what each label names (figure, equation …)
  texFiles: string[]        // repo-relative .tex paths
  imageFiles: string[]
  customCommands: string[]  // \newcommand{\foo} names
  customEnvironments: string[]
}

// The file being edited may be ahead of what was last read from disk: take its labels and definitions from the text on screen.
function withOpenFile(index: ProjectIndex, text: string): ProjectIndex {
  const own = indexText(text)
  return {
    ...index,
    labels: [...new Set([...index.labels, ...own.labels])],
    labelKinds: { ...index.labelKinds, ...own.labelKinds },
    customCommands: [...new Set([...index.customCommands, ...own.customCommands])],
    customEnvironments: [...new Set([...index.customEnvironments, ...own.customEnvironments])]
  }
}

export const EMPTY_INDEX: ProjectIndex = { bib: [], labels: [], labelKinds: {}, texFiles: [], imageFiles: [], customCommands: [], customEnvironments: [] }

let registered = false
let current: ProjectIndex = EMPTY_INDEX
// The editor keeps this up to date as the paper's files change.
export const setProjectIndex = (index: ProjectIndex): void => { current = index }
// "Insert figure / equation reference": the next \ref{ list shows only labels of that kind (all, if there are none).
let onlyKind: LabelKind | null = null
export const suggestLabelsOf = (kind: LabelKind): void => { onlyKind = kind }

export function registerLatexCompletion(): void {
  if (registered) return
  registered = true
  const K = monaco.languages.CompletionItemKind
  monaco.languages.registerCompletionItemProvider('latex', {
    triggerCharacters: ['\\', '{', ','],
    provideCompletionItems(model, position) {
      const line = model.getLineContent(position.lineNumber)
      const before = line.slice(0, position.column - 1)
      const ctx = completionContext(before)
      if (!ctx) return { suggestions: [] }
      const index = withOpenFile(current, model.getValue())
      const nextChar = line[position.column - 1]
      // for a command the typed backslash stays; everything else replaces what has been typed so far
      const range = (closeBrace = false): monaco.IRange => ({
        startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
        startColumn: ctx.start + 1 + (ctx.kind === 'command' ? 1 : 0), endColumn: position.column + (closeBrace && nextChar === '}' ? 1 : 0)
      })
      const list = (items: string[], kind: monaco.languages.CompletionItemKind, detail?: string): monaco.languages.CompletionItem[] =>
        items.map((label) => ({ label, kind, detail, insertText: label, range: range() }))

      let suggestions: monaco.languages.CompletionItem[] = []
      switch (ctx.kind) {
        case 'command':
          suggestions = [
            ...COMMANDS.map((c) => ({
              // matching the description too lets you search: \infinity → \infty, \bold → \textbf, \arrow → every arrow
              label: `\\${c.name}`, kind: K.Function, detail: c.detail, filterText: `${c.name} ${c.detail}`,
              insertText: c.snippet ?? c.name, insertTextRules: c.snippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
              range: range()
            })),
            ...index.customCommands.map((name) => ({ label: `\\${name}`, kind: K.Function, detail: 'Defined in this paper', filterText: name, insertText: name, sortText: '0' + name, range: range() }))
          ]
          break
        case 'cite':
          suggestions = index.bib.map((e) => ({
            label: e.key, kind: K.Reference, detail: [e.author, e.year].filter(Boolean).join(' · '),
            documentation: e.title, insertText: e.key, filterText: `${e.key} ${e.author ?? ''} ${e.title ?? ''}`, range: range()
          }))
          break
        case 'ref': {
          const kind = onlyKind
          onlyKind = null
          const of = kind ? index.labels.filter((l) => index.labelKinds[l] === kind) : []
          suggestions = (of.length ? of : index.labels).map((label) => ({ label, kind: K.Constant, detail: index.labelKinds[label] && index.labelKinds[label] !== 'other' ? index.labelKinds[label] : 'label', insertText: label, range: range() }))
          break
        }
        case 'graphics':
          suggestions = list(index.imageFiles, K.File, 'image')
          break
        case 'input':
          suggestions = list(index.texFiles.map((f) => f.replace(/\.tex$/i, '')), K.File, 'file')
          break
        case 'env': {
          const isBegin = /\\begin\{[^}]*$/.test(before)
          const open = unclosedEnvironment(model.getValueInRange({ startLineNumber: 1, startColumn: 1, endLineNumber: position.lineNumber, endColumn: ctx.start + 1 }))
          const names = [...new Set([...index.customEnvironments, ...ENVIRONMENTS])]
          suggestions = names.map((name) => isBegin
            ? { label: name, kind: K.Module, detail: 'environment', insertText: `${name}}\n\t$0\n\\end{${name}}`, insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, range: range(true) }
            : { label: name, kind: K.Module, detail: name === open ? 'closes the open environment' : 'environment', insertText: `${name}}`, sortText: name === open ? '0' : '1' + name, preselect: name === open, range: range(true) })
          break
        }
        case 'package': suggestions = list(PACKAGES, K.Module, 'package'); break
        case 'class': suggestions = list(DOCUMENT_CLASSES, K.Module, 'document class'); break
        case 'bibstyle': suggestions = list(BIB_STYLES, K.Module, 'bibliography style'); break
      }
      return { suggestions }
    }
  })
}
