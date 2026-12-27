// A small offline grammar check for the prose of a .tex file. Nothing leaves the computer: these are hand-written rules
// that rarely misfire, not a language model. It reads the same words the spell check does (commands, maths, comments
// and citation keys are already left out) and looks at each word and the text between it and the one before.
//
// ponytail: a handful of high-precision rules (repeated words, a/an, sentence capitals, comma and full-stop spacing,
// "could of", "more then", ",,"). Real grammar (agreement, tense) would need an offline engine such as LanguageTool,
// which is Java and hundreds of MB: add one if these rules prove too little.
import { spellWords } from './spell.ts'

export interface GrammarIssue { start: number; end: number; message: string; replacements: string[] }

// Abbreviations that end in a full stop without ending the sentence ("e.g. the", "et al. found", "Fig. 3").
const ABBREV = new Set(['e.g', 'i.e', 'al', 'etc', 'vs', 'cf', 'fig', 'figs', 'eq', 'eqs', 'sec', 'secs', 'ch', 'no', 'nos', 'approx', 'resp', 'viz', 'ca', 'dr', 'mr', 'mrs', 'ms', 'prof', 'st', 'vol', 'pp', 'p', 'ed', 'eds', 'tab', 'ref', 'refs', 'app', 'thm', 'def', 'lem', 'prop', 'cor', 'incl', 'est', 'max', 'min', 'avg', 'std', 'dept', 'univ', 'inc', 'ltd', 'co', 'jr', 'sr'])
// Doubled words that are correct English.
const DOUBLE_OK = new Set(['that', 'had', 'is', 'do', 'can', 'very', 'bye', 'no', 'so', 'yeah', 'ha'])
const COMPARATIVE = new Set(['more', 'less', 'better', 'worse', 'rather', 'other', 'greater', 'larger', 'smaller', 'higher', 'lower', 'fewer', 'faster', 'slower', 'longer', 'shorter', 'earlier', 'later', 'bigger', 'stronger', 'weaker'])

// Does a word start with a vowel sound? Spelling-based, with the usual exceptions; null when unsure (then no advice).
function vowelSound(word: string): boolean | null {
  const w = word.toLowerCase()
  if (!/^[a-z]/.test(w)) return null
  if (word.length > 1 && word === word.toUpperCase()) return null // an acronym: "an MRI" but "a NASA probe" — can't tell
  if (/^(hour|honest|honou?r|heir)/.test(w)) return true
  if (/^uni[dmn]/.test(w)) return null // "an unimportant" but "a unimodal"
  if (/^(uni|use|usa|usu|uti|uto|ura|uri|ure|eu|ewe|ubiq|unan|one(?![a-z])|once)/.test(w)) return false // a "you"/"wun" sound
  return /^[aeiou]/.test(w)
}

const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1)

export function grammarIssues(text: string): GrammarIssue[] {
  const words = spellWords(text, true)
  const out: GrammarIssue[] = []
  for (let k = 0; k < words.length; k++) {
    const w = words[k]
    const prev = words[k - 1]
    const gap = prev ? text.slice(prev.end, w.start) : ''
    const lower = w.word.toLowerCase()
    const plain = /^[ \t]+$|^[ \t]*\r?\n[ \t]*$/.test(gap) // only spaces (or one line break) between the two words

    if (prev && plain && lower === prev.word.toLowerCase() && /\p{L}/u.test(lower) && !DOUBLE_OK.has(lower)) {
      out.push({ start: prev.end, end: w.end, message: `"${w.word}" twice in a row`, replacements: [''] })
      continue
    }
    if (prev && plain && /^an?$/i.test(prev.word)) {
      const v = vowelSound(w.word)
      const wantAn = v === true
      if (v !== null && (prev.word.toLowerCase() === 'an') !== wantAn) {
        const fix = wantAn ? (prev.word === 'A' ? 'An' : 'an') : (prev.word === 'An' ? 'A' : 'a')
        out.push({ start: prev.start, end: prev.end, message: `"${fix} ${w.word}", not "${prev.word} ${w.word}"`, replacements: [fix] })
      }
    }
    if (prev && plain && lower === 'of' && /^(could|would|should|must|might)$/i.test(prev.word)) {
      out.push({ start: w.start, end: w.end, message: `"${prev.word} have", not "${prev.word} of"`, replacements: ['have'] })
    }
    if (prev && plain && lower === 'then' && COMPARATIVE.has(prev.word.toLowerCase())) {
      out.push({ start: w.start, end: w.end, message: `"${prev.word} than" compares; "then" is about time`, replacements: ['than'] })
    }
    // a sentence that starts with a small letter: ". the" (not after "e.g.", "et al.", initials or a number)
    if (prev && /^\p{Ll}/u.test(w.word) && /^[.!?]['")\]]*[ \t]+$|^[.!?]['")\]]*[ \t]*\r?\n[ \t]*$/.test(gap) &&
        !ABBREV.has(prev.word.toLowerCase()) && !(gap[0] === '.' && text.slice(Math.max(0, prev.start - 2), prev.start).endsWith('.')) &&
        prev.word.length > 1 && !/^\d/.test(prev.word)) {
      out.push({ start: w.start, end: w.start + 1, message: 'A sentence starts with a capital letter', replacements: [cap(w.word).charAt(0)] })
    }
    // spacing around commas, semicolons and full stops between two words
    if (prev && /^[,;]\p{L}/u.test(gap + w.word.charAt(0)) && gap.length === 1 && prev.word.length > 1 && w.word.length > 1 && /\p{L}$/u.test(prev.word) && /^\p{L}/u.test(w.word)) {
      out.push({ start: prev.end, end: w.start, message: `A space after "${gap}"`, replacements: [`${gap} `] })
    }
    const before = gap.match(/^([ \t]+)([,;.:])(?=[ \t]|$)/)
    if (prev && before && !/^[ \t]+\.\.\./.test(gap)) {
      out.push({ start: prev.end, end: prev.end + before[0].length, message: `No space before "${before[2]}"`, replacements: [before[2]] })
    }
    const doubled = gap.match(/^([^,]*?)(,[ \t]*,)/)
    if (prev && doubled && !/\\/.test(doubled[1])) {
      const at = prev.end + doubled[1].length
      out.push({ start: at, end: at + doubled[2].length, message: 'Two commas', replacements: [','] })
    }
  }
  return out
}
