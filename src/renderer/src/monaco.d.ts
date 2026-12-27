// monaco-editor's deep imports (used in monaco-setup.ts) have no type mapping under this tsconfig
declare module 'monaco-editor/language/json/monaco.contribution'
declare module 'monaco-editor/editor/editor.worker?worker' { const W: { new (): Worker }; export default W }
declare module 'monaco-editor/language/json/json.worker?worker' { const W: { new (): Worker }; export default W }
