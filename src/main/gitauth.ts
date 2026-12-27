// How git's requests go out: every clone, fetch and push that signs in uses `remote(token, fullName)`, so nothing in a
// paper's .git/config can send the token anywhere but to that paper's repository on GitHub:
// - url is built from the paper's name; the address in the config is never read (security audit #58);
// - onAuth hands the token out for that very address only (#28); `cancel` makes isomorphic-git stop instead of asking again;
// - corsProxy '' switches off the http.corsProxy setting, which would send the request, token included, to the proxy while
//   onAuth is still shown the github.com address (#43). undefined would mean "look in the config".
import http from 'isomorphic-git/http/node'
import { isFullName } from '../shared/paths.ts'

type GitAuth = { username: string } | { cancel: true }
export interface Remote { http: typeof http; corsProxy: string; url: string; onAuth: (asked: string) => GitAuth }
export function remote(token: string, fullName: string): Remote {
  if (!isFullName(fullName)) throw new Error('BAD_PAPER_NAME')
  const url = `https://github.com/${fullName}.git`
  return { http, corsProxy: '', url, onAuth: (asked) => (asked === url ? { username: token } : { cancel: true }) }
}
