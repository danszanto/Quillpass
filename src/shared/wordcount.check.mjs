// Run: node --no-warnings src/shared/wordcount.check.mjs
import assert from 'node:assert/strict'
import { paperWordCount, wordCount } from './wordcount.ts'

const R = String.raw
assert.equal(wordCount('Hello big world.'), 3)
assert.equal(wordCount('I am 3 years old, a fan of NASA.'), 9, 'one-letter words, numbers and acronyms count')
assert.equal(wordCount(R`Text \textbf{bold words} and $x^2 + y$ maths \cite{key} % a comment here`), 5, 'commands, maths, cite keys and comments do not')
assert.equal(wordCount(R`\documentclass{article}\usepackage{amsmath}\title{Ignored here}\begin{document}Only these three\end{document} not this`), 3, 'only the document body')
assert.equal(wordCount(R`\section{Intro} Some text.` + '\n\\begin{equation} a = b \\end{equation}\n\\begin{itemize}\\item One \\item Two\\end{itemize}'), 5)
assert.equal(wordCount(R`\begin{figure}\includegraphics{a.png}\caption{A nice plot}\label{fig:a}\end{figure}`), 3, 'captions count, file names and labels do not')

const files = { 'main.tex': R`\begin{document}One two \input{ch/a} three \include{ch/b}\end{document}`, 'ch/a.tex': 'alpha beta', 'ch/b.tex': R`gamma \input{main}` }
const read = async (p) => files[p] ?? null
assert.equal(await paperWordCount(read, 'main.tex'), 3 + 2 + 1, 'follows inputs; a cycle is cut; a missing file is zero')
console.log('wordcount.check: ok')
