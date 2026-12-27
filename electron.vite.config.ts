import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// The window's Content-Security-Policy (security audit #5): scripts and workers only from the app itself, no eval, no
// plugins, no frames, nothing sent anywhere; pictures also from data:/blob: (figures) and GitHub (avatars). Styles allow
// inline because React and Monaco set them. Added to the built page only: the dev server needs inline scripts and a
// socket for hot reload.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  // no 'self' for pictures: for a page loaded from a file it means every file and network address (security audit #54)
  "img-src data: blob: https://github.com https://avatars.githubusercontent.com",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react(), {
      name: 'csp',
      apply: 'build',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }]
    }],
    // Packages that only a web worker imports (the spell checker's nspell) are invisible to Vite's start-up scan; found
    // late, they make it re-optimise and reload the whole window, which dropped you back to My Papers the first time
    // a paper opened. Listing them here has them ready from the start.
    optimizeDeps: { include: ['nspell'] }
  }
})
