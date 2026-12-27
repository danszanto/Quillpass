// Runs the dictionary lookups off the main thread (loading a dictionary takes a moment and checking a long paper is
// real work). Messages in: init / check / suggest / add. Messages out: replies tagged with the request id.
import nspell from 'nspell'
import { PAPER_WORDS } from '../../shared/spell'
import usAff from '../../../node_modules/dictionary-en/index.aff?raw'
import usDic from '../../../node_modules/dictionary-en/index.dic?raw'
import gbAff from '../../../node_modules/dictionary-en-gb/index.aff?raw'
import gbDic from '../../../node_modules/dictionary-en-gb/index.dic?raw'

type Speller = ReturnType<typeof nspell>
const spellers: Record<string, Speller> = {}
let lang = 'en'
let personal: string[] = []

function speller(): Speller {
  if (!spellers[lang]) {
    const s = lang === 'en-GB' ? nspell(gbAff, gbDic) : nspell(usAff, usDic)
    for (const w of [...PAPER_WORDS, ...personal]) s.add(w)
    spellers[lang] = s
  }
  return spellers[lang]
}

self.onmessage = (e: MessageEvent) => {
  const m = e.data as { type: string; id?: number; lang?: string; words?: string[]; word?: string; personal?: string[] }
  if (m.type === 'init') {
    lang = m.lang ?? 'en'
    personal = m.personal ?? []
    for (const k of Object.keys(spellers)) delete spellers[k] // rebuilt with the new personal words
    ;(self as unknown as Worker).postMessage({ id: m.id, ok: true })
  } else if (m.type === 'check') {
    const s = speller()
    const bad = [...new Set(m.words ?? [])].filter((w) => !s.correct(w))
    ;(self as unknown as Worker).postMessage({ id: m.id, bad })
  } else if (m.type === 'suggest') {
    ;(self as unknown as Worker).postMessage({ id: m.id, suggestions: speller().suggest(m.word ?? '').slice(0, 6) })
  }
}
