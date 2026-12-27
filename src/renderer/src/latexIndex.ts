import { labelKinds, parseBib, parseLabels } from '../../shared/latex'
import type { FileTreeNode } from '../../shared/types'
import type { ProjectIndex } from './latexCompletion'

// What autocomplete knows about a paper: citation keys from every .bib file, labels and your own \newcommand /
// \newenvironment definitions from every .tex file, and the paper's image and chapter files.

const IMAGE = /\.(png|jpe?g|pdf|eps|svg)$/i
const MAX_FILES = 200

// The definitions and labels in one piece of .tex text.
export function indexText(text: string): Pick<ProjectIndex, 'labels' | 'labelKinds' | 'customCommands' | 'customEnvironments'> {
  const code = text.replace(/(^|[^\\])%.*$/gm, '$1')
  const customCommands = [
    ...[...code.matchAll(/\\(?:re|provide)?newcommand\*?\s*\{?\s*\\([a-zA-Z@]+)/g)].map((m) => m[1]),
    ...[...code.matchAll(/\\(?:DeclareMathOperator|DeclareRobustCommand)\*?\s*\{?\s*\\([a-zA-Z@]+)/g)].map((m) => m[1]),
    ...[...code.matchAll(/\\def\s*\\([a-zA-Z@]+)/g)].map((m) => m[1])
  ]
  const customEnvironments = [...code.matchAll(/\\(?:re)?newenvironment\*?\s*\{([^}]+)\}/g)].map((m) => m[1])
  return { labels: parseLabels(text), labelKinds: labelKinds(text), customCommands, customEnvironments }
}

const flatten = (nodes: FileTreeNode[]): string[] => nodes.flatMap((n) => (n.type === 'dir' ? flatten(n.children ?? []) : [n.path]))

export async function buildIndex(fullName: string, tree: FileTreeNode[]): Promise<ProjectIndex> {
  const files = flatten(tree).filter((p) => !p.startsWith('.'))
  const index: ProjectIndex = {
    bib: [], labels: [], labelKinds: {}, customCommands: [], customEnvironments: [],
    texFiles: files.filter((p) => /\.tex$/i.test(p)),
    imageFiles: files.filter((p) => IMAGE.test(p))
  }
  const readable = files.filter((p) => /\.(tex|bib|sty|cls)$/i.test(p)).slice(0, MAX_FILES)
  const texts = await Promise.all(readable.map((p) => window.api.editor.readFile(fullName, p).catch(() => '')))
  readable.forEach((p, i) => {
    if (/\.bib$/i.test(p)) index.bib.push(...parseBib(texts[i]))
    else {
      const t = indexText(texts[i])
      index.labels.push(...t.labels); Object.assign(index.labelKinds, t.labelKinds); index.customCommands.push(...t.customCommands); index.customEnvironments.push(...t.customEnvironments)
    }
  })
  index.labels = [...new Set(index.labels)]
  index.customCommands = [...new Set(index.customCommands)]
  index.customEnvironments = [...new Set(index.customEnvironments)]
  return index
}
