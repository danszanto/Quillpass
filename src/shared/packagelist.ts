// The "Packages" list under the file list: what the paper asks LaTeX for (the files scanPackages finds, such as tikz.sty,
// acmart.cls, IEEEtran.bst) shown by name, with whether LaTeX can find each one.
export interface PaperPackage {
  file: string                       // tikz.sty
  name: string                       // tikz  (a .bst keeps its extension, so it isn't mistaken for a package)
  kind: 'package' | 'class' | 'bibstyle'
  installed: boolean | null          // null: couldn't be checked
}

export function describePackages(files: string[], missing: string[] | null): PaperPackage[] {
  return [...new Set(files)].map((file): PaperPackage => {
    const ext = file.slice(file.lastIndexOf('.') + 1).toLowerCase()
    return {
      file,
      name: ext === 'bst' ? file : file.slice(0, file.lastIndexOf('.')),
      kind: ext === 'cls' ? 'class' : ext === 'bst' ? 'bibstyle' : 'package',
      installed: missing === null ? null : !missing.includes(file)
    }
  }).sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'class' ? -1 : b.kind === 'class' ? 1 : a.kind === 'package' ? -1 : 1))
}
