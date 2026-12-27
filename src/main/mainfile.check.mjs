// Run: node --no-warnings src/main/mainfile.check.mjs
import assert from 'node:assert/strict'
import { isRootDocument } from './mainfile.ts'

const doc = String.raw`\documentclass{article}\begin{document}x\end{document}`
assert.equal(isRootDocument('example.tex', doc), true)
assert.equal(isRootDocument('chapters/intro.tex', doc), false, 'only files at the paper root')
assert.equal(isRootDocument('notes.txt', doc), false)
assert.equal(isRootDocument('intro.tex', String.raw`\chapter{Intro}`), false, 'a chapter has no \documentclass')
assert.equal(isRootDocument('old.tex', String.raw`% \documentclass{article}` + '\n' + String.raw`\section{x}`), false, 'a commented-out one does not count')
assert.equal(isRootDocument('x.tex', '  ' + doc), true)
assert.equal(isRootDocument('x.tex', '\r\n \t% ' + doc), false)
const t = Date.now(); isRootDocument('x.tex', '\n'.repeat(60_000)); assert.ok(Date.now() - t < 1000, 'blank lines are quick (security audit #62)')
console.log('mainfile.check: ok')
