import React, { useEffect, useState } from 'react'
import type { GitHubUser, TexProgress, TexStatus } from '../../../shared/types'
import { keyHint } from '../shortcutKeys'

// First-launch walkthrough, shown once after signing in: what Quillpass is, whether LaTeX is available (with a one-click
// install if not), and a first paper. It can be skipped at any point and replayed from Settings.

const T = { cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', ok: 'var(--success)', error: 'var(--error)' }
const DISTRO = { tinytex: 'TinyTeX', miktex: 'MiKTeX', texlive: 'TeX Live' } as const

interface Props {
  user: GitHubUser
  onDone: (then: 'new-paper' | 'papers') => void // finished or skipped; 'new-paper' opens the New Paper dialog
}

const STEPS = ['Welcome', 'LaTeX', 'First paper'] as const

export default function Onboarding({ user, onDone }: Props): React.JSX.Element {
  const [step, setStep] = useState(0)
  const [tex, setTex] = useState<TexStatus | null>(null)
  const [progress, setProgress] = useState<TexProgress | null>(null)

  useEffect(() => {
    window.api.tex.status().then(setTex)
    window.api.tex.onProgress(setProgress)
    return () => window.api.tex.offProgress()
  }, [])

  function installTex(): void {
    setProgress({ phase: 'downloading', percent: null })
    window.api.tex.install()
      .then((s) => { setTex(s); setProgress(null) })
      .catch((e: Error) => setProgress({ phase: 'error', message: e.message }))
  }
  const installing = progress !== null && progress.phase !== 'error'

  const btn: React.CSSProperties = { height: 36, padding: '0 18px', borderRadius: 8, fontSize: 13, cursor: 'pointer', border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontFamily: 'inherit' }
  const primary: React.CSSProperties = { ...btn, border: 'none', background: T.ca, color: 'var(--pt)', fontWeight: 600 }
  const li = (title: string, text: string): React.JSX.Element => (
    <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
      <div style={{ width: 6, height: 6, borderRadius: '50%', background: T.ca, marginTop: 7, flexShrink: 0 }} />
      <div><div style={{ fontWeight: 600, fontSize: 13.5 }}>{title}</div><div style={{ fontSize: 12.5, color: T.cm, lineHeight: 1.6 }}>{text}</div></div>
    </div>
  )

  return (
    <div style={{ height: '100vh', overflowY: 'auto', background: T.cb, color: T.ct, display: 'flex', flexDirection: 'column', padding: 24 }}>
      <div style={{ width: 520, maxWidth: '100%', margin: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18, fontSize: 12, color: T.cm }}>
          {STEPS.map((label, i) => (
            <React.Fragment key={label}>
              {i > 0 && <span style={{ width: 24, height: 1, background: T.cr }} />}
              <span style={{ color: i === step ? T.ca : i < step ? T.ok : T.cm, fontWeight: i === step ? 600 : 400 }}>{i < step ? '✓ ' : `${i + 1}. `}{label}</span>
            </React.Fragment>
          ))}
          <span style={{ flex: 1 }} />
          <button onClick={() => onDone('papers')} style={{ ...btn, height: 26, padding: '0 10px', border: 'none', color: T.cm, fontSize: 12 }}>Skip</button>
        </div>

        <div style={{ background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 14, padding: 28, minHeight: 300, display: 'flex', flexDirection: 'column' }}>
          {step === 0 && (
            <>
              <div style={{ fontSize: 20, fontWeight: 600 }}>Welcome to <span style={{ color: T.ca }}>Quillpass</span>, {user.name?.split(' ')[0] || user.login}</div>
              <div style={{ fontSize: 13, color: T.cm, lineHeight: 1.6, marginTop: 6 }}>
                Write LaTeX papers with your collaborators, with GitHub keeping everything in sync. You’re signed in as <strong style={{ color: T.ct }}>{user.login}</strong>.
              </div>
              {li('Every paper is a GitHub repository', 'Your files, history and collaborators live on GitHub, so nothing is locked in.')}
              {li('Write, compile, preview', `Edit in the built-in editor, press ${keyHint('compile', 'Compile')} to compile, and see the PDF beside your text.`)}
              {li('Review together', 'Comment on any passage, reply, and resolve — comments travel with the paper.')}
              {li('Save & push, Pull', 'Save & push publishes your changes; Pull brings in your collaborators’. Conflicts are resolved in the app.')}
            </>
          )}

          {step === 1 && (
            <>
              <div style={{ fontSize: 20, fontWeight: 600 }}>LaTeX</div>
              <div style={{ fontSize: 13, color: T.cm, lineHeight: 1.6, marginTop: 6 }}>Quillpass needs a LaTeX installation to turn your text into a PDF.</div>
              <div style={{ marginTop: 18, padding: 14, borderRadius: 10, border: `1px solid ${T.cr}`, background: T.cb, fontSize: 13, lineHeight: 1.6 }}>
                {!tex && 'Looking for LaTeX…'}
                {tex?.found && !installing && (
                  <span style={{ color: T.ok }}>✓ Found {tex.source === 'managed' ? 'TinyTeX (installed by Quillpass)' : DISTRO[tex.distro ?? 'texlive']}. You’re all set.</span>
                )}
                {tex && !tex.found && !installing && progress?.phase !== 'error' && (
                  <>No LaTeX found. Quillpass can install <strong>TinyTeX</strong> for you — a compact distribution, about 70&nbsp;MB to download, kept in a folder of its own that Quillpass makes for you. Missing LaTeX packages are added automatically later.</>
                )}
                {installing && (
                  <>{progress.phase === 'extracting' ? 'Unpacking…' : progress.phase === 'packages' ? `Adding the packages the templates use… ${progress.message}` : `Downloading TinyTeX…${progress.phase === 'downloading' && progress.percent !== null ? ` ${progress.percent}%` : ''}`}</>
                )}
                {progress?.phase === 'error' && <span style={{ color: T.error }}>Couldn’t install: {progress.message}</span>}
              </div>
              {tex && !tex.found && (
                <div style={{ marginTop: 12 }}>
                  <button onClick={installTex} disabled={installing} style={{ ...primary, opacity: installing ? 0.6 : 1 }}>{progress?.phase === 'error' ? 'Try again' : 'Install TinyTeX'}</button>
                  <div style={{ fontSize: 12, color: T.cm, marginTop: 10 }}>Or skip this and install later — Settings → LaTeX. You can still write and sync papers without it.</div>
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <div style={{ fontSize: 20, fontWeight: 600 }}>Your first paper</div>
              <div style={{ fontSize: 13, color: T.cm, lineHeight: 1.6, marginTop: 6 }}>
                Start a new paper from a template (a new paper stays on your computer until your first Save & push, which creates its private GitHub repository), or open one you already have.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
                <button onClick={() => onDone('new-paper')} style={{ ...primary, height: 44 }}>Create a new paper</button>
                <button onClick={() => onDone('papers')} style={{ ...btn, height: 44 }}>Open an existing paper</button>
              </div>
            </>
          )}

          <div style={{ flex: 1 }} />
          {step < 2 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24 }}>
              <button onClick={() => setStep((s) => s - 1)} style={{ ...btn, visibility: step === 0 ? 'hidden' : 'visible' }}>Back</button>
              <button onClick={() => setStep((s) => s + 1)} disabled={installing} style={{ ...primary, opacity: installing ? 0.6 : 1 }}>
                {step === 1 && tex && !tex.found ? 'Skip for now' : 'Continue'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
