import { safeStorage, app } from 'electron'
import { join } from 'path'
import { chmodSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'fs'
import type { GitHubUser } from '../shared/types'

const CLIENT_ID = 'Ov23li9GsM6vJ05oNnZm'
// repo: each paper is a repo (clone, push, topics, the status file, collaborators, commit comments for pings).
// delete_repo is a separate scope from repo — GitHub's repo-deletion endpoint
// (DELETE /repos/{owner}/{repo}) 403s without it, even for repos you own.
// No `user`: GET /user and users.getByUsername return the login and name (public profile data) with no scope at all,
// and the app never reads an e-mail address (commits use login@users.noreply.github.com).
const SCOPES = 'repo delete_repo'
const TOKEN_PATH = join(app.getPath('userData'), 'token.enc')

// On Linux with no keyring (GNOME Keyring, KWallet), Electron refuses to encrypt unless it is told that its fixed
// built-in key will do. Without this, signing in fails there. That key hides the token but doesn't protect it, so the
// sign-in screen and Settings say so (weakStorage). A no-op on Windows and macOS.
safeStorage.setUsePlainTextEncryption(true)

export function weakStorage(): boolean {
  return process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text'
}

let _poll: ReturnType<typeof setTimeout> | null = null
let _run = 0 // which sign-in is under way: a check with GitHub that comes back after a cancel is ignored (security audit #49)

// ── Token storage ─────────────────────────────────────────────────────────────

export function getStoredToken(): string | null {
  if (!existsSync(TOKEN_PATH)) return null
  try {
    const buf = readFileSync(TOKEN_PATH)
    // ponytail: decryptString is deprecated in Electron 45 but still works; decryptStringAsync when it is removed (19 sync callers)
    return safeStorage.decryptString(buf)
  } catch {
    return null
  }
}

export function storeToken(token: string): void {
  writeFileSync(TOKEN_PATH, safeStorage.encryptString(token), { mode: 0o600 }) // readable by this user only (macOS, Linux)
  chmodSync(TOKEN_PATH, 0o600) // a file written by an earlier version keeps its old mode otherwise
}

export function clearToken(): void {
  if (existsSync(TOKEN_PATH)) unlinkSync(TOKEN_PATH)
}

// ── Device flow ───────────────────────────────────────────────────────────────

interface DeviceCodeResponse {
  device_code: string
  user_code: string
  verification_uri: string
  expires_in: number
  interval: number
}

export async function requestDeviceCode(): Promise<DeviceCodeResponse> {
  const res = await fetch('https://github.com/login/device/code', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, scope: SCOPES })
  })
  if (!res.ok) throw new Error(`GitHub returned ${res.status}`)
  return res.json() as Promise<DeviceCodeResponse>
}

export function cancelPoll(): void {
  _run++
  if (_poll) { clearTimeout(_poll); _poll = null }
}

export function pollForToken(
  deviceCode: string,
  intervalSecs: number,
  onToken: (token: string) => void,
  onError: (msg: string) => void
): void {
  cancelPoll()
  const run = _run

  let interval = intervalSecs

  const tick = async (): Promise<void> => {
    try {
      const res = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: CLIENT_ID,
          device_code: deviceCode,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
        })
      })
      const data = await res.json() as { access_token?: string; error?: string; error_description?: string }
      if (run !== _run) return
      console.log('[auth] device flow poll:', data.access_token ? 'authorized' : (data.error ?? 'unknown response'))

      if (data.access_token) {
        try {
          storeToken(data.access_token)
        } catch (e) { // e.g. a keyring that is there but locked or not running
          console.error('[auth] could not save the sign-in:', e)
          onError("GitHub accepted the sign-in, but it couldn't be saved on this computer. Check that your system's keyring or keychain is running and unlocked, then try again.")
          return
        }
        onToken(data.access_token)
        return
      } else if (data.error === 'authorization_pending') {
        // keep waiting at the same interval
      } else if (data.error === 'slow_down') {
        // GitHub requires backing off by 5s per spec when this is returned
        interval += 5
      } else if (data.error === 'expired_token') {
        onError('The sign-in code expired. Please try again.')
        return
      } else if (data.error === 'access_denied') {
        onError('Sign-in was cancelled.')
        return
      } else {
        onError(data.error_description ?? 'Authentication failed.')
        return
      }
    } catch (e) {
      if (run !== _run) return
      console.error('[auth] device flow poll failed:', e)
      onError('Network error — check your connection and try again.')
      return
    }
    _poll = setTimeout(tick, interval * 1000)
  }

  _poll = setTimeout(tick, interval * 1000)
}

// ── GitHub API ────────────────────────────────────────────────────────────────

async function ghFetch(path: string, token: string): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  })
}

export async function fetchUser(token: string): Promise<GitHubUser> {
  const res = await ghFetch('/user', token)
  if (res.status === 401) throw new Error('TOKEN_EXPIRED')
  if (!res.ok) throw new Error(`GitHub /user returned ${res.status}`)
  return res.json() as Promise<GitHubUser>
}
