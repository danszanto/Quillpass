// Named versions: annotated tags (see shared/versions.ts) kept on GitHub with the paper, so "the version we submitted"
// is one click to find again and to compare the paper against. Reading and creating are plain git; only the pushes
// need the token.
import { fs } from './paperfs.ts'
import git from 'isomorphic-git'
import { OLD_VERSION_PREFIX, VERSION_PREFIX, cleanLabel, versionSlug } from '../shared/versions.ts'
import type { Version } from '../shared/versions.ts'
import { loginOf } from './history.ts'
import type { Remote } from './gitauth.ts'
import { branchOf, trackingRef } from './branch.ts'
export type { Version }

type Tagger = { name: string; email: string }
const refOf = (name: string): string => `${VERSION_PREFIX}${name}`
const oldRefOf = (name: string): string => `${OLD_VERSION_PREFIX}${name}`

// Both prefixes: qp/ (Quillpass) and gp/ (GitPaper, until Save & push moves them). A slug under both is one version.
export async function listVersions(dir: string): Promise<Version[]> {
  const out = new Map<string, Version>()
  for (const tag of (await git.listTags({ fs, dir })).sort((a, b) => Number(b.startsWith(VERSION_PREFIX)) - Number(a.startsWith(VERSION_PREFIX)))) {
    const prefix = [VERSION_PREFIX, OLD_VERSION_PREFIX].find((p) => tag.startsWith(p))
    if (!prefix || out.has(tag.slice(prefix.length))) continue
    try {
      const oid = await git.resolveRef({ fs, dir, ref: tag })
      const { tag: t } = await git.readTag({ fs, dir, oid })
      const name = tag.slice(prefix.length)
      out.set(name, { name, label: t.message.trim().split('\n')[0] || name, oid: t.object, by: loginOf(t.tagger.name, t.tagger.email), at: new Date(t.tagger.timestamp * 1000).toISOString() })
    } catch { /* a lightweight or damaged tag with our prefix: not ours to show */ }
  }
  return [...out.values()].sort((a, b) => b.at.localeCompare(a.at))
}

// An annotated tag, as Quillpass makes them; throws for a lightweight one or none.
type Found = { ref: string; oid: string; tag: Awaited<ReturnType<typeof git.readTag>>['tag'] }
async function readVersion(dir: string, ref: string): Promise<Found> {
  const oid = await git.resolveRef({ fs, dir, ref: `refs/tags/${ref}` })
  return { ref, oid, tag: (await git.readTag({ fs, dir, oid })).tag }
}
const sameVersion = ({ tag: a }: Found, { tag: b }: Found): boolean => a.object === b.object && a.message.trim() === b.message.trim() && a.tagger.timestamp === b.tagger.timestamp

// Save & push moves GitPaper's versions (gp/<slug>) to qp/<slug>: the same tag (label, who, when, commit) under the
// new name is pushed, then the old one is deleted on GitHub and here. Only when GitHub still has the very tag we have: one
// that a co-author removed there isn't brought back, and one they made again under the same name isn't deleted (security
// audit #47). One that can't move now stays as it is (still listed) and is tried again on the next Save & push. Returns
// how many moved.
export async function migrateVersionTags(dir: string, net: Remote): Promise<number> {
  const tags = await git.listTags({ fs, dir })
  const old = tags.filter((t) => t.startsWith(OLD_VERSION_PREFIX))
  if (!old.length) return 0
  const onGitHub = await serverTags(net).catch(() => null) // null: offline, or no GitHub copy
  let moved = 0
  for (const tag of old) {
    const name = tag.slice(OLD_VERSION_PREFIX.length)
    let unpushed = false
    try {
      // only Quillpass's own versions move: annotated tags. A lightweight gp/ tag someone made by hand is left alone
      // (readVersion throws for one), even when a qp/ tag of that name exists (security audit #19).
      const found = await readVersion(dir, tag)
      const t = found.tag
      const same = onGitHub?.get(tag) === found.oid
      if (tags.includes(refOf(name))) {
        // a collaborator already moved it: only the old name is left to remove, unless it stands for another version
        if (!sameVersion(await readVersion(dir, refOf(name)), found)) continue
      } else {
        if (!same || onGitHub?.has(refOf(name))) continue
        await git.annotatedTag({ fs, dir, ref: refOf(name), message: t.message, object: t.object, tagger: t.tagger })
        unpushed = true
        await git.push({ ...pushOf(dir, name), ...net })
        unpushed = false
      }
      if (same) await git.push({ fs, dir, remote: 'origin', remoteRef: `refs/tags/${tag}`, delete: true, ...net }).catch(() => undefined)
      await git.deleteTag({ fs, dir, ref: tag })
      moved++
    } catch {
      // offline or not allowed: left under its old name for now. A new tag that never reached GitHub is removed, or the
      // next try would take it for a collaborator's move and never push it.
      if (unpushed) await git.deleteTag({ fs, dir, ref: refOf(name) }).catch(() => undefined)
    }
  }
  return moved
}

// The tags on GitHub now: name → the tag object's id.
async function serverTags(net: Remote): Promise<Map<string, string>> {
  return new Map((await git.listServerRefs({ prefix: 'refs/tags/', ...net })).map((r) => [r.ref.replace('refs/tags/', ''), r.oid]))
}

// Tags the current commit. It must be what is on GitHub (nothing unsaved, nothing unpushed), so the version means the
// same thing to everyone.
// `local`: the paper has no GitHub copy (the example paper), so there is no pushed commit to compare with.
export async function createVersionLocal(dir: string, label: string, tagger: Tagger, local = false): Promise<Version> {
  const text = cleanLabel(label)
  if ((await git.statusMatrix({ fs, dir })).some(([, h, w, s]) => !(h === 1 && w === 1 && s === 1))) throw new Error('DIRTY')
  const head = await git.resolveRef({ fs, dir, ref: 'HEAD' })
  const onGitHub = await git.resolveRef({ fs, dir, ref: trackingRef(await branchOf(dir)) }).catch(() => null)
  if (!local && onGitHub !== head) throw new Error('UNPUSHED')
  const existing = new Set(await git.listTags({ fs, dir }))
  const name = versionSlug(text, (s) => existing.has(refOf(s)) || existing.has(oldRefOf(s)))
  await git.annotatedTag({ fs, dir, ref: refOf(name), message: text, object: head, tagger })
  const found = (await listVersions(dir)).find((v) => v.name === name)
  if (!found) throw new Error('Could not read the new version back')
  return found
}

const pushOf = (dir: string, name: string): { fs: typeof fs; dir: string; remote: string; ref: string; remoteRef: string } =>
  ({ fs, dir, remote: 'origin', ref: refOf(name), remoteRef: `refs/tags/${refOf(name)}` })
export const pushVersion = (dir: string, name: string, net: Remote): Promise<unknown> => git.push({ ...pushOf(dir, name), ...net })

// The tags a version is kept under: the new name, and GitPaper's if that one is the same version. A gp/ tag that isn't (made
// by hand, or another version) isn't touched (security audit #67).
async function tagsOf(dir: string, name: string): Promise<Found[]> {
  const out: Found[] = []
  for (const ref of [refOf(name), oldRefOf(name)]) {
    const found = await readVersion(dir, ref).catch(() => null)
    if (found && (!out.length || sameVersion(out[0], found))) out.push(found)
  }
  return out
}

export async function deleteVersionLocal(dir: string, name: string): Promise<void> {
  for (const { ref } of await tagsOf(dir, name)) await git.deleteTag({ fs, dir, ref })
}

// Only what GitHub still has as it is here: one that is gone there needs nothing, and one a co-author made again stays.
export async function deleteVersionRemote(dir: string, name: string, net: Remote): Promise<void> {
  const onGitHub = await serverTags(net)
  for (const { ref, oid } of await tagsOf(dir, name)) {
    if (onGitHub.get(ref) === oid) await git.push({ fs, dir, remote: 'origin', remoteRef: `refs/tags/${ref}`, delete: true, ...net })
  }
}
