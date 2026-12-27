// The Monaco API under the one import name used everywhere (so the editor, the language support and the bundled
// workers all share a single instance). TypeScript finds its types through the "paths" entry in tsconfig.web.json.
export * from 'monaco-editor/editor/editor.api'
