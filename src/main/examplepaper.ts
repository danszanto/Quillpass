// Builds the example paper: a joke paper (an electric eel as a transmission line pulse generator, with real eel
// measurements and real citations) with a believable history (Daniel Szanto and Claude over three weeks: a rename, a
// branch and a merge, review comments with replies and a mention of the person opening it, two named versions, a
// status change) and a few unsaved edits on top, so that every feature has something to show.
// It is an ordinary git repo with ordinary files; nothing in it is special to the rest of the app.
import fs from 'fs'
import { deflateSync, crc32 } from 'zlib'
import { dirname, join } from 'path'
import git from 'isomorphic-git'
import { writeEvent } from './comments.ts'
import { stageAll } from './stage.ts'
import { EXAMPLE_PEOPLE } from '../shared/example.ts'
import { VERSION_PREFIX, cleanLabel, versionSlug } from '../shared/versions.ts'
import { STATUS_FILE } from '../shared/names.ts'
import { migrateNames } from './migrate.ts'
import type { CommentEvent } from '../shared/comments.ts'

const S = String.raw
const person = (login: string): { name: string; email: string } => {
  const p = EXAMPLE_PEOPLE.find((x) => x.login === login)
  if (!p) throw new Error('unknown person ' + login)
  return { name: p.name, email: `${p.login}@users.noreply.github.com` }
}

// ── the files ───────────────────────────────────────────────────────────────────────────────────

const MAIN = S`\documentclass[11pt]{article}
\usepackage[margin=2.5cm]{geometry}
\usepackage{amsmath}
\usepackage{graphicx}
\usepackage{booktabs}
\usepackage[numbers]{natbib}
\usepackage[colorlinks=true,allcolors=blue]{hyperref}

\title{The Transmission Line Eel: \textit{Electrophorus} as a Biological\\Transmission Line Pulse Generator\thanks{This is the example paper that comes with Quillpass. The eel measurements it cites are real and taken from the published literature; the proposal is not serious. No eels, semiconductor devices or co-authors were connected to one another in this work.}}
\author{Daniel Szanto \and Claude (Anthropic)}
\date{}

\begin{document}
\maketitle

\begin{abstract}
TBD
\end{abstract}

\input{intro}
\input{methods}

\bibliographystyle{plainnat}
\bibliography{refs}

\section*{AI disclaimer}
This paper is not intended to be taken seriously. It was generated with AI (Claude, by Anthropic) as a humorous example for Quillpass. The eel measurements it cites come from the published literature, but the proposal, the framing and the conclusions are a joke. Using AI to generate serious papers, unironically, is strongly looked down upon, and we do not endorse it.
\end{document}
`

const INTRO1 = S`\section{Introduction}
Transmission line pulse (TLP) testing measures how integrated circuits survive electrostatic discharge.
We ask whether an electric eel could do the job.
`

const INTRO2 = S`\section{Introduction}
\label{sec:intro}
Every integrated circuit must survive the static charge carried by the people, tools and machines that handle it. Its pins are therefore guarded by ESD protection devices: diodes, grounded-gate transistors and silicon-controlled rectifiers that turn on during a discharge and carry amperes of current for a few hundred nanoseconds without melting~\citep{amerasekera2002esd}. Designing these devices requires their current--voltage behaviour at exactly those currents and timescales, which an ordinary curve tracer cannot reach.

Transmission line pulse (TLP) testing, introduced by \citet{maloney1985tlp}, solves this by charging a length of coaxial cable to a high voltage and discharging it into the device under test (DUT). The cable delivers a rectangular pulse whose width is set by its length, typically 100\,ns, with a rise time of a fraction of a nanosecond to 10\,ns. Stepping the charging voltage pulse by pulse, and measuring the DUT's leakage current after each one, traces out its high-current I--V curve up to the point of failure~\citep{stm551,iec62615}. The 100\,ns pulse was chosen because its energy is comparable to that of the human body model (HBM), the standard test that models a charged person touching a pin~\citep{js001}.

Long before any of this, the electric eel had solved a closely related problem. \textit{Electrophorus} generates its discharges in three paired electric organs that fill most of its body: the main organ and Hunter's organ produce the high-voltage discharges used for hunting and defence, and Sachs' organ produces weak pulses for electrolocation~\citep{bennett1970organs}. Each organ is a stack of flattened cells, the electrocytes, each of which contributes on the order of 0.15\,V when it fires; several thousand of them in series add up to hundreds of volts~\citep{bennett1970organs}. \textit{E.~electricus} produces discharges of up to about 600\,V and, into a short circuit, currents approaching 1\,A~\citep{brown1950eel}, and the recently described \textit{E.~voltai} has been measured at 860\,V, the highest voltage recorded for any animal~\citep{desantana2019voltai}.

The eel has a long association with electrical measurement. Alexander von Humboldt~\citep{humboldt1807aale} described eels leaping from the water to shock horses, an account confirmed two centuries later~\citep{catania2016leaping}, and \citet{faraday1839gymnotus} drew sparks from a captive eel to show that its electricity was the same as that of a battery.

Here we ask whether the eel could be used, as it is, as a TLP generator. Our contributions are:
\begin{itemize}
  \item a Th\'evenin model of the eel as a pulse source, built from published measurements of living animals;
  \item a point-by-point comparison of that source with the requirements of the TLP standard; and
  \item an estimate of what a single eel pulse does to a typical ESD protection device.
\end{itemize}
`

const METHODS1 = S`\section{Methods}
We model the eel as a voltage source with an internal resistance.
`

const METHODS3 = S`\section{Methods}
\label{sec:methods}
\paragraph{The eel as a source.}
We model each eel as an ideal voltage source, its electromotive force $\varepsilon$, in series with an internal resistance $r$, the summed resistance of its electrocytes. We take both from the measurements of \citet{catania2017potential,catania2017power}, who lifted eels clear of the water in a non-conductive net, contacted them at head and tail with conductive gloves, and switched a ladder of resistors across them during their high-voltage discharges. Voltage was recorded with a $\times 10$ probe and current with a Hall-effect sensor, both sampled at 100\,kHz, and $\varepsilon$ and $r$ were read from the intercept and slope of a straight line fitted to voltage against current. Water conductivity was 100\,$\mu$S/cm. For \textit{E.~voltai} only the open-circuit voltage is known~\citep{desantana2019voltai}; for it we assume the internal resistance of the largest eel measured by Catania, and we mark every figure that depends on this assumption.

From $\varepsilon$ and $r$, the eel's short-circuit current is $I_\mathrm{sc} = \varepsilon / r$, and the current it drives into a DUT that clamps at a holding voltage $V_\mathrm{h}$ is
\begin{equation}
  I = \frac{\varepsilon - V_\mathrm{h}}{r}.
  \label{eq:loadline}
\end{equation}
A TLP generator charged to $V_0$ is described by the same equation with $\varepsilon = V_0$ and $r = Z_0 = 50\,\Omega$, the impedance of its cable.

\paragraph{Comparison with the standard.}
We compare the eel with the TLP parameters of ANSI/ESD STM5.5.1~\citep{stm551} and IEC~62615~\citep{iec62615}: pulse width, rise time, source impedance, amplitude range and control, polarity, and the measurement of leakage between pulses. Pulse widths, rates and shapes of the eel's discharge are taken from the high-speed recordings of \citet{catania2014strike,catania2017power,catania2019behavior} and \citet{bauer1979eod}.

\paragraph{Effect on a protection device.}
TLP results are conventionally related to HBM robustness by multiplying the failure current $I_\mathrm{t2}$ by the 1.5\,k$\Omega$ resistance of the HBM network~\citep{amerasekera2002esd}. To carry a 100\,ns failure level over to the millisecond eel pulse, we use the Wunsch--Bell relation, in which the power $P_\mathrm{f}$ that destroys a junction falls as the inverse square root of the pulse duration $t$~\citep{wunsch1968failure}:
\begin{equation}
  P_\mathrm{f}(t) = P_\mathrm{f}(t_0)\,\sqrt{t_0 / t}.
  \label{eq:wunschbell}
\end{equation}
As a reference DUT we take a generic clamp with a holding voltage of 5\,V and a 100\,ns failure current of 2\,A, a typical value for an on-chip protection device.
`

const RESULTS_STUB = S`\section{Results}
To be written.
`
const DISCUSSION_STUB = S`\section{Discussion}
To be written.
`

const RESULTS5 = S`\section{Results}
\label{sec:results}
\paragraph{Source parameters.}
Table~\ref{tab:eels} lists the eels whose electromotive force and internal resistance have been measured. The electromotive force rises with body length, from about 180\,V at 40\,cm to 380\,V at 113\,cm, and the internal resistance falls, so that the short-circuit current rises from 0.21\,A to 0.85\,A. By the 1.5\,k$\Omega$ rule, the largest measured eel is equivalent to an HBM tester set to about 1.3\,kV, a modest level that most commercial parts are qualified to withstand. Its open-circuit voltage, however, is more than enough: a TLP generator needs to be charged to only about 100\,V to drive 2\,A into a 50\,$\Omega$ line.

\begin{table}[h]
  \centering
  \caption{Eels as pulse sources: electromotive force $\varepsilon$ and internal resistance $r$ as measured by \citet{catania2017potential,catania2017power}, with the short-circuit current $I_\mathrm{sc}=\varepsilon/r$ and the HBM voltage of equal peak current, $1.5\,\mathrm{k}\Omega \times I_\mathrm{sc}$. The internal resistance of eel B was not reported. $^\ast$Open-circuit voltage from \citet{desantana2019voltai}; internal resistance assumed equal to eel D's.}
  \label{tab:eels}
  \begin{tabular}{llrrrr}
    \toprule
    Eel & Length & $\varepsilon$ (V) & $r$ ($\Omega$) & $I_\mathrm{sc}$ (A) & HBM equivalent (kV) \\
    \midrule
    A & 40\,cm & 179 & 707 & 0.25 & 0.38 \\
    Juvenile~\citep{catania2017power} & 40\,cm & 198 & 960 & 0.21 & 0.31 \\
    B & 66\,cm & 301 & -- & -- & -- \\
    C & 103\,cm & 316 & 438 & 0.72 & 1.08 \\
    D & 113\,cm & 382 & 450 & 0.85 & 1.27 \\
    \textit{E.~voltai}$^\ast$ & -- & 860 & 450$^\ast$ & 1.9$^\ast$ & 2.9$^\ast$ \\
    \bottomrule
  \end{tabular}
\end{table}

Figure~\ref{fig:loadlines} shows the corresponding load lines (Equation~\ref{eq:loadline}) next to that of a TLP generator charged to 500\,V. The eel lines are an order of magnitude shallower, because the eel's internal resistance is ten to twenty times the 50\,$\Omega$ of a TLP cable. It lies, conveniently, between that and the 1.5\,k$\Omega$ of the HBM network. Since the voltage across a protection device that has turned on is only a few volts, all of these sources act on it essentially as current sources, and the I--V curve of the device itself would fit in the bottom one per cent of the figure.

\begin{figure}[h]
  \centering
  \includegraphics[width=0.75\linewidth]{figures/loadlines.png}
  \caption{Load lines of eels and of a TLP generator: current from 0 to 2\,A across, voltage from 0 to 900\,V up, with grid lines every 0.5\,A and 200\,V. Orange: the juvenile eel (40\,cm); red: eel D (113\,cm); dark red, dashed: \textit{E.~voltai} with an assumed internal resistance; blue: a TLP generator charged to 500\,V, whose line continues to 10\,A. Each eel line runs from its open-circuit voltage to its short-circuit current.}
  \label{fig:loadlines}
\end{figure}

\paragraph{Pulse shape and timing.}
Table~\ref{tab:compare} compares the eel with the standard. Each high-voltage discharge is a single, head-positive, monophasic pulse lasting about 1--2\,ms~\citep{catania2017potential,catania2019behavior}, some $10^4$ times longer than the standard 100\,ns pulse. Since a TLP sets its pulse width $t_\mathrm{p}$ with its cable length $L$ through $t_\mathrm{p} = 2L/v$, with $v \approx 2 \times 10^8$\,m/s in a solid-dielectric coaxial cable, a 1--2\,m eel replaces between 100 and 200\,km of cable. No rise time has been published for the eel's discharge; the published traces, sampled at 100\,kHz, show a rounded pulse whose rise is a sizeable fraction of its width, which puts it in the range of $10^{-4}$\,s, about five orders of magnitude slower than a TLP edge.

The eel does not fire single pulses on demand. It emits high-voltage discharges in volleys at up to about 500\,Hz~\citep{catania2019behavior}, typically opening with a doublet whose two pulses are about 2\,ms apart~\citep{bauer1979eod}, and a defensive leap delivered 20 pulses at 175\,Hz in one recorded trial~\citep{catania2017power}. A TLP measures the DUT's leakage after every pulse; at these rates there is no time to do so.

\begin{table}[h]
  \centering
  \caption{The eel against the TLP standard.}
  \label{tab:compare}
  \begin{tabular}{lll}
    \toprule
    Parameter & TLP~\citep{stm551,iec62615} & Eel \\
    \midrule
    Pulse width & 100\,ns & 1--2\,ms \\
    Rise time & 0.2--10\,ns & $\sim 10^{-4}$\,s (est.) \\
    Source impedance & 50\,$\Omega$ & 440--960\,$\Omega$ \\
    Maximum open-circuit voltage & set by supply & 180--860\,V \\
    Pulse rate & single, on command & volleys of up to 500\,Hz \\
    Amplitude control & programmed steps & leap height \\
    Polarity & selectable & head positive; turn the eel round \\
    Leakage check between pulses & yes & no \\
    Power supply & mains & fish \\
    \bottomrule
  \end{tabular}
\end{table}

\paragraph{Amplitude sweep.}
The one TLP function the eel provides unprompted is the amplitude sweep. When an eel leaps against a target, the resistance of the return path from its head to the water rises with height, and the share of its electromotive force that appears across the target rises with it: the voltage measured on a plate grew steadily as the eels climbed, reaching 100 to 265\,V depending on the animal~\citep{catania2017potential}, and the current through a human forearm rose over the course of each leap to a peak of about 43\,mA~\citep{catania2017power}. A leap is thus a stepped stress ramp of about 20 increments, delivered in roughly a tenth of a second.
`

const EFFECT8 = S`

\paragraph{Effect on a protection device.}
A pulse from eel D drives $(382 - 5)/450 = 0.84$\,A into our reference clamp (Equation~\ref{eq:loadline}) and deposits 4.2\,W in it for 1--2\,ms, or 4--8\,mJ. Equation~\ref{eq:wunschbell} lowers the clamp's 10\,W failure power to 0.07--0.1\,W for a 1--2\,ms pulse, a failure current of 14--20\,mA. Even if the Wunsch--Bell regime ends as early as 10\,$\mu$s and the failure power stays constant beyond it, the failure current is only 0.2\,A. Every eel in Table~\ref{tab:eels} whose internal resistance is known delivers at least that, and the 43\,mA that reached the experimenter's hand through a forearm~\citep{catania2017power} still exceeds the lower estimate two-fold.`

const ABSTRACT = S`Transmission line pulse (TLP) testing characterises the electrostatic discharge (ESD) robustness of integrated circuits with rectangular, 100\,ns current pulses from a charged 50\,$\Omega$ cable. The electric eel (\textit{Electrophorus}) produces trains of monophasic pulses of up to 860\,V from a stack of several thousand electrocytes, and has been delivering them to unwilling loads for considerably longer than the semiconductor industry has existed. Using published measurements of the electromotive force and internal resistance of living eels, we model the eel as a Th\'evenin pulse source and compare it with the requirements of ANSI/ESD STM5.5.1. The eel meets the voltage specification comfortably, offers a short-circuit current of up to about 0.85\,A (1.9\,A if the strongest species behaves like its relatives), sweeps its own amplitude by leaping and needs no high-voltage power supply. It fails every other requirement: its source impedance is ten to twenty times too high, its rise time about five orders of magnitude too slow, and its pulse $10^4$ times too long, so that a 1\,m eel stands in for some 200\,km of coaxial cable. By the Wunsch--Bell relation, a single eel pulse deposits enough energy to destroy a typical on-chip ESD clamp even after passing through a human forearm. We conclude that the eel is not a TLP generator but an excellent, self-feeding electrical overstress (EOS) tester, and recommend it for that purpose only to laboratories with very long gloves.`

const DISCUSSION7 = S`\section{Discussion}
\label{sec:discussion}
On voltage, the eel is over-qualified: even a juvenile exceeds what a TLP generator needs to reach the failure current of most protection devices, and it carries its own supply. On everything that makes a TLP measurement a measurement, it fails. Its pulses are too long to resemble an ESD event, too slow to show how a device turns on, too frequent to measure leakage between, and too energetic for the device to survive. These are not independent faults. The eel's discharge evolved to make the muscles of prey and predators contract involuntarily~\citep{catania2014strike} and to cause pain~\citep{catania2017power}, and both of those depend on delivering charge for milliseconds at hundreds of hertz, exactly as a TASER does~\citep{catania2014strike}.

The comparison that fits is therefore not with ESD but with electrical overstress (EOS), the slower, longer, higher-energy events (a supply transient, a hot-plugged cable) that protection devices are not designed to absorb. Judged as an EOS tester, the eel sets its own amplitude, sweeps it by leaping, feeds itself and needs no calibration beyond a resistor ladder and a pair of conductive gloves. We note that Faraday used much the same arrangement~\citep{faraday1839gymnotus}.

Our analysis has three limitations. First, it rests on five eels from two studies, all measured in water of 100\,$\mu$S/cm; the internal resistance of \textit{E.~voltai}, the only animal that would substantially extend the range, is assumed. Second, the eel's rise time is an estimate from published traces rather than a measurement, and a bandwidth-limited measurement of it would be welcome. Third, the Wunsch--Bell relation is an approximation for millisecond pulses, although our conclusion holds over the full range we considered.

Practical adoption will also need a fixture that holds the DUT, the probe and the eel in a known geometry, a way to make the eel fire one pulse rather than twenty, and a long-term care plan for the instrument. We leave these to future work.
`

const BIB1 = S`@inproceedings{maloney1985tlp,
  author    = {Maloney, T. J. and Khurana, N.},
  title     = {Transmission line pulsing techniques for circuit modeling of {ESD} phenomena},
  booktitle = {Proceedings of the 7th EOS/ESD Symposium},
  pages     = {49--54},
  year      = {1985}
}

@techreport{stm551,
  author      = {{ESD Association}},
  title       = {{ANSI/ESD STM5.5.1-2016}: Electrostatic Discharge Sensitivity Testing -- Transmission Line Pulse ({TLP}) -- Component Level},
  institution = {ESD Association},
  address     = {Rome, NY},
  year        = {2016}
}

@techreport{iec62615,
  author      = {{International Electrotechnical Commission}},
  title       = {{IEC 62615:2010}: Electrostatic discharge sensitivity testing -- Transmission line pulse ({TLP}) -- Component level},
  institution = {IEC},
  address     = {Geneva},
  year        = {2010}
}

@techreport{js001,
  author      = {{ESD Association and JEDEC}},
  title       = {{ANSI/ESDA/JEDEC JS-001-2017}: Electrostatic Discharge Sensitivity Testing -- Human Body Model ({HBM}) -- Component Level},
  institution = {ESD Association and JEDEC Solid State Technology Association},
  year        = {2017}
}

@book{amerasekera2002esd,
  author    = {Amerasekera, A. and Duvvury, C.},
  title     = {{ESD} in Silicon Integrated Circuits},
  edition   = {2nd},
  publisher = {Wiley},
  address   = {Chichester},
  year      = {2002}
}

@article{wunsch1968failure,
  author  = {Wunsch, D. C. and Bell, R. R.},
  title   = {Determination of threshold failure levels of semiconductor diodes and transistors due to pulse voltages},
  journal = {IEEE Transactions on Nuclear Science},
  volume  = {15},
  number  = {6},
  pages   = {244--259},
  year    = {1968},
  doi     = {10.1109/TNS.1968.4325054}
}

@article{bennett1970organs,
  author  = {Bennett, M. V. L.},
  title   = {Comparative physiology: electric organs},
  journal = {Annual Review of Physiology},
  volume  = {32},
  pages   = {471--528},
  year    = {1970},
  doi     = {10.1146/annurev.ph.32.030170.002351}
}

@article{brown1950eel,
  author  = {Brown, M. V.},
  title   = {The electric discharge of the electric eel},
  journal = {Electrical Engineering},
  volume  = {69},
  pages   = {145--147},
  year    = {1950},
  doi     = {10.1109/EE.1950.6434151}
}

@article{desantana2019voltai,
  author  = {de Santana, C. D. and Crampton, W. G. R. and Dillman, C. B. and Frederico, R. G. and Sabaj, M. H. and Covain, R. and Ready, J. and Zuanon, J. and de Oliveira, R. R. and Mendes-J{\'u}nior, R. N. and others},
  title   = {Unexpected species diversity in electric eels with a description of the strongest living bioelectricity generator},
  journal = {Nature Communications},
  volume  = {10},
  pages   = {4000},
  year    = {2019},
  doi     = {10.1038/s41467-019-11690-z}
}

@article{humboldt1807aale,
  author  = {von Humboldt, A.},
  title   = {Jagd und {K}ampf der electrischen {A}ale mit {P}ferden},
  journal = {Annalen der Physik},
  volume  = {25},
  pages   = {34--43},
  year    = {1807}
}

@article{faraday1839gymnotus,
  author  = {Faraday, M.},
  title   = {Experimental researches in electricity. {F}ifteenth series. {N}otice of the character and direction of the electric force of the {G}ymnotus},
  journal = {Philosophical Transactions of the Royal Society of London},
  volume  = {129},
  pages   = {1--12},
  year    = {1839}
}

@article{bauer1979eod,
  author  = {Bauer, R.},
  title   = {Electric organ discharge ({EOD}) and prey capture behaviour in the electric eel, \textit{Electrophorus electricus}},
  journal = {Behavioral Ecology and Sociobiology},
  volume  = {4},
  pages   = {311--319},
  year    = {1979},
  doi     = {10.1007/BF00303239}
}

@article{catania2014strike,
  author  = {Catania, K.},
  title   = {The shocking predatory strike of the electric eel},
  journal = {Science},
  volume  = {346},
  pages   = {1231--1234},
  year    = {2014},
  doi     = {10.1126/science.1260807}
}

@article{catania2016leaping,
  author  = {Catania, K. C.},
  title   = {Leaping eels electrify threats, supporting {H}umboldt's account of a battle with horses},
  journal = {Proceedings of the National Academy of Sciences},
  volume  = {113},
  pages   = {6979--6984},
  year    = {2016},
  doi     = {10.1073/pnas.1604009113}
}

@article{catania2017potential,
  author  = {Catania, K. C.},
  title   = {Electrical potential of leaping eels},
  journal = {Brain, Behavior and Evolution},
  volume  = {89},
  number  = {4},
  pages   = {262--273},
  year    = {2017},
  doi     = {10.1159/000475743}
}

@article{catania2017power,
  author  = {Catania, K. C.},
  title   = {Power transfer to a human during an electric eel's shocking leap},
  journal = {Current Biology},
  volume  = {27},
  pages   = {2887--2891},
  year    = {2017},
  doi     = {10.1016/j.cub.2017.08.034}
}

@article{catania2019behavior,
  author  = {Catania, K. C.},
  title   = {The astonishing behavior of electric eels},
  journal = {Frontiers in Integrative Neuroscience},
  volume  = {13},
  pages   = {23},
  year    = {2019},
  doi     = {10.3389/fnint.2019.00023}
}
`
const BIB2 = S`
@article{xu2008artificial,
  author  = {Xu, J. and LaVan, D. A.},
  title   = {Designing artificial cells to harness the biological ion gradient},
  journal = {Nature Nanotechnology},
  volume  = {3},
  pages   = {666--670},
  year    = {2008},
  doi     = {10.1038/nnano.2008.274}
}

@article{schroeder2017hydrogel,
  author  = {Schroeder, T. B. H. and Guha, A. and Lamoureux, A. and VanRenterghem, G. and Sept, D. and Shtein, M. and Yang, J. and Mayer, M.},
  title   = {An electric-eel-inspired soft power source from stacked hydrogels},
  journal = {Nature},
  volume  = {552},
  pages   = {214--218},
  year    = {2017},
  doi     = {10.1038/nature24670}
}
`

// The load-line figure as a PNG, so the paper has a real figure without shipping a binary file in the source.
// The plot area runs from 0 to 2 A across and 0 to 900 V up; the caption in RESULTS5 says what each colour is.
export function figurePng(): Buffer {
  const w = 480, h = 280, left = 50, right = 460, bottom = 238, top = 20
  const px = Buffer.alloc(w * h * 3, 255)
  const rect = (x0: number, y0: number, x1: number, y1: number, rgb: number[]): void => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 3; px[i] = rgb[0]; px[i + 1] = rgb[1]; px[i + 2] = rgb[2] }
  }
  const X = (amps: number): number => Math.round(left + (amps / 2) * (right - left))
  const Y = (volts: number): number => Math.round(bottom - (volts / 900) * (bottom - top))
  for (let a = 0.5; a <= 2; a += 0.5) rect(X(a), top, X(a) + 1, bottom, [225, 225, 225])
  for (let v = 200; v <= 800; v += 200) rect(left, Y(v), right, Y(v) + 1, [225, 225, 225])
  rect(left - 2, top, left, bottom + 2, [60, 60, 60])        // y axis
  rect(left - 2, bottom, right, bottom + 2, [60, 60, 60])    // x axis
  // V = emf - r * I, from the open-circuit voltage down to the short-circuit current (or the edge of the plot)
  const line = (emf: number, r: number, rgb: number[], dashed = false): void => {
    for (let x = left; x < right; x++) {
      const v = emf - r * (((x - left) / (right - left)) * 2)
      if (v < 0) break
      if (dashed && Math.floor((x - left) / 8) % 2) continue
      const y = Y(v); rect(x - 1, y - 1, x + 2, y + 2, rgb)
    }
  }
  line(500, 50, [40, 90, 200])                 // TLP charged to 500 V
  line(860, 450, [130, 20, 20], true)          // E. voltai, assumed r
  line(382, 450, [210, 40, 40])                // eel D
  line(198, 960, [230, 140, 30])               // the juvenile
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; px.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3) }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2 // 8-bit RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

// ── the history ─────────────────────────────────────────────────────────────────────────────────

type Edit =
  | { write: string; text: string | Buffer }
  | { replace: string; from: string; to: string }
  | { move: string; to: string }

// A comment's anchor names its file and quote; the line is found from the quote when the comment is written.
interface Spec { id: string; thread: string; kind: CommentEvent['kind']; by: string; mins: number; body?: string; target?: string; anchor?: { file: string; quote: string } }

interface Step {
  by: string                 // a person's login
  daysAgo: number
  hour: number               // hour of that day
  message: string
  edits?: Edit[]
  events?: Spec[]            // review comments made in this commit; `mins` is minutes after the commit
  status?: string            // writes the status file (the shared workflow status)
  side?: true                // commit on the branch "discussion" instead of main
  merge?: true               // merge that branch into main (re-applies its edits)
  tag?: string               // name this commit as a version
}

const NOTES1 = `# Notes

Paper-wide notes and to-dos. Unchecked items show in the To-dos tab, together with the \`% TODO:\` comments in the .tex files.

## To do

- [ ] Write the abstract
- [ ] Answer the review comments
- [ ] Ask the aquarium whether we may repeat the measurement
- [ ] Check the workshop's page limit
`

export const PAPER_FILES = ['main.tex', 'refs.bib', 'notes.md', 'sections/introduction.tex', 'sections/methods.tex', 'sections/results.tex', 'sections/discussion.tex', 'figures/loadlines.png']

function steps(me: string): Step[] {
  const mention = `@${me} could you check these resistor values against Catania's Figure 1?`
  return [
    { by: 'danszanto', daysAgo: 21, hour: 10, message: 'Start the paper', edits: [
      { write: 'main.tex', text: MAIN }, { write: 'intro.tex', text: INTRO1 }, { write: 'methods.tex', text: METHODS1 }, { write: 'refs.bib', text: BIB1 },
      { write: 'notes.md', text: NOTES1 }] },
    { by: 'claude[bot]', daysAgo: 20, hour: 15, message: 'Write the introduction', edits: [{ write: 'intro.tex', text: INTRO2 }] },
    { by: 'claude[bot]', daysAgo: 18, hour: 9, message: 'Describe the eel model and the comparison', edits: [{ write: 'methods.tex', text: METHODS3 }] },
    { by: 'danszanto', daysAgo: 17, hour: 11, message: 'Move the sections into a folder', edits: [
      { move: 'intro.tex', to: 'sections/introduction.tex' }, { move: 'methods.tex', to: 'sections/methods.tex' },
      { write: 'sections/results.tex', text: RESULTS_STUB }, { write: 'sections/discussion.tex', text: DISCUSSION_STUB },
      { replace: 'main.tex', from: S`\input{intro}
\input{methods}`, to: S`\input{sections/introduction}
\input{sections/methods}
\input{sections/results}
\input{sections/discussion}` }] },
    { by: 'claude[bot]', daysAgo: 15, hour: 16, message: 'Results: the eel table, the comparison and a figure', tag: 'First draft', edits: [
      { write: 'sections/results.tex', text: RESULTS5 }, { write: 'figures/loadlines.png', text: figurePng() }] },
    { by: 'claude[bot]', daysAgo: 12, hour: 14, message: 'Write the abstract', edits: [{ replace: 'main.tex', from: 'TBD', to: ABSTRACT }] },
    { by: 'claude[bot]', daysAgo: 10, hour: 9, message: 'Draft the discussion', side: true, edits: [{ write: 'sections/discussion.tex', text: DISCUSSION7 }] },
    { by: 'claude[bot]', daysAgo: 10, hour: 17, message: 'Work out what one pulse does to a clamp', edits: [
      { replace: 'sections/results.tex', from: 'delivered in roughly a tenth of a second.', to: 'delivered in roughly a tenth of a second.' + EFFECT8 }] },
    { by: 'danszanto', daysAgo: 9, hour: 10, message: "Merge branch 'discussion'", merge: true },
    { by: 'danszanto', daysAgo: 7, hour: 13, message: 'Review pass: a few questions in the margin', edits: [
      { replace: 'sections/methods.tex', from: S`Water conductivity was 100\,$\mu$S/cm.`, to: S`Water conductivity was 100\,$\mu$S/cm at 25\,$^\circ$C.` }],
      events: [
        { id: 'ex-t1', thread: 'ex-t1', kind: 'comment', by: 'danszanto', mins: 20, body: 'Which resistor values? Someone repeating this will want them.', anchor: { file: 'sections/methods.tex', quote: 'a ladder of resistors' } },
        { id: 'ex-t2', thread: 'ex-t2', kind: 'comment', by: 'danszanto', mins: 24, body: 'How does this compare with a normal TLP pulse?', anchor: { file: 'sections/results.tex', quote: S`or 4--8\,mJ` } },
        { id: 'ex-t2e', thread: 'ex-t2', kind: 'edit', by: 'danszanto', mins: 26, body: 'Please give the energy of a 100 ns TLP pulse next to this, for scale.' },
        { id: 'ex-t3', thread: 'ex-t3', kind: 'comment', by: 'danszanto', mins: 31, body: 'Can we give an actual number of electrocytes?', anchor: { file: 'sections/introduction.tex', quote: 'several thousand of them' } }] },
    { by: 'claude[bot]', daysAgo: 5, hour: 11, message: 'Answer the review comments', edits: [
      { replace: 'sections/methods.tex', from: 'a ladder of resistors across', to: S`a ladder of resistors (open circuit, then about 1600, 800, 400, 200 and 0\,$\Omega$, 200\,ms each) across` }],
      events: [
        { id: 'ex-t1r', thread: 'ex-t1', kind: 'reply', by: 'claude[bot]', mins: 15, body: "Added the values from Catania's methods." },
        { id: 'ex-t1x', thread: 'ex-t1', kind: 'resolve', by: 'claude[bot]', mins: 16 },
        { id: 'ex-t3r', thread: 'ex-t3', kind: 'reply', by: 'claude[bot]', mins: 22, body: 'The published counts disagree too much to pick one. I will say so in the next pass.' }] },
    { by: 'claude[bot]', daysAgo: 4, hour: 15, message: 'Cite the eel-inspired power sources and give the TLP energy', edits: [
      { write: 'refs.bib', text: BIB1 + BIB2 },
      { replace: 'sections/introduction.tex', from: 'the same as that of a battery.', to: S`the same as that of a battery. More recently, the electric organ has inspired artificial electrocytes~\citep{xu2008artificial} and a soft power source of stacked hydrogels that reaches 110\,V~\citep{schroeder2017hydrogel}.` },
      { replace: 'sections/results.tex', from: S`or 4--8\,mJ. `, to: S`or 4--8\,mJ. A 100\,ns TLP pulse at the clamp's 2\,A failure current deposits 10\,W for 100\,ns, or 1\,$\mu$J, several thousand times less. ` }],
      events: [{ id: 'ex-t2r', thread: 'ex-t2', kind: 'reply', by: 'claude[bot]', mins: 12, body: 'Added it to the results: about 1 µJ, several thousand times less.' }] },
    { by: 'danszanto', daysAgo: 3, hour: 9, message: 'Final read-through before submitting', tag: 'Submitted to the workshop', edits: [
      { replace: 'sections/introduction.tex', from: 'cannot reach.', to: 'cannot reach without destroying the device by heating it.' },
      { replace: 'notes.md', from: '- [ ] Write the abstract', to: '- [x] Write the abstract' },
      { replace: 'notes.md', from: '- [ ] Answer the review comments', to: '- [x] Answer the review comments' }] },
    { by: 'danszanto', daysAgo: 3, hour: 10, message: 'Set status: submitted', status: 'submitted' },
    { by: 'danszanto', daysAgo: 1, hour: 18, message: 'Set status: in_revision', status: 'in_revision' },
    { by: 'claude[bot]', daysAgo: 1, hour: 19, message: 'A last line for the discussion', edits: [
      { replace: 'sections/discussion.tex', from: 'We leave these to future work.', to: "We leave these to future work, preferably someone else's." }],
      events: [{ id: 'ex-t4', thread: 'ex-t4', kind: 'comment', by: 'claude[bot]', mins: 6, body: mention, anchor: { file: 'sections/methods.tex', quote: '1600, 800, 400, 200 and 0' } }] }
  ]
}

// What the folder has on top of the last save: a typo, a note to self and a new file.
function unsaved(dir: string): void {
  const put = (rel: string, f: (s: string) => string): void => fs.writeFileSync(join(dir, rel), f(fs.readFileSync(join(dir, rel), 'utf8')))
  put('sections/results.tex', (s) => s.replace(S`0.21\,A to 0.85\,A.`, S`0.21\,A to 0.85\,A. Eel A and the juvenile may be the same animal measured twice, but the two papers are too seperate to be sure.`))
  put('sections/discussion.tex', (s) => s + "% TODO: can the rise time be read off Catania's traces?\n")
  fs.writeFileSync(join(dir, 'sections/safety.tex'), S`\section{Safety}
Do not try this. An eel's discharge goes through whatever closes the circuit, and every fixture we sketched closes it through the operator's hand.
`)
}

export interface BuiltExample { commits: number }

// `now` is when the history ends; every commit time is counted back from it.
export async function buildExample(dir: string, me: string, now = Date.now()): Promise<BuiltExample> {
  fs.mkdirSync(dir, { recursive: true })
  await git.init({ fs, dir, defaultBranch: 'main' })
  const apply = (edits: Edit[] = []): void => {
    for (const e of edits) {
      if ('write' in e) { const f = join(dir, e.write); fs.mkdirSync(dirname(f), { recursive: true }); fs.writeFileSync(f, e.text) }
      else if ('replace' in e) {
        const f = join(dir, e.replace), s = fs.readFileSync(f, 'utf8')
        if (!s.includes(e.from)) throw new Error(`example: ${e.replace} has no "${e.from.slice(0, 30)}"`)
        fs.writeFileSync(f, s.replace(e.from, () => e.to)) // a function, so "$" in LaTeX is not read as a pattern
      } else { const to = join(dir, e.to); fs.mkdirSync(dirname(to), { recursive: true }); fs.renameSync(join(dir, e.move), to) }
    }
  }
  const lineOf = (file: string, quote: string): number => {
    const i = fs.readFileSync(join(dir, file), 'utf8').split('\n').findIndex((l) => l.includes(quote))
    if (i < 0) throw new Error(`example: ${file} has no "${quote}" to comment on`)
    return i + 1
  }
  const at = (s: Step): number => { const d = new Date(now - s.daysAgo * 86_400_000); d.setHours(s.hour, 0, 0, 0); return Math.floor(d.getTime() / 1000) }
  let count = 0, sideHead = '', sideEdits: Edit[] = []
  for (const s of steps(me)) {
    const author = { ...person(s.by), timestamp: at(s), timezoneOffset: 0 }
    if (s.status) fs.writeFileSync(join(dir, STATUS_FILE), JSON.stringify({ workflowStatus: s.status }, null, 2) + '\n')
    for (const ev of s.events ?? []) {
      const anchor = ev.anchor && { ...ev.anchor, line: lineOf(ev.anchor.file, ev.anchor.quote) }
      writeEvent(dir, { id: ev.id, thread: ev.thread, kind: ev.kind, author: ev.by, at: new Date((author.timestamp + ev.mins * 60) * 1000).toISOString(), ...(ev.body ? { body: ev.body } : {}), ...(anchor ? { anchor } : {}) })
    }
    if (s.side) {
      // a commit on its own branch, then put the folder back to what main has
      const before = new Map<string, string | null>()
      for (const e of s.edits ?? []) { const p = 'write' in e ? e.write : 'replace' in e ? e.replace : e.to; const f = join(dir, p); before.set(p, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null) }
      const main = await git.resolveRef({ fs, dir, ref: 'refs/heads/main' })
      apply(s.edits); sideEdits = s.edits ?? []
      await stageAll(dir)
      sideHead = await git.commit({ fs, dir, message: s.message, author, ref: 'refs/heads/discussion', parent: [main] })
      for (const [p, text] of before) { const f = join(dir, p); if (text === null) fs.rmSync(f, { force: true }); else fs.writeFileSync(f, text) }
      await stageAll(dir)
    } else if (s.merge) {
      apply(sideEdits)
      await stageAll(dir)
      const main = await git.resolveRef({ fs, dir, ref: 'refs/heads/main' })
      await git.commit({ fs, dir, message: s.message, author, ref: 'refs/heads/main', parent: [main, sideHead] })
    } else {
      apply(s.edits)
      await stageAll(dir)
      await git.commit({ fs, dir, message: s.message, author, ref: 'refs/heads/main' })
    }
    count++
    if (s.tag) {
      const label = cleanLabel(s.tag)
      const object = await git.resolveRef({ fs, dir, ref: 'refs/heads/main' })
      await git.annotatedTag({ fs, dir, ref: `${VERSION_PREFIX}${versionSlug(label, () => false)}`, message: label, object, tagger: author })
    }
  }
  unsaved(dir)
  return { commits: count }
}

// "Save" in the example paper: a commit on this computer (it has no GitHub copy to push to). false = nothing to save.
export async function saveExample(dir: string, message: string, author: { name: string; email: string }): Promise<boolean> {
  migrateNames(dir) // an example paper built by GitPaper moves to the new names, like any paper
  if (!(await stageAll(dir))) return false
  await git.commit({ fs, dir, message: message.trim() || 'Update paper', author })
  return true
}
