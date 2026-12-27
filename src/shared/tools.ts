// Result shapes of the project tools (search, references), shared by the main process and the side panels.
import type { TextMatch } from './search'

export interface SearchResult { files: { file: string; matches: TextMatch[] }[]; total: number; truncated: boolean }
export interface RefInfo { key: string; type: string; title?: string; author?: string; year?: string; file: string; line: number; cited: number }
export interface ReferencesInfo { entries: RefInfo[]; missing: string[] }
// Figures panel: every image LaTeX can include (PNG, JPEG, PDF), where it is used, and includes of files that aren't there
export interface FigureInfo { path: string; size: number; mtime: number; uses: { file: string; line: number; label?: string }[] }
// a figure file: a .tex file holding a figure environment, its own label and where it is input
export interface FigureFileInfo { path: string; mtime: number; label?: string; inputs: { file: string; line: number }[] }
// Tables panel: a table file (only a table environment, `own`), or a table inline in a section at `line`
export interface TableInfo { path: string; line: number; own: boolean; mtime: number; label?: string; caption?: string; inputs: { file: string; line: number }[] }
export type EquationEntry = import('./figures').EquationInfo & { path: string } // one displayed equation, and the .tex file it is in
export interface FiguresInfo { files: FigureFileInfo[]; figures: FigureInfo[]; missing: { path: string; file: string; line: number }[] }
