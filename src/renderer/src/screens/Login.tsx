import React, { useEffect, useState } from 'react'
import WeakStorageNote from './WeakStorageNote'
import type { GitHubUser, DeviceFlowStart } from '../../../shared/types'

const T = {
  cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)',
  ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)',
  ce: 'var(--ce)', error: 'var(--error)'
}

type LoginState =
  | { phase: 'idle' }
  | { phase: 'connecting'; flow: DeviceFlowStart }
  | { phase: 'error'; message: string }

interface Props {
  onSuccess: (user: GitHubUser) => void
  onTryExample: () => void   // the example paper is ready: open it without signing in
}

export default function Login({ onSuccess, onTryExample }: Props): React.JSX.Element {
  const [state, setState] = useState<LoginState>({ phase: 'idle' })
  const [example, setExample] = useState<'opening' | 'failed' | null>(null)

  useEffect(() => {
    window.api.auth.onUpdate((update) => {
      if (update.status === 'success') {
        window.api.auth.offUpdate()
        onSuccess(update.user)
      } else {
        setState({ phase: 'error', message: update.message })
      }
    })
    return () => { window.api.auth.offUpdate() }
  }, [onSuccess])

  async function signIn(): Promise<void> {
    try {
      const flow = await window.api.auth.startDeviceFlow()
      setState({ phase: 'connecting', flow })
    } catch {
      setState({ phase: 'error', message: 'Could not reach GitHub. Check your connection.' })
    }
  }

  function tryExample(): void {
    setExample('opening')
    window.api.papers.addExample().then(onTryExample).catch(() => setExample('failed')) // made here if it isn't there yet
  }

  function retry(): void {
    window.api.auth.cancel()
    setState({ phase: 'idle' })
  }

  return (
    <div style={{
      minWidth: '100%', width: '100%', height: '100vh', overflowY: 'auto',
      display: 'flex',
      fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
      background: T.cb, color: T.ct, padding: 24, boxSizing: 'border-box'
    }}>
      <div style={{ width: 380, maxWidth: '100%', margin: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>

        <div style={{ fontSize: 26, fontWeight: 700, color: T.ca, letterSpacing: -0.6, marginBottom: 6 }}>Quillpass</div>
        <div style={{ fontSize: 13.5, color: T.cm, marginBottom: state.phase === 'idle' ? 24 : 44, lineHeight: 1.6 }}>
          Write, review, and sync your papers through GitHub.
        </div>

        {state.phase === 'idle' && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <AccessNote />
            <WeakStorageNote style={{ marginBottom: 20 }} />
            <button onClick={signIn} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
              width: '100%', height: 46, borderRadius: 9, border: 'none',
              background: T.ca, color: 'var(--pt)', fontSize: 14, fontWeight: 600,
              cursor: 'pointer', fontFamily: 'inherit'
            }}>
              <GitHubIcon />
              Sign in with GitHub
            </button>
            <div style={{ fontSize: 11, color: T.cm, marginTop: 16, lineHeight: 1.6 }}>
              You'll be redirected to GitHub to authorize Quillpass.
            </div>
            <button onClick={tryExample} disabled={example === 'opening'} style={{
              width: '100%', height: 40, marginTop: 22, borderRadius: 9, border: `1px solid ${T.cr}`, background: 'transparent',
              color: T.ct, fontSize: 13, fontWeight: 500, cursor: example === 'opening' ? 'default' : 'pointer', fontFamily: 'inherit'
            }}>{example === 'opening' ? 'Opening…' : 'Try the example paper without signing in'}</button>
            <div role="status" style={{ fontSize: 11, color: example === 'failed' ? T.error : T.cm, marginTop: 10, lineHeight: 1.6 }}>
              {example === 'failed' ? "Couldn't make the example paper on this computer." : 'It stays on this computer. Your own papers need GitHub.'}
            </div>
          </div>
        )}

        {state.phase === 'connecting' && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <Spinner />
            <div style={{ fontSize: 14, fontWeight: 500, color: T.ct, marginBottom: 6 }}>Waiting for GitHub authorization…</div>
            <div style={{ fontSize: 11.5, color: T.cm, marginBottom: 24, lineHeight: 1.6 }}>
              A browser window has opened. Enter this code at{' '}
              <span style={{ color: T.ca, fontFamily: "'JetBrains Mono', monospace" }}>
                {state.flow.verificationUri}
              </span>
            </div>
            <div style={{
              padding: '12px 28px', borderRadius: 8, background: T.cs,
              border: `1px solid ${T.cr}`, marginBottom: 20
            }}>
              <div style={{ fontSize: 11, color: T.cm, marginBottom: 4, letterSpacing: '0.06em', textTransform: 'uppercase' }}>Your code</div>
              <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 4, color: T.ca, fontFamily: "'JetBrains Mono', monospace" }}>
                {state.flow.userCode}
              </div>
            </div>
            <button onClick={retry} style={{
              fontSize: 12, color: T.cm, background: 'none', border: 'none',
              cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline'
            }}>Cancel</button>
          </div>
        )}

        {state.phase === 'error' && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{
              width: 44, height: 44, borderRadius: '50%', marginBottom: 16,
              background: 'rgba(224,85,90,.12)', border: '1px solid rgba(224,85,90,.35)',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <ErrorIcon />
            </div>
            <div style={{ fontSize: 14, fontWeight: 500, color: T.ct, marginBottom: 4 }}>Couldn't connect to GitHub</div>
            <div style={{ fontSize: 12, color: T.cm, marginBottom: 22, lineHeight: 1.6 }}>{state.message}</div>
            <button onClick={retry} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
              width: '100%', height: 44, borderRadius: 9, border: 'none',
              background: T.ca, color: 'var(--pt)', fontSize: 13.5, fontWeight: 600,
              cursor: 'pointer', fontFamily: 'inherit'
            }}>Try again</button>
          </div>
        )}

      </div>
    </div>
  )
}

// What signing in gives Quillpass, said before GitHub's own list of permissions. Keep it true to the code: the scopes
// are in src/main/auth.ts (SCOPES), and the hosts are GitHub, the LaTeX download mirrors and doi.org.
function AccessNote(): React.JSX.Element {
  const item: React.CSSProperties = { display: 'flex', gap: 10, alignItems: 'flex-start' }
  const mark: React.CSSProperties = { flex: 'none', width: 18, height: 18, borderRadius: '50%', marginTop: 1, background: 'var(--ca2)', color: T.ca, fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }
  const head: React.CSSProperties = { color: T.ct, fontWeight: 600, marginBottom: 2 }
  return (
    <div role="note" aria-label="What signing in gives Quillpass" style={{ width: '100%', boxSizing: 'border-box', textAlign: 'left', background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: '14px 16px', marginBottom: 20, fontSize: 12, lineHeight: 1.55, color: T.cm, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={item}>
        <span style={mark}>1</span>
        <div><div style={head}>Your repositories, in full</div>
          Each paper is a GitHub repository, and Save &amp; push is a git push. This kind of GitHub sign-in can't be limited to some repositories or to reading and writing: it covers every repository your account can reach, your organizations' too, with their settings, and lets Quillpass create repositories and invite people. It has no end date: it lasts until you revoke it in GitHub's settings. Quillpass works only on your papers, and creates or invites when you choose to. GitHub will also list deleting repositories: Quillpass only does that when you choose “Delete GitHub repo…”.</div>
      </div>
      <div style={item}>
        <span style={mark}>2</span>
        <div><div style={head}>Nothing goes anywhere else</div>
          There is no Quillpass server and no tracking. Your sign-in stays on this computer and is only ever sent to GitHub. Quillpass talks to GitHub, to the LaTeX mirrors when it installs LaTeX or a package, and to doi.org when you add a reference by its DOI.</div>
      </div>
      <div style={item}>
        <span style={mark}>3</span>
        <div><div style={head}>You can take it back</div>
          Revoke Quillpass’s access any time in{' '}
          <a href="https://github.com/settings/applications" target="_blank" rel="noreferrer" style={{ color: T.ca }}>GitHub’s settings</a>.</div>
      </div>
    </div>
  )
}

function Spinner(): React.JSX.Element {
  return (
    <div style={{
      width: 32, height: 32, borderRadius: '50%',
      border: '3px solid var(--cr)', borderTopColor: 'var(--ca)',
      animation: 'gp-spin 0.8s linear infinite', marginBottom: 18
    }} />
  )
}

function GitHubIcon(): React.JSX.Element {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

function ErrorIcon(): React.JSX.Element {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="var(--error)" strokeWidth="1.6" strokeLinecap="round">
      <path d="M9 5v5" /><circle cx="9" cy="12.5" r=".6" fill="var(--error)" stroke="none" /><circle cx="9" cy="9" r="7.5" />
    </svg>
  )
}
