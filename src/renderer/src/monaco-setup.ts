// Monaco ships inside the app (no CDN), so the editor works offline. Only the core editor and the JSON language are
// bundled; LaTeX and BibTeX get their own language support (latexLanguage.ts).
import { loader } from '@monaco-editor/react'
import { registerLatexLanguages } from './latexLanguage'
import { registerLatexCompletion } from './latexCompletion'
import { registerSpellActions } from './spellActions'
import * as monaco from './monacoApi'
import './monaco-features'
import 'monaco-editor/language/json/monaco.contribution'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker?worker'

self.MonacoEnvironment = {
  getWorker: (_id: string, label: string) => (label === 'json' ? new JsonWorker() : new EditorWorker())
}
registerLatexLanguages()
registerLatexCompletion()
registerSpellActions()
loader.config({ monaco: monaco as never })
