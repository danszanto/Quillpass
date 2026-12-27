// Word count of a paper: the prose only (no commands, maths, comments, citation keys, bibliography or preamble),
// like TeXcount's default. Built on the spell checker's word finder, so the two agree on what counts as text.
import { spellWords } from './spell.ts'
import { resolveInput, scanStructure } from './outline.ts'

// ponytail: a word with an accent command inside ("Schr{\"o}dinger") is not counted; TeXcount counts it once.
export function wordCount(text: string): number {
  const open = text.indexOf('\\begin{document}')
  const close = text.indexOf('\\end{document}')
  const body = open < 0 ? text : text.slice(open + 16, close < 0 ? undefined : close)
  return spellWords(body, true).length
}

// The whole paper: `root` plus everything it \input / \include s (a file included twice counts twice, as it prints twice).
export async function paperWordCount(read: (path: string) => Promise<string | null>, root: string): Promise<number> {
  const walk = async (file: string, chain: string[]): Promise<number> => {
    if (chain.includes(file) || chain.length > 8) return 0
    const text = await read(file)
    if (text === null) return 0
    let n = wordCount(text)
    for (const p of scanStructure(text)) if (p.kind === 'input') n += await walk(resolveInput(p.path), [...chain, file])
    return n
  }
  return walk(root, [])
}
