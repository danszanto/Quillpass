// Named versions ("Submitted to ICML 2026"): annotated git tags named qp/<slug> (gp/<slug> from GitPaper, still read),
// with the typed text as the tag message. Only tags with these prefixes are versions; others are left alone.
export { VERSION_PREFIX, OLD_VERSION_PREFIX } from './names.ts'

export interface Version {
  name: string        // the slug, without the prefix (what is passed back to delete it)
  label: string       // what the user typed
  oid: string         // the commit it marks
  by: string          // who saved it
  at: string          // ISO time it was saved
}

export const LABEL_MAX = 120

// "Submitted to ICML '26!" → "submitted-to-icml-26"; a number is added until `taken` says the name is free.
export function versionSlug(label: string, taken: (slug: string) => boolean): string {
  const base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || 'version'
  let slug = base
  for (let n = 2; taken(slug); n++) slug = `${base}-${n}`
  return slug
}

export function cleanLabel(input: string): string {
  const label = input.replace(/\s+/g, ' ').trim()
  if (!label) throw new Error('Give the version a name')
  if (label.length > LABEL_MAX) throw new Error(`Keep the name under ${LABEL_MAX} characters`)
  return label
}
