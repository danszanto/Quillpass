import React, { useEffect, useState } from 'react'

// The very first thing a new installation shows, once: a welcome and a note on where papers live, each fading in and out.

const T = { cb: 'var(--cb)', ca: 'var(--ca)', ct: 'var(--ct)', cm: 'var(--cm)', cr: 'var(--cr)' }
const FADE = 700 // ms; the same for in and out

// Only opacity changes, nothing moves, so these fades are kept even when the system asks for reduced motion (Windows reports
// that whenever its animation effects are off, which would hide them from most people).

interface Props { onDone: () => void }

export default function Preface({ onDone }: Props): React.JSX.Element {
  const [page, setPage] = useState(0)
  const [shown, setShown] = useState(false)   // the screen's opacity
  const [late, setLate] = useState(false)     // the second line and the button follow the first
  const fade = FADE

  // each screen fades in when it appears
  useEffect(() => {
    setShown(false); setLate(false)
    const a = setTimeout(() => setShown(true), 60)
    const b = setTimeout(() => setLate(true), 1500)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [page])

  function next(): void {
    setShown(false) // fade out, then the next screen (or the app)
    // the second line must already be hidden in the first render of the new screen (left on, it would fade out under the
    // screen's own fade-in), so it is switched off in the same batch as the page change
    setTimeout(() => { if (page === 0) { setLate(false); setPage(1) } else onDone() }, fade)
  }

  const appear = (on: boolean): React.CSSProperties => ({ opacity: on ? 1 : 0, transition: `opacity ${fade}ms ease` })
  const button = (
    <button
      autoFocus onClick={next} disabled={!late || !shown}
      style={{ ...appear(late && shown), marginTop: 44, height: 38, padding: '0 34px', borderRadius: 8, border: 'none', background: T.ca, color: 'var(--pt)', fontSize: 13.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
    >OK</button>
  )

  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: T.cb, color: T.ct, fontFamily: "'IBM Plex Sans', system-ui, sans-serif" }}>
      {/* keyed by the screen: a new screen is new elements, not the old ones restyled (those would animate from the old screen's state) */}
      <div key={page} style={{ ...appear(shown), maxWidth: 560, padding: '0 32px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        {page === 0 ? (
          <>
            <div style={{ fontSize: 40, fontWeight: 300, letterSpacing: '.01em' }}>Welcome to <span style={{ fontWeight: 600, color: T.ca }}>Quillpass</span></div>
            <div style={{ ...appear(late), marginTop: 22, fontSize: 16, color: T.cm, fontStyle: 'italic' }}>Inspired by humans, created using Claude</div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 26, fontWeight: 500 }}>Your paper is safe with you</div>
            <div style={{ ...appear(late), marginTop: 22, fontSize: 14.5, color: T.cm, lineHeight: 1.7 }}>
              Papers made with Quillpass are kept in private GitHub repositories, and become public only if you choose to make them so.
              <br /><br />
              Quillpass was built with the help of AI, but it has no AI features of its own.
            </div>
          </>
        )}
        {button}
      </div>
    </div>
  )
}

// Developer shortcut: Ctrl + Alt + Shift + W plays the welcome again over whatever is on screen, so it can be looked at without
// reinstalling. It changes nothing (the "seen" flag and the example paper are untouched) and the app underneath stays as it was.
export function PrefacePreview(): React.JSX.Element | null {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent): void => { if (e.ctrlKey && e.altKey && e.shiftKey && e.code === 'KeyW') { e.preventDefault(); setOn(true) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  return on ? <div style={{ position: 'fixed', inset: 0, zIndex: 2000 }}><Preface onDone={() => setOn(false)} /></div> : null
}
