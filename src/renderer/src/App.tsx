import React, { useEffect, useState } from 'react'
import Login from './screens/Login'
import ProjectPicker from './screens/ProjectPicker'
import Editor from './screens/Editor'
import Settings from './screens/Settings'
import Onboarding from './screens/Onboarding'
import Preface, { PrefacePreview } from './screens/Preface'
import UpdateBanner from './screens/UpdateBanner'
import { EXAMPLE_FULL_NAME, GUEST } from '../../shared/example'
import type { GitHubUser } from '../../shared/types'

type AppState =
  | { screen: 'loading' }
  | { screen: 'preface' }
  | { screen: 'login' }
  | { screen: 'onboarding'; user: GitHubUser }
  | { screen: 'project-picker'; user: GitHubUser; newPaper?: boolean }
  | { screen: 'editor'; user: GitHubUser; fullName: string }
  | { screen: 'settings'; user: GitHubUser; from?: string } // from: the paper to return to (opened from the editor)

export default function App(): React.JSX.Element {
  return (
    <>
      <AppScreens />
      <UpdateBanner />
      <PrefacePreview />
    </>
  )
}

function AppScreens(): React.JSX.Element {
  const [state, setState] = useState<AppState>({ screen: 'loading' })

  // First launch: the walkthrough; afterwards straight to the papers.
  function enter(user: GitHubUser): void {
    window.api.store.getOnboarded()
      .then((done) => setState(done ? { screen: 'project-picker', user } : { screen: 'onboarding', user }))
      .catch(() => setState({ screen: 'project-picker', user }))
  }

  useEffect(() => {
    // someone already signed in has used Quillpass before: no welcome for them. A new installation sees it once, before sign-in.
    window.api.auth.check().then(async (result) => {
      if (result.authenticated) {
        window.api.store.setPrefaceSeen(true)
        enter(result.user)
      } else {
        const seen = await window.api.store.getPrefaceSeen().catch(() => true)
        setState({ screen: seen ? 'login' : 'preface' })
      }
    })
  }, [])

  if (state.screen === 'loading') {
    return (
      <div style={{
        width: '100vw', height: '100vh', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        background: 'var(--cb)'
      }} />
    )
  }

  if (state.screen === 'preface') {
    return <Preface onDone={() => { window.api.store.setPrefaceSeen(true, true); setState({ screen: 'login' }) }} />
  }

  if (state.screen === 'login') {
    return (
      <Login onSuccess={enter} onTryExample={() => setState({ screen: 'editor', user: GUEST, fullName: EXAMPLE_FULL_NAME })} />
    )
  }

  if (state.screen === 'onboarding') {
    const user = state.user
    return (
      <Onboarding
        user={user}
        onDone={(then) => {
          window.api.store.setOnboarded(true)
          setState({ screen: 'project-picker', user, newPaper: then === 'new-paper' })
        }}
      />
    )
  }

  if (state.screen === 'project-picker') {
    return (
      <ProjectPicker
        user={state.user}
        startWithNewPaper={state.newPaper}
        onOpenPaper={(fullName) => setState({ screen: 'editor', user: state.user, fullName })}
        onSettings={() => setState({ screen: 'settings', user: state.user })}
      />
    )
  }

  const guest = state.user === GUEST // only the example paper: from there, back is the sign-in screen

  if (state.screen === 'settings') {
    return (
      <Settings
        user={state.user}
        guest={guest}
        onBack={() => setState(state.from ? { screen: 'editor', user: state.user, fullName: state.from } : { screen: 'project-picker', user: state.user })}
        onShowHidden={() => setState({ screen: 'project-picker', user: state.user })}
        onSignedOut={() => setState({ screen: 'login' })}
        onReplayWelcome={() => setState({ screen: 'onboarding', user: state.user })}
      />
    )
  }

  return (
    <Editor
      fullName={state.fullName}
      login={state.user.login}
      guest={guest}
      onBack={() => setState(guest ? { screen: 'login' } : { screen: 'project-picker', user: state.user })}
      onSettings={() => setState({ screen: 'settings', user: state.user, from: state.fullName })}
    />
  )
}
