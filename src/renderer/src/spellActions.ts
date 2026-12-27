import * as monaco from './monacoApi'
import { addPersonalWord, suggestionsFor } from './spellcheck'
import { grammarIssues } from '../../shared/grammar'

// The quick fixes on a misspelled word (lightbulb, or Ctrl+. with the cursor on the word): change it to a suggestion,
// or add it to your personal dictionary.

export const SPELL_SOURCE = 'spell'
export const GRAMMAR_SOURCE = 'grammar'
const ADD_COMMAND = 'gp.spell.addWord'

export function registerSpellActions(): void {
  monaco.editor.registerCommand(ADD_COMMAND, (_accessor, word: string) => { addPersonalWord(word) })

  monaco.languages.registerCodeActionProvider('latex', {
    async provideCodeActions(model, _range, context) {
      const actions: monaco.languages.CodeAction[] = []
      for (const marker of context.markers.filter((m) => m.source === SPELL_SOURCE)) {
        const range = { startLineNumber: marker.startLineNumber, startColumn: marker.startColumn, endLineNumber: marker.endLineNumber, endColumn: marker.endColumn }
        const word = model.getValueInRange(range)
        const suggestions = await suggestionsFor(word)
        suggestions.slice(0, 5).forEach((s, i) => actions.push({
          title: `Change to “${s}”`, kind: 'quickfix', diagnostics: [marker], isPreferred: i === 0,
          edit: { edits: [{ resource: model.uri, versionId: undefined, textEdit: { range, text: s } }] }
        }))
        actions.push({ title: `Add “${word}” to the dictionary`, kind: 'quickfix', diagnostics: [marker], command: { id: ADD_COMMAND, title: 'Add to dictionary', arguments: [word] } })
      }
      // grammar: the rule's own fix, found again by where the squiggle starts
      const grammar = context.markers.filter((m) => m.source === GRAMMAR_SOURCE)
      if (grammar.length) {
        const issues = grammarIssues(model.getValue())
        for (const marker of grammar) {
          const range = { startLineNumber: marker.startLineNumber, startColumn: marker.startColumn, endLineNumber: marker.endLineNumber, endColumn: marker.endColumn }
          const at = model.getOffsetAt({ lineNumber: range.startLineNumber, column: range.startColumn })
          const issue = issues.find((i) => i.start === at)
          issue?.replacements.forEach((r, i) => actions.push({
            title: r === '' ? `Remove “${model.getValueInRange(range).trim()}”` : `Change to “${r}”`, kind: 'quickfix', diagnostics: [marker], isPreferred: i === 0,
            edit: { edits: [{ resource: model.uri, versionId: undefined, textEdit: { range, text: r } }] }
          }))
        }
      }
      return { actions, dispose() { /* nothing to release */ } }
    }
  })
}
