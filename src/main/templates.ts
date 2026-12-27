// Starter files for new papers. These ship inside the app, so creating a paper from a template needs no network and
// no external repository. The two IEEE templates have IEEE's own example file as main.tex (see templates-ieee.generated.ts) plus a filled-in
// example.tex; the thesis is a filled-in example with chapters.

import { BARE_CONF, BARE_JRNL } from './templates-ieee.generated.ts'

export type TemplateFiles = Record<string, string>

// A few real references so the sample citations resolve.
const SAMPLE_BIB = String.raw`@article{shannon1948,
  author  = {Shannon, Claude E.},
  title   = {A Mathematical Theory of Communication},
  journal = {Bell System Technical Journal},
  volume  = {27},
  number  = {3},
  pages   = {379--423},
  year    = {1948}
}

@book{cover2006,
  author    = {Cover, Thomas M. and Thomas, Joy A.},
  title     = {Elements of Information Theory},
  edition   = {2nd},
  publisher = {Wiley-Interscience},
  address   = {Hoboken, NJ},
  year      = {2006}
}

@book{knuth1984,
  author    = {Knuth, Donald E.},
  title     = {The {\TeX}book},
  publisher = {Addison-Wesley},
  address   = {Reading, MA},
  year      = {1984}
}
`

// Blank: no citations, so the bibliography lines are commented out (an empty bibliography is a LaTeX error).
export const blankMainTex = (title: string): string =>
  String.raw`\documentclass{article}
\usepackage{natbib}

\title{${title}}
\author{}

\begin{document}
\maketitle

\section{Introduction}

% When you add entries to references.bib and \cite them, uncomment these two lines:
% \bibliographystyle{plain}
% \bibliography{references}
\end{document}
`

// IEEE's own example files, with the paper's title put in place of "Bare Demo of IEEEtran.cls…" (in \title and in the
// running header of the journal file). Everything else, including the explanatory comments, is IEEE's.
function withTitle(source: string, title: string, demo: string): string {
  return withSubfig(source
    .replace(/^\\title\{.*\}[ \t]*$/m, () => String.raw`\title{${title}}`)
    .replace(demo, () => title))
}

// IEEE's bare templates carry their recommended sub-figure package commented out; a Quillpass paper starts with it on
// (subfig with caption=false, so IEEEtran keeps its own captions), so New figure's \subfloat panels work from the start.
const SUBFIG_BLOCK_COMMENTED = String.raw`%\ifCLASSOPTIONcompsoc
%  \usepackage[caption=false,font=normalsize,labelfont=sf,textfont=sf]{subfig}
%\else
%  \usepackage[caption=false,font=footnotesize]{subfig}
%\fi`
const SUBFIG_BLOCK = String.raw`\ifCLASSOPTIONcompsoc
  \usepackage[caption=false,font=normalsize,labelfont=sf,textfont=sf]{subfig}
\else
  \usepackage[caption=false,font=footnotesize]{subfig}
\fi`
export const withSubfig = (source: string): string => source.replace(SUBFIG_BLOCK_COMMENTED, () => SUBFIG_BLOCK)
const SUBFIG_LINE = String.raw`\usepackage[caption=false,font=footnotesize]{subfig}`

// A filled-in example to sit beside IEEE's own file: sample text, a numbered equation, a table, a figure placeholder,
// cross-references and citations (resolved by references.bib). main.tex is IEEE's official skeleton; example.tex shows
// the same class with real content (Quillpass compiles main.tex, so to build the example, copy it over main.tex).
const EXAMPLE_BODY = String.raw`\section{Introduction}
This is an example paper. Replace the text in each section with your own; the structure, citations, equation,
table and figure below show how each is written. Foundational work on the topic includes the theory of
communication~\cite{shannon1948} and the standard textbook treatment~\cite{cover2006}.

Our main contributions are:
\begin{itemize}
  \item a short description of the first contribution;
  \item a short description of the second contribution;
  \item an evaluation showing the benefit (Section~\ref{sec:results}).
\end{itemize}

\section{Method}
\label{sec:method}
Describe the approach here. Equations are numbered and can be referred to by label, as in~\eqref{eq:entropy},
the entropy of a discrete random variable $X$:
\begin{equation}
  H(X) = -\sum_{x} p(x)\log_2 p(x).
  \label{eq:entropy}
\end{equation}

\section{Results}
\label{sec:results}
Table~\ref{tab:results} summarises the results and Fig.~\ref{fig:example} shows an example figure.

\begin{table}[t]
  \caption{Example results (replace with your own).}
  \label{tab:results}
  \centering
  \begin{tabular}{lcc}
    \hline
    Method & Accuracy (\%) & Time (s) \\
    \hline
    Baseline & 81.2 & 12.4 \\
    Proposed & 86.7 & 9.8 \\
    \hline
  \end{tabular}
\end{table}

\begin{figure}[t]
  \centering
  \fbox{\parbox{0.8\columnwidth}{\centering\vspace{1.2cm}Replace with
  \texttt{\textbackslash includegraphics\{your-figure\}}\vspace{1.2cm}}}
  \caption{Example figure placeholder.}
  \label{fig:example}
\end{figure}

\section{Conclusion}
Summarise what was done and what remains. Typesetting questions are answered in~\cite{knuth1984}.

\bibliographystyle{IEEEtran}
\bibliography{references}
`

const exampleConference = (title: string): string => String.raw`\documentclass[conference]{IEEEtran}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{cite}
${SUBFIG_LINE}

\begin{document}

\title{${title}}

\author{\IEEEauthorblockN{First Author}
\IEEEauthorblockA{Department of Electrical Engineering\\
Example University, City, Country\\
first.author@example.com}
\and
\IEEEauthorblockN{Second Author}
\IEEEauthorblockA{Department of Computer Science\\
Example Institute, City, Country\\
second.author@example.com}}

\maketitle

\begin{abstract}
This paper presents an example of a two-column IEEE conference paper. The abstract should state the problem,
the approach and the main result in a few sentences, without citations or abbreviations.
\end{abstract}

\begin{IEEEkeywords}
example, template, IEEE conference
\end{IEEEkeywords}

${EXAMPLE_BODY}
\end{document}
`

const exampleJournal = (title: string): string => String.raw`\documentclass[journal]{IEEEtran}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{cite}
${SUBFIG_LINE}

\begin{document}

\title{${title}}

\author{First Author,~\IEEEmembership{Member,~IEEE,}
        and~Second Author,~\IEEEmembership{Senior Member,~IEEE}% <-this % stops a space
\thanks{Manuscript received Month DD, YYYY; revised Month DD, YYYY.}
\thanks{The authors are with the Department of Electrical Engineering, Example University, City, Country
(e-mail: first.author@example.com).}}

\markboth{IEEE Transactions on Example Topics,~Vol.~XX, No.~X, Month~YYYY}%
{Author \MakeLowercase{\textit{et al.}}: Example Paper}

\maketitle

\begin{abstract}
This paper presents an example of an IEEE journal article. The abstract should state the problem, the approach
and the main result in a single paragraph of 150 to 250 words, without citations or abbreviations.
\end{abstract}

\begin{IEEEkeywords}
example, template, IEEE Transactions
\end{IEEEkeywords}

\IEEEpeerreviewmaketitle

${EXAMPLE_BODY}
\end{document}
`

// A one-column article with real content: front matter, sections, an equation, a booktabs table, a figure with
// sub-figures (subcaption, so New figure's panels work), cross-references and natbib citations.
const articleMainTex = (title: string): string => String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{subcaption}
\usepackage{booktabs}
\usepackage[numbers]{natbib}
\usepackage{hyperref}

\title{${title}}
\author{First Author\thanks{Example University, City, Country. \texttt{first.author@example.com}}
  \and Second Author\thanks{Example Institute, City, Country.}}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
This is an example article. The abstract states the problem, the approach and the main result in a few
sentences. Replace the text in each section with your own; the structure, citations, equation, table and
figure show how each is written.
\end{abstract}

\section{Introduction}
\label{sec:introduction}
Explain the problem and why it matters. Foundational work includes the theory of
communication~\citep{shannon1948} and the standard textbook treatment~\citep{cover2006}.

Our main contributions are:
\begin{itemize}
  \item a short description of the first contribution;
  \item a short description of the second contribution;
  \item an evaluation showing the benefit (Section~\ref{sec:results}).
\end{itemize}

\section{Method}
\label{sec:method}
Describe the approach here. Equations are numbered and can be referred to by label, as in~\eqref{eq:entropy},
the entropy of a discrete random variable $X$:
\begin{equation}
  H(X) = -\sum_{x} p(x)\log_2 p(x).
  \label{eq:entropy}
\end{equation}

\section{Results}
\label{sec:results}
Table~\ref{tab:results} summarises the results and Figure~\ref{fig:example} shows an example figure with two
panels, \subref{fig:example-a} and \subref{fig:example-b}.

\begin{table}[!tbp]
  \centering
  \caption{Example results (replace with your own).}
  \label{tab:results}
  \begin{tabular}{lcc}
    \toprule
    Method & Accuracy (\%) & Time (s) \\
    \midrule
    Baseline & 81.2 & 12.4 \\
    Proposed & 86.7 & 9.8 \\
    \bottomrule
  \end{tabular}
\end{table}

\begin{figure}[!tbp]
  \centering
  \begin{subfigure}[b]{0.48\linewidth}
    \centering
    \fbox{\parbox[c][0.5\linewidth][c]{0.9\linewidth}{\centering\small first panel}}
    \caption{}
    \label{fig:example-a}
  \end{subfigure}
  \hfill
  \begin{subfigure}[b]{0.48\linewidth}
    \centering
    \fbox{\parbox[c][0.5\linewidth][c]{0.9\linewidth}{\centering\small second panel}}
    \caption{}
    \label{fig:example-b}
  \end{subfigure}
  \caption{Example figure placeholder: replace each box with \texttt{\textbackslash includegraphics}.}
  \label{fig:example}
\end{figure}

\section{Conclusion}
\label{sec:conclusion}
Summarise what was done and what remains. Typesetting questions are answered in~\citet{knuth1984}.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`

// Every new paper starts with a notes file for paper-wide to-dos; the To-dos tab lists its unchecked items.
const NOTES_MD = `# Notes

Paper-wide notes and to-dos. Unchecked items show in the To-dos tab, together with the \`% TODO:\` comments in the .tex files.

## To do

- [ ] Write the introduction
- [ ] Add the results
`

export function templateFiles(key: string, title: string): TemplateFiles | null {
  const files = templateFilesOnly(key, title)
  return files && { ...files, 'notes.md': NOTES_MD }
}

function templateFilesOnly(key: string, title: string): TemplateFiles | null {
  switch (key) {
    case 'blank':
      return { 'main.tex': blankMainTex(title), 'references.bib': '' }
    case 'article':
      return { 'main.tex': articleMainTex(title), 'references.bib': SAMPLE_BIB }
    case 'ieee':
      return { 'main.tex': withTitle(BARE_CONF, title, 'Bare Demo of IEEEtran.cls for IEEE Conferences'), 'example.tex': exampleConference(title), 'references.bib': SAMPLE_BIB }
    case 'ieee-journal':
      return { 'main.tex': withTitle(BARE_JRNL, title, 'Bare Demo of IEEEtran.cls for IEEE Journals'), 'example.tex': exampleJournal(title), 'references.bib': SAMPLE_BIB }
    case 'thesis':
      return {
        'main.tex': String.raw`\documentclass[12pt,a4paper,openany]{report}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[margin=1.25in]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{booktabs}
\usepackage[numbers]{natbib}
\usepackage{hyperref}

\title{${title}}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
This is an example thesis. The abstract summarises the problem, the approach, the main results and their
significance in about one page. Edit \texttt{main.tex} for the front matter and the files in \texttt{chapters/}
for the chapters; each chapter is pulled in with \verb|\include|.
\end{abstract}

\chapter*{Acknowledgements}
Thank the people and organisations that supported this work.

\tableofcontents

\include{chapters/introduction}
\include{chapters/background}
\include{chapters/conclusion}

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
        'chapters/introduction.tex': String.raw`\chapter{Introduction}
\label{ch:introduction}

\section{Motivation}
Explain the problem and why it matters. Foundational work includes the theory of communication~\citep{shannon1948}.

\section{Contributions}
The main contributions of this thesis are:
\begin{itemize}
  \item the first contribution (Chapter~\ref{ch:background} gives the background it builds on);
  \item the second contribution;
  \item an evaluation of both.
\end{itemize}

\section{Outline}
Chapter~\ref{ch:background} reviews the background, and Chapter~\ref{ch:conclusion} concludes.
`,
        'chapters/background.tex': String.raw`\chapter{Background}
\label{ch:background}

\section{Preliminaries}
Introduce the notation and the standard results~\citep{cover2006}. Equations are numbered and can be referred to
by label, as in Equation~\eqref{eq:entropy}:
\begin{equation}
  H(X) = -\sum_{x} p(x)\log_2 p(x).
  \label{eq:entropy}
\end{equation}

\section{Related work}
Table~\ref{tab:related} compares some approaches (replace with your own).

\begin{table}[ht]
  \centering
  \caption{Example comparison of related approaches.}
  \label{tab:related}
  \begin{tabular}{lcc}
    \toprule
    Approach & Accuracy (\%) & Time (s) \\
    \midrule
    Baseline & 81.2 & 12.4 \\
    Proposed & 86.7 & 9.8 \\
    \bottomrule
  \end{tabular}
\end{table}

\begin{figure}[ht]
  \centering
  \fbox{\parbox{0.7\textwidth}{\centering\vspace{1.5cm}Replace with
  \texttt{\textbackslash includegraphics\{your-figure\}}\vspace{1.5cm}}}
  \caption{Example figure placeholder.}
  \label{fig:example}
\end{figure}
`,
        'chapters/conclusion.tex': String.raw`\chapter{Conclusion}
\label{ch:conclusion}

Summarise what was achieved and discuss future work. Typesetting questions are answered in~\citet{knuth1984}.
`,
        'references.bib': SAMPLE_BIB
      }
    default: return null
  }
}

// "https://github.com/owner/repo", "github.com/owner/repo.git" or "owner/repo" → { owner, repo }; null if it isn't one.
export function parseRepoUrl(input: string): { owner: string; repo: string } | null {
  const m = input.trim().replace(/\.git$/, '').replace(/\/+$/, '').match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/)
  return m ? { owner: m[1], repo: m[2] } : null
}
