// Run: node --no-warnings src/shared/spell.check.mjs
import assert from 'node:assert/strict'
import nspell from 'nspell'
import dictionary from 'dictionary-en'
import dictionaryGb from 'dictionary-en-gb'
import { PAPER_WORDS, spellWords } from './spell.ts'

const R = String.raw
const words = (t) => spellWords(t).map((w) => w.word)

// only prose is returned
assert.deepEqual(words('Hello wrold of tex.'), ['Hello', 'wrold', 'of', 'tex'])
assert.deepEqual(words(R`\section{Intoduction} \textbf{bold wrod} and \emph{emphasised}.`), ['Intoduction', 'bold', 'wrod', 'and', 'emphasised'])
// commands, comments, math, citation keys, labels, file and package names are never words
assert.deepEqual(words(R`\usepackage{amsmath} \cite{shannon1948} \label{sec:intro} \ref{fig:one} \includegraphics[width=3cm]{myfigure}`), [])
// a table's column spec, a minipage width and \multicolumn's span and spec are code; the cells' text is still checked
assert.deepEqual(words(R`\begin{tabular}{lcc} Wrod & \multicolumn{2}{lr}{Spannd} \\ \end{tabular}`), ['Wrod', 'Spannd'])
assert.deepEqual(words(R`\begin{tabular*}{\linewidth}[t]{@{}lrr@{}} a cel \end{tabular*} \begin{tabular}[b]{p{3cm}lcc} x \end{tabular}`), ['cel'])
assert.deepEqual(words(R`\begin{minipage}[t]{0.48\linewidth} Insde \end{minipage} \multirow{3}{*}{Rowz}`), ['Insde', 'Rowz'])
assert.deepEqual(words('% a commentt line\nreal text'), ['real', 'text'])
assert.deepEqual(words(R`The value $x_{max} = \alpha + betta$ is large, and \(zzzq\) too, and \[ yyyq \].`), ['The', 'value', 'is', 'large', 'and', 'and', 'too', 'and'].slice(0, 0).concat(['The', 'value', 'is', 'large', 'and', 'too', 'and']))
assert.deepEqual(words(R`\begin{equation} E = mcc \end{equation} after`), ['after'])
assert.deepEqual(words(R`\begin{itemize} \item first thng \end{itemize}`), ['first', 'thng'])
assert.deepEqual(words(R`\begin{verbatim} no_chekc here \end{verbatim} ok`), ['ok'])
// arguments: \href keeps its link text, drops the URL; \textcolor drops the colour name
assert.deepEqual(words(R`\href{https://exmple.org/a}{link txt} \textcolor{red}{red wrds}`), ['link', 'txt', 'red', 'wrds'])
// numbers, identifiers with underscores or digits, acronyms, single letters and URLs are not flagged
assert.deepEqual(words('3D x2 foo_bar NASA IEEE a I http://exmple.org/x also'), ['also'])
// apostrophes stay inside a word; positions are right
assert.deepEqual(words("don't and it’s"), ["don't", 'and', "it's"])
const t = 'one \\emph{twoo} three'
const w = spellWords(t).find((x) => x.word === 'twoo')
assert.equal(t.slice(w.start, w.end), 'twoo')
// accents: the halves of Schr{\"o}dinger are not flagged
assert.deepEqual(words(R`Schr{\"o}dinger and caf\'e ok`), ['and', 'ok'])
// escaped symbols
assert.deepEqual(words(R`100\% sure \& \$5 fine`), ['sure', 'fine'])

// something half-typed must not switch off checking for the rest of the file
assert.deepEqual(words(R`See \cite{sha` + '\n\n' + 'Next paragraph wrold'), ['See', 'Next', 'paragraph', 'wrold'])
assert.deepEqual(words(R`An unclosed $math and more` + '\n\n' + 'Then another wrold'), ['An', 'unclosed', 'Then', 'another', 'wrold'])
assert.deepEqual(words(R`\begin{equation} no end yet` + '\n\n' + 'Then wrold'), ['Then', 'wrold'])
assert.deepEqual(words(R`\ref{sec:re` + '\nsame line wrold'), ['same', 'line', 'wrold'])

// with a real dictionary
const us = nspell(dictionary)
const gb = nspell(dictionaryGb)
us.add(PAPER_WORDS.join(' ').split(' ')[0]); PAPER_WORDS.forEach((p) => us.add(p))
assert.equal(us.correct('hello'), true)
assert.equal(us.correct('wrold'), false)
assert.ok(us.suggest('wrold').includes('world'))
assert.equal(us.correct('color'), true)
assert.equal(gb.correct('colour'), true)
assert.equal(us.correct('colour'), false)
assert.equal(us.correct("don't"), true)
// a realistic paragraph raises only the real typos
const sample = R`\section{Introduction}
We study the entropy of discrete random variables~\cite{shannon1948}, following the textbook \emph{Elements of Information Theory}.
Let $H(X) = -\sum_x p(x)\log p(x)$ denote it; see Eq.~\eqref{eq:entropy} and Table~\ref{tab:results}.
Our methd is simple, and teh results are promising (see Fig.~\ref{fig:example}).`
const bad = spellWords(sample).filter((x) => !us.correct(x.word)).map((x) => x.word)
assert.deepEqual(bad, ['methd', 'teh'], 'only the real typos: ' + bad.join(', '))
console.log('spell.check: ok')
