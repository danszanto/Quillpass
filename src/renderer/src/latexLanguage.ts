import * as monaco from './monacoApi'

// LaTeX and BibTeX as languages of their own in the editor: syntax colouring, % comments, bracket pairing. (Completion
// and spell check attach to these language ids; see latexCompletion.ts and spellcheck.ts.)

export function registerLatexLanguages(): void {
  monaco.languages.register({ id: 'latex', extensions: ['.tex', '.sty', '.cls'] })
  monaco.languages.register({ id: 'bibtex', extensions: ['.bib'] })

  monaco.languages.setLanguageConfiguration('latex', {
    comments: { lineComment: '%' },
    brackets: [['{', '}'], ['[', ']'], ['(', ')']],
    autoClosingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' }],
    surroundingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' }, { open: '$', close: '$' }],
    wordPattern: /\\?[a-zA-Z@]+\*?|[^\s\\{}[\]()$%&#^_~]+/
  })
  monaco.languages.setMonarchTokensProvider('latex', {
    tokenizer: {
      root: [
        [/%.*$/, 'comment'],
        [/\\(?:begin|end)(?=\{)/, 'keyword.control'],
        [/\\[a-zA-Z@]+\*?/, 'keyword'],
        [/\\./, 'keyword'],
        [/\$\$/, { token: 'number', next: '@displaymath' }],
        [/\$/, { token: 'number', next: '@math' }],
        [/[{}]/, 'delimiter.curly'],
        [/[[\]]/, 'delimiter.square'],
        [/&|#/, 'operator']
      ],
      math: [
        [/\\[a-zA-Z@]+\*?|\\./, 'number.hex'],
        [/\$/, { token: 'number', next: '@pop' }],
        [/%.*$/, 'comment'],
        [/[^\\$%]+/, 'number']
      ],
      displaymath: [
        [/\\[a-zA-Z@]+\*?|\\./, 'number.hex'],
        [/\$\$/, { token: 'number', next: '@pop' }],
        [/%.*$/, 'comment'],
        [/[^\\$%]+/, 'number']
      ]
    }
  })

  monaco.languages.setLanguageConfiguration('bibtex', {
    comments: { lineComment: '%' },
    brackets: [['{', '}'], ['(', ')']],
    autoClosingPairs: [{ open: '{', close: '}' }, { open: '"', close: '"' }]
  })
  monaco.languages.setMonarchTokensProvider('bibtex', {
    tokenizer: {
      root: [
        [/%.*$/, 'comment'],
        [/@\w+/, 'keyword'],
        [/\b(?:author|title|year|journal|booktitle|publisher|volume|number|pages|doi|url|editor|address|month|note|school|series|edition|isbn|abstract|keywords)\b(?=\s*=)/i, 'type'],
        [/"[^"]*"/, 'string'],
        [/[{}]/, 'delimiter.curly'],
        [/\b\d+\b/, 'number']
      ]
    }
  })
}
