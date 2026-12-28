import React, { useEffect, useRef, useState } from 'react'
import type { GitHubUser, TexProgress, TexStatus } from '../../../shared/types'
import LatexPackages from './LatexPackages'
import AppearanceCard from './AppearanceCard'
import ShortcutsCard from './ShortcutsCard'
import WeakStorageNote from './WeakStorageNote'
import { Avatar } from './CommentsPanel'
import { resetAppearance } from '../theme'
import { grammarEnabled, personalWords, removePersonalWord, setGrammarEnabled, setSpellEnabled, setSpellLanguage, spellEnabled, spellLanguage } from '../spellcheck'
import type { SpellLang } from '../spellcheck'
import { BackIcon, backButtonLayout } from './BackIcon'

type Section = 'account' | 'appearance' | 'papers' | 'writing' | 'keys' | 'latex' | 'about'
const SECTIONS: { id: Section; label: string }[] = [
  { id: 'account', label: 'Account' }, { id: 'appearance', label: 'Appearance' }, { id: 'papers', label: 'Papers and sync' },
  { id: 'writing', label: 'Writing' }, { id: 'keys', label: 'Keyboard shortcuts' }, { id: 'latex', label: 'LaTeX' }, { id: 'about', label: 'Updates and about' }
]
const T = {
  cb: 'var(--cb)', cs: 'var(--cs)', cr: 'var(--cr)',
  ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)'
}

const DISTRO_LABEL = { tinytex: 'TinyTeX', miktex: 'MiKTeX', texlive: 'TeX Live' } as const

const STALE_OPTIONS = [
  { minutes: 60, label: '1 hour' },
  { minutes: 360, label: '6 hours' },
  { minutes: 1440, label: '1 day' },
  { minutes: 4320, label: '3 days' },
  { minutes: 10080, label: '1 week' }
]

interface Props {
  user: GitHubUser
  guest?: boolean            // not signed in, in the example paper: nothing about an account, My Papers or the tour that leads there
  onBack: () => void
  onShowHidden: () => void   // go to My Papers (the Hidden list), even when Settings was opened from a paper
  onSignedOut: () => void
  onReplayWelcome: () => void
}

export default function Settings({ user, guest, onBack, onShowHidden, onSignedOut, onReplayWelcome }: Props): React.JSX.Element {
  const [staleLimit, setStaleLimit] = useState<number | null>(null)
  const sections = guest ? SECTIONS.filter((x) => x.id !== 'papers') : SECTIONS
  const [sec, setSecState] = useState<Section>(() => { try { const v = window.localStorage.getItem('gp.settingsSection'); return sections.some((x) => x.id === v) ? v as Section : 'account' } catch { return 'account' } })
  const setSec = (s: Section): void => { setSecState(s); try { window.localStorage.setItem('gp.settingsSection', s) } catch { /* not remembered */ } }
  const [signingOut, setSigningOut] = useState(false)
  const [tex, setTex] = useState<TexStatus | null>(null)
  const [texProgress, setTexProgress] = useState<TexProgress | null>(null)
  const [syncSel, setSyncSel] = useState(false)
  const [pullStart, setPullStart] = useState(false)
  const [version, setVersion] = useState('')
  const [byStore, setByStore] = useState(false) // the Microsoft Store version: the Store updates it
  const [spellOn, setSpellOn] = useState(spellEnabled)
  const [grammarOn, setGrammarOn] = useState(grammarEnabled)
  const [spellLang, setSpellLang] = useState<SpellLang>(spellLanguage)
  const [myWords, setMyWords] = useState<string[]>(personalWords)
  const [updateMsg, setUpdateMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [checking, setChecking] = useState(false)
  const [pkgRefresh, setPkgRefresh] = useState(0) // bumped after installs so the package list reloads
  const [tplMsg, setTplMsg] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)       // the small confirmation at the bottom after a change
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const notify = (msg: string): void => { if (toastTimer.current) clearTimeout(toastTimer.current); setToast(msg); toastTimer.current = setTimeout(() => setToast(null), 2400) }
  const [confirmReset, setConfirmReset] = useState(false)
  const [conn, setConn] = useState<'checking' | 'connected' | 'expired' | 'offline' | 'signed-out'>('checking') // is the saved GitHub sign-in still good?
  const [diagMsg, setDiagMsg] = useState<string | null>(null)

  useEffect(() => {
    window.api.store.getStaleLimitMinutes().then(setStaleLimit)
    window.api.store.getSyncSelections().then(setSyncSel)
    window.api.store.getPullAllOnStartup().then(setPullStart).catch(() => {})
    window.api.auth.status().then(setConn).catch(() => setConn('offline'))
    window.api.tex.status().then(setTex)
    window.api.updates.version().then(setVersion).catch(() => {})
    window.api.updates.byStore().then(setByStore).catch(() => {})
    window.api.tex.onProgress(setTexProgress)
    return () => window.api.tex.offProgress()
  }, [])

  function togglePullStart(): void {
    setPullStart((on) => { window.api.store.setPullAllOnStartup(!on); notify(`Pull all on startup ${on ? 'off' : 'on'}`); return !on })
  }

  function toggleSyncSel(): void {
    setSyncSel((on) => { window.api.store.setSyncSelections(!on); notify(`Sync selections ${on ? 'off' : 'on'}`); return !on })
  }

  function installTex(): void {
    setTexProgress({ phase: 'downloading', percent: null })
    window.api.tex.install()
      .then((status) => { setTex(status); setTexProgress(null); setPkgRefresh((n) => n + 1) })
      .catch((e: Error) => setTexProgress({ phase: 'error', message: e.message }))
  }

  const texBusy = texProgress !== null && texProgress.phase !== 'error'

  function checkUpdates(): void {
    setChecking(true); setUpdateMsg(null)
    window.api.updates.check()
      .then((r) => setUpdateMsg(
        r.state === 'up-to-date' ? { text: `You're up to date — Quillpass ${r.current} is the latest version.` }
        : r.state === 'store' ? { text: 'The Microsoft Store keeps Quillpass up to date.' }
        : r.state === 'available' ? { text: `Quillpass ${r.version} is available. Use the Download button in the card at the bottom right.` }
        : r.state === 'dev' ? { text: 'Updates are checked only in the installed app, not in a development run.' }
        : { text: `Couldn't check for updates: ${r.message}`, error: true }
      ))
      .catch((e: Error) => setUpdateMsg({ text: `Couldn't check for updates: ${e.message}`, error: true }))
      .finally(() => setChecking(false))
  }

  function installTemplates(): void {
    setTplMsg(null)
    setTexProgress({ phase: 'packages', message: 'Checking…' })
    window.api.tex.installTemplatePackages()
      .then((r) => setTplMsg(r.error ? `Couldn't finish: ${r.error}` : r.installed.length ? `Installed ${r.installed.length} missing file${r.installed.length === 1 ? '' : 's'}. New papers from the templates will compile without waiting.` : 'Everything the templates need is already installed.'))
      .catch((e: Error) => setTplMsg(`Couldn't finish: ${e.message}`))
      .finally(() => { setTexProgress(null); setPkgRefresh((n) => n + 1) })
  }

  function setStale(minutes: number): void {
    setStaleLimit(minutes)
    window.api.store.setStaleLimitMinutes(minutes)
    notify(`Not-verified delay set to ${STALE_OPTIONS.find((o) => o.minutes === minutes)?.label ?? minutes + ' min'}`)
  }

  // "Reset to defaults": the colours and the not-verified delay (the account, dictionary and LaTeX setup are not touched)
  function reset(): void {
    resetAppearance()
    setStaleLimit(1440)
    window.api.store.setStaleLimitMinutes(1440)
    setConfirmReset(false)
    notify('Settings reset to defaults')
  }

  async function signOut(): Promise<void> {
    setSigningOut(true)
    await window.api.auth.signOut()
    onSignedOut()
  }

  return (
    <div style={{
      width: '100vw', height: '100vh', overflowY: 'auto', background: T.cb, color: T.ct,
      fontFamily: "'IBM Plex Sans', system-ui, sans-serif"
    }}>
      <div style={{ maxWidth: 800, margin: '0 auto', padding: '26px 28px 64px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, position: 'sticky', top: 0, zIndex: 5, background: T.cb, padding: '10px 0 14px' }}>
          <button onClick={onBack} style={{
            background: 'none', border: 'none', color: T.cm, cursor: 'pointer', fontSize: 13, ...backButtonLayout
          }}><BackIcon />Back</button>
          <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>Settings</h1>
        </div>

        <div style={{ display: 'flex', gap: 28, alignItems: 'flex-start' }}>
        <div role="tablist" aria-orientation="vertical" style={{ width: 168, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 2, position: 'sticky', top: 68 }}>
          {sections.map((x) => (
            <button key={x.id} role="tab" aria-selected={sec === x.id} onClick={() => setSec(x.id)} style={{
              textAlign: 'left', padding: '8px 12px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: 13, fontFamily: 'inherit',
              background: sec === x.id ? 'var(--sel)' : 'transparent', color: sec === x.id ? T.ct : T.cm, fontWeight: sec === x.id ? 600 : 400
            }}>{x.label}</button>
          ))}
        </div>
        <div style={{ flex: 1, minWidth: 0, maxWidth: 560 }}>

        {sec === 'account' && guest && (
        <div style={{ background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Account</div>
          <div style={{ fontSize: 12.5, color: T.cm, marginBottom: 14, lineHeight: 1.5 }}>You're looking around without signing in, so you have only the example paper. Sign in with GitHub to write your own papers and work with others.</div>
          <button onClick={onSignedOut} style={{ padding: '0 16px', height: 36, borderRadius: 7, border: 'none', background: T.ca, color: 'var(--pt)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>Go to sign-in</button>
        </div>
        )}
        {sec === 'account' && !guest && <>
        <div style={{
          background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Account</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Avatar login={user.login} size={40} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{user.name || user.login}</div>
              <div style={{ fontSize: 11.5, color: T.cm, fontFamily: "'JetBrains Mono', monospace" }}>@{user.login}</div>
            </div>
            <span
              title={conn === 'offline' ? "GitHub couldn't be reached, so the sign-in couldn't be checked" : conn === 'expired' ? 'GitHub no longer accepts the saved sign-in' : ''}
              style={{ display: 'flex', alignItems: 'center', gap: 6, height: 24, padding: '0 10px', borderRadius: 12, fontSize: 11.5, border: `1px solid ${T.cr}`, color: conn === 'connected' ? 'var(--success)' : conn === 'checking' ? T.cm : conn === 'offline' ? T.cm : 'var(--error)' }}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor' }} />
              {conn === 'checking' ? 'Checking…' : conn === 'connected' ? 'Connected' : conn === 'offline' ? "Can't reach GitHub" : 'Disconnected'}
            </span>
          </div>
          <div style={{ marginTop: 14 }}>
            <button
              onClick={signOut}
              disabled={signingOut}
              style={{
                padding: '0 16px', height: 36, borderRadius: 7, border: conn === 'expired' ? 'none' : `1px solid ${T.cr}`,
                background: conn === 'expired' ? T.ca : 'transparent', color: conn === 'expired' ? 'var(--pt)' : 'var(--error)', fontSize: 12.5, fontWeight: 600,
                cursor: signingOut ? 'default' : 'pointer', opacity: signingOut ? 0.6 : 1
              }}
            >
              {signingOut ? 'Signing out…' : conn === 'expired' ? 'Reconnect' : 'Sign out'}
            </button>
            {conn === 'expired' && <div style={{ fontSize: 11.5, color: T.cm, marginTop: 8, lineHeight: 1.5 }}>Your papers on this computer are kept; you sign in with GitHub again.</div>}
            {conn !== 'expired' && <div style={{ fontSize: 11.5, color: T.cm, marginTop: 8, lineHeight: 1.5 }}>Signing out removes the sign-in from this computer. GitHub still counts Quillpass as allowed until you revoke it in <a href="https://github.com/settings/applications" target="_blank" rel="noreferrer" style={{ color: T.ca }}>GitHub's settings</a>.</div>}
          </div>
          <WeakStorageNote style={{ marginTop: 14 }} />
        </div>
        </>}

        {sec === 'appearance' && <>
        <AppearanceCard onNotify={notify} />
        </>}

        {sec === 'about' && <>
        <div style={{
          background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Updates</div>
          <div style={{ fontSize: 12.5, color: T.cm, marginBottom: 14 }}>{version ? `You have Quillpass ${version}.` : ''} {byStore ? 'The Microsoft Store keeps it up to date.' : 'Quillpass checks for updates by itself shortly after it starts and every few hours.'}</div>
          {!byStore && <button
            onClick={checkUpdates}
            disabled={checking}
            style={{ padding: '0 16px', height: 36, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, fontWeight: 600, cursor: checking ? 'default' : 'pointer', opacity: checking ? 0.6 : 1 }}
          >
            {checking ? 'Checking…' : 'Check for updates'}
          </button>}
          {updateMsg && <div style={{ marginTop: 10, fontSize: 12, color: updateMsg.error ? 'var(--error)' : T.cm, lineHeight: 1.5 }}>{updateMsg.text}</div>}
        </div>
        </>}

        {sec === 'papers' && <>
        <div style={{
          background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Papers</div>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12.5, color: T.ct, marginBottom: 4 }}>Pull all papers when Quillpass starts</div>
              <div style={{ fontSize: 12, color: T.cm, lineHeight: 1.55 }}>
                Brings every paper you've downloaded up to date with GitHub as soon as the app opens (the same as <em>Pull all</em> on My Papers).
                A paper with unsaved changes, or one that would need a merge, is left alone and you're told which.
              </div>
            </div>
            <button
              role="switch"
              aria-checked={pullStart}
              onClick={togglePullStart}
              title={pullStart ? 'On — click to turn off' : 'Off — click to turn on'}
              style={{
                flexShrink: 0, width: 42, height: 24, borderRadius: 12, border: 'none', padding: 0, cursor: 'pointer',
                background: pullStart ? T.ca : T.cr, position: 'relative', transition: 'background .15s'
              }}
            >
              <span style={{
                position: 'absolute', top: 3, left: pullStart ? 21 : 3, width: 18, height: 18, borderRadius: '50%',
                background: pullStart ? T.cb : T.cm, transition: 'left .15s'
              }} />
            </button>
          </div>
          <div style={{ borderTop: `1px solid ${T.cr}`, marginTop: 16, paddingTop: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ flex: 1, fontSize: 12, color: T.cm, lineHeight: 1.55 }}>
              <span style={{ fontSize: 12.5, color: T.ct }}>Example paper.</span> A made-up paper with a made-up history, comments and collaborators, only on this computer, to look around in. Deleting it from My Papers is safe; this brings it back.
            </div>
            <button
              onClick={() => window.api.papers.addExample().then((made) => notify(made ? 'The example paper is in My Papers' : 'The example paper is already in My Papers')).catch((e: Error) => notify(`Couldn't add it: ${e.message}`))}
              style={{ padding: '0 16px', height: 36, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}
            >Add the example paper</button>
          </div>
          <div style={{ borderTop: `1px solid ${T.cr}`, marginTop: 16, paddingTop: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ flex: 1, fontSize: 12, color: T.cm, lineHeight: 1.55 }}>
              <span style={{ fontSize: 12.5, color: T.ct }}>Hidden papers.</span> Papers you chose to hide from My Papers are still on GitHub; you can bring one back with <em>Unhide</em>.
            </div>
            <button
              onClick={() => { try { window.localStorage.setItem('gp.pickerWhere', 'hidden') } catch { /* the list opens on All instead */ } onShowHidden() }}
              style={{ padding: '0 16px', height: 36, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}
            >Show hidden papers</button>
          </div>
        </div>
        </>}

        {sec === 'about' && <>
        <div style={{
          background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Diagnostics</div>
          <div style={{ fontSize: 12.5, color: T.cm, marginBottom: 14, lineHeight: 1.5 }}>
            If something goes wrong, copy this and paste it into your bug report. It has the version, your system, the LaTeX in use and the latest errors. No tokens or paper contents; your user folder is shown as ~.
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={() => window.api.diagnostics.info(guest ? null : user.login).then((t) => navigator.clipboard.writeText(t)).then(() => setDiagMsg('Copied.')).catch((e: Error) => setDiagMsg(`Couldn't copy: ${e.message}`))}
              style={{ padding: '0 16px', height: 36, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
            >Copy diagnostic info</button>
            <button
              onClick={() => window.api.diagnostics.openLog()}
              style={{ padding: '0 16px', height: 36, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
            >Show log file</button>
          </div>
          {diagMsg && <div style={{ marginTop: 10, fontSize: 12, color: T.cm }}>{diagMsg}</div>}
        </div>
        </>}

        {sec === 'about' && !guest && <>
        <div style={{
          background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Welcome tour</div>
          <div style={{ fontSize: 12.5, color: T.cm, marginBottom: 14 }}>The short walkthrough shown the first time Quillpass opens.</div>
          <button
            onClick={onReplayWelcome}
            style={{ padding: '0 16px', height: 36, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
          >
            Show the welcome tour
          </button>
        </div>
        </>}

        {sec === 'keys' && <ShortcutsCard onNotify={notify} />}

        {sec === 'latex' && <>
        <div style={{
          background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>LaTeX</div>
          <div style={{ fontSize: 12.5, color: T.cm, marginBottom: 14, lineHeight: 1.5 }}>
            {tex === null ? 'Checking…'
              : !tex.found ? 'No LaTeX installation found. Quillpass needs one to compile papers.'
              : tex.source === 'managed' ? <>Using <strong style={{ color: T.ct }}>TinyTeX</strong> installed by Quillpass.</>
              : <>Using <strong style={{ color: T.ct }}>{DISTRO_LABEL[tex.distro ?? 'texlive']}</strong> found on your system. You can also install Quillpass's own copy, which takes priority.</>}
          </div>
          {tex?.binDir && (
            <div style={{ fontSize: 11, color: T.cm, fontFamily: "'JetBrains Mono', monospace", marginBottom: 14, wordBreak: 'break-all' }}>
              {tex.binDir}
            </div>
          )}
          {tex && tex.source !== 'managed' && (
            <>
              <button
                onClick={installTex}
                disabled={texBusy}
                style={{
                  padding: '0 16px', height: 36, borderRadius: 7, border: 'none',
                  background: T.ca, color: 'var(--pt)', fontSize: 12.5, fontWeight: 600,
                  cursor: texBusy ? 'default' : 'pointer', opacity: texBusy ? 0.6 : 1
                }}
              >
                {texBusy ? 'Installing…' : 'Install TinyTeX (about 70 MB)'}
              </button>
              <div style={{ fontSize: 11.5, color: T.cm, marginTop: 8, lineHeight: 1.5 }}>
                A small TeX Live distribution, installed into Quillpass's own folder. No admin rights needed,
                and any LaTeX you already have is left alone. The download is checked against GitHub's published checksum before it runs.
              </div>
            </>
          )}
          {tex?.source === 'managed' && (
            <div style={{ marginBottom: 6 }}>
              <button
                onClick={installTemplates}
                disabled={texBusy}
                style={{ padding: '0 14px', height: 32, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, cursor: texBusy ? 'default' : 'pointer', opacity: texBusy ? 0.6 : 1 }}
              >
                Install the packages the templates use
              </button>
              {tplMsg && <div style={{ fontSize: 12, color: T.cm, marginTop: 8 }}>{tplMsg}</div>}
            </div>
          )}
          {texProgress && (
            <div style={{ marginTop: 14 }}>
              {texProgress.phase === 'error' ? (
                <div style={{ fontSize: 12, color: 'var(--error)' }}>Install failed: {texProgress.message}</div>
              ) : (
                <>
                  <div style={{ fontSize: 12, color: T.cm, marginBottom: 6 }}>
                    {texProgress.phase === 'extracting'
                      ? 'Unpacking — this can take a minute…'
                      : texProgress.phase === 'packages' ? texProgress.message
                      : texProgress.percent === null ? 'Starting download…' : `Downloading… ${texProgress.percent}%`}
                  </div>
                  <div style={{ height: 4, borderRadius: 2, background: T.cr }}>
                    <div style={{
                      height: 4, borderRadius: 2, background: T.ca, transition: 'width .2s',
                      width: texProgress.phase === 'extracting' || texProgress.phase === 'packages' ? '100%' : `${texProgress.percent ?? 0}%`
                    }} />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        </>}

        {sec === 'latex' && <>
        <LatexPackages refreshKey={pkgRefresh} />
        </>}

        {sec === 'writing' && <>
        <div style={{ background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Spell check</div>
              <div style={{ fontSize: 12.5, color: T.cm, lineHeight: 1.5 }}>Underlines words in your text that aren't in the dictionary. Commands, maths, comments, citation keys and file names are ignored. Right-click a word or press Ctrl+. for corrections.</div>
            </div>
            <button
              role="switch" aria-checked={spellOn}
              onClick={() => { setSpellOn(!spellOn); setSpellEnabled(!spellOn); notify(`Spell check ${spellOn ? 'off' : 'on'}`) }}
              style={{ flexShrink: 0, width: 42, height: 24, borderRadius: 12, border: 'none', padding: 0, cursor: 'pointer', background: spellOn ? T.ca : T.cr, position: 'relative', transition: 'background .15s' }}
            >
              <span style={{ position: 'absolute', top: 3, left: spellOn ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: spellOn ? T.cb : T.cm, transition: 'left .15s' }} />
            </button>
          </div>
          {spellOn && (
            <>
              <div style={{ display: 'flex', gap: 8, marginTop: 14, alignItems: 'center' }}>
                <span style={{ fontSize: 12.5, color: T.cm }}>English:</span>
                {([['en', 'US'], ['en-GB', 'UK']] as const).map(([id, label]) => (
                  <button key={id} onClick={() => { setSpellLang(id); setSpellLanguage(id); notify(`Spell check language set to ${id === 'en-GB' ? 'UK' : 'US'} English`) }} style={{ padding: '0 14px', height: 30, borderRadius: 7, border: `1px solid ${spellLang === id ? T.ca : T.cr}`, background: spellLang === id ? T.ca : 'transparent', color: spellLang === id ? 'var(--pt)' : T.cm, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{label}</button>
                ))}
              </div>
              <div style={{ marginTop: 14, fontSize: 12.5, color: T.cm }}>Your dictionary{myWords.length ? ` (${myWords.length})` : ''}</div>
              {myWords.length === 0 ? (
                <div style={{ fontSize: 12, color: T.cm, marginTop: 6 }}>Words you add from the editor appear here.</div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  {myWords.map((w) => (
                    <span key={w} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 8px', borderRadius: 6, border: `1px solid ${T.cr}`, fontSize: 12 }}>
                      {w}
                      <button title="Remove from your dictionary" onClick={() => { removePersonalWord(w); setMyWords(personalWords()) }} style={{ border: 'none', background: 'none', color: T.cm, cursor: 'pointer', fontSize: 13, padding: 0 }}>×</button>
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        <div style={{ background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Grammar check</div>
              <div style={{ fontSize: 12.5, color: T.cm, lineHeight: 1.5 }}>Underlines a few common slips: a word written twice, "a" / "an", a sentence that starts with a small letter, spacing around commas and full stops, "could of", "more then". It runs on this computer; your text is not sent anywhere. Right-click or press Ctrl+. for the fix.</div>
            </div>
            <button
              role="switch" aria-checked={grammarOn}
              onClick={() => { setGrammarOn(!grammarOn); setGrammarEnabled(!grammarOn); notify(`Grammar check ${grammarOn ? 'off' : 'on'}`) }}
              style={{ flexShrink: 0, width: 42, height: 24, borderRadius: 12, border: 'none', padding: 0, cursor: 'pointer', background: grammarOn ? T.ca : T.cr, position: 'relative', transition: 'background .15s' }}
            >
              <span style={{ position: 'absolute', top: 3, left: grammarOn ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: grammarOn ? T.cb : T.cm, transition: 'left .15s' }} />
            </button>
          </div>
        </div>
        </>}

        {sec === 'papers' && <>
        <div style={{
          background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Sync</div>
          <div style={{ fontSize: 12.5, color: T.cm, marginBottom: 14 }}>
            How long a paper can go unchecked before it's flagged as possibly out of sync.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {STALE_OPTIONS.map((o) => (
              <button
                key={o.minutes}
                onClick={() => setStale(o.minutes)}
                style={{
                  padding: '0 14px', height: 32, borderRadius: 7,
                  border: `1px solid ${staleLimit === o.minutes ? T.ca : T.cr}`,
                  background: staleLimit === o.minutes ? T.ca : 'transparent',
                  color: staleLimit === o.minutes ? 'var(--pt)' : T.cm,
                  fontSize: 12, fontWeight: 600, cursor: 'pointer'
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        </>}

        {sec === 'writing' && <>
        <div style={{
          background: T.cs, border: `1px solid ${T.cr}`, borderRadius: 10, padding: 20, marginTop: 20
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Editor and PDF preview</div>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12.5, color: T.ct, marginBottom: 4 }}>Sync selections between the editor and the PDF</div>
              <div style={{ fontSize: 12, color: T.cm, lineHeight: 1.55 }}>
                When on, clicking or selecting text in the PDF selects the same text in the editor, and moving the cursor or
                selecting in the editor highlights it in the PDF. When off, nothing follows automatically — you can still
                double-click the PDF to jump to its source line, and use <em>Go to cursor</em> to find a line in the PDF.
                PDF text can always be selected and copied.
              </div>
            </div>
            <button
              role="switch"
              aria-checked={syncSel}
              onClick={toggleSyncSel}
              title={syncSel ? 'On — click to turn off' : 'Off — click to turn on'}
              style={{
                flexShrink: 0, width: 42, height: 24, borderRadius: 12, border: 'none', padding: 0, cursor: 'pointer',
                background: syncSel ? T.ca : T.cr, position: 'relative', transition: 'background .15s'
              }}
            >
              <span style={{
                position: 'absolute', top: 3, left: syncSel ? 21 : 3, width: 18, height: 18, borderRadius: '50%',
                background: syncSel ? T.cb : T.cm, transition: 'left .15s'
              }} />
            </button>
          </div>
        </div>
        </>}

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 20, padding: '4px 2px', borderTop: `1px solid ${T.cr}`, paddingTop: 16 }}>
          <div style={{ flex: 1, fontSize: 12, color: T.cm }}>Restores the colours and the not-verified delay to their defaults.</div>
          {confirmReset ? (
            <>
              <span style={{ fontSize: 12, color: 'var(--error)' }}>Reset them?</span>
              <button onClick={() => setConfirmReset(false)} style={{ padding: '0 14px', height: 32, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, cursor: 'pointer' }}>Cancel</button>
              <button onClick={reset} style={{ padding: '0 14px', height: 32, borderRadius: 7, border: 'none', background: 'var(--error)', color: '#fff', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>Confirm reset</button>
            </>
          ) : (
            <button onClick={() => setConfirmReset(true)} style={{ padding: '0 14px', height: 32, borderRadius: 7, border: `1px solid ${T.cr}`, background: 'transparent', color: T.ct, fontSize: 12.5, cursor: 'pointer' }}>Reset to defaults</button>
          )}
        </div>
        </div>
        </div>
      </div>
      <div style={{
        position: 'fixed', bottom: 32, left: '50%', transform: `translateX(-50%) translateY(${toast ? '0' : '10px'})`, opacity: toast ? 1 : 0, pointerEvents: 'none', transition: 'opacity .2s, transform .2s',
        background: T.cs, border: `1px solid ${T.ca}`, borderRadius: 8, padding: '10px 22px', fontSize: 12, color: T.ca, zIndex: 300, boxShadow: '0 4px 20px rgba(0,0,0,.4)'
      }}>{toast ?? ''}</div>
    </div>
  )
}
