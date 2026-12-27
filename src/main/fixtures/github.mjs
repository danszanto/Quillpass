// A stand-in for GitHub in the checks: git's own http-backend on this computer, reached through the app's own options with
// the address swapped at the last moment. null if git isn't installed.
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import http from 'isomorphic-git/http/node'
import { remote } from '../gitauth.ts'

export async function fakeGitHub(repo = 'p') {
  try { execFileSync('git', ['http-backend'], { env: { ...process.env, REQUEST_METHOD: 'GET', PATH_TRANSLATED: '/none' }, stdio: 'ignore' }) } catch (e) { if (e.code === 'ENOENT') return null }
  const root = mkdtempSync(join(tmpdir(), 'gp-server-')), bare = join(root, 'ann', `${repo}.git`)
  const sh = (...a) => execFileSync('git', a, { cwd: bare, encoding: 'utf8' }).trim()
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]); sh('config', 'http.receivepack', 'true')
  const server = createServer((q, r) => {
    const u = new URL(q.url, 'http://x')
    const p = spawn('git', ['http-backend'], { env: { ...process.env, GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: '1', PATH_INFO: u.pathname, QUERY_STRING: u.search.slice(1), REQUEST_METHOD: q.method, CONTENT_TYPE: q.headers['content-type'] ?? '', GIT_PROTOCOL: q.headers['git-protocol'] ?? '' } })
    q.pipe(p.stdin); p.stdin.on('error', () => {})
    const out = []
    p.stdout.on('data', (d) => out.push(d)).on('end', () => {
      const all = Buffer.concat(out), end = all.indexOf('\r\n\r\n')
      for (const line of all.subarray(0, end).toString().split('\r\n')) { const [k, w] = line.split(': '); if (k === 'Status') r.statusCode = parseInt(w); else r.setHeader(k, w) }
      r.end(all.subarray(end + 4))
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const net = { ...remote('token', `ann/${repo}`), http: { request: (o) => http.request({ ...o, url: o.url.replace('https://github.com', `http://127.0.0.1:${server.address().port}`) }) } }
  return { sh, net, close: () => server.close() }
}
