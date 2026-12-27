// Run: node --no-warnings src/shared/theme.check.mjs
import assert from 'node:assert/strict'
import { contrast, customTokens, DEFAULT_CUSTOM, isDarkBackground, monacoBase, normalizeHex, themeTokens } from './theme.ts'

assert.equal(normalizeHex('#ABC'), '#aabbcc')
assert.equal(normalizeHex('0d1525'), '#0d1525')
assert.equal(normalizeHex('#12345'), null)
assert.equal(normalizeHex('red'), null)

// the designed themes keep their designed values
assert.equal(themeTokens('dark').cb, '#0d1525')
assert.equal(themeTokens('light').ca, '#1c3a6e')
assert.equal(themeTokens('teal').ca, '#00c2a8')

// every theme, designed or made up, must be readable: text on the page, muted text, and text on an accent button
const bgs = ['#0d1525', '#17181c', '#161b22', '#1a1224', '#0f1c17', '#ffffff', '#f4f1ea', '#fffbe6', '#808080', '#000000', '#e0f0ff']
const accents = ['#e8a83a', '#4f9de8', '#00c2a8', '#e86a8a', '#a68af0', '#1c3a6e', '#ffffff', '#000000']
for (const name of ['dark', 'light', 'teal']) {
  const t = themeTokens(name)
  assert.ok(contrast(t.ct, t.cb) >= 7, `${name}: text on page ${contrast(t.ct, t.cb).toFixed(1)}`)
  assert.ok(contrast(t.cm, t.cb) >= 2.5, `${name}: muted on page ${contrast(t.cm, t.cb).toFixed(1)}`)
  assert.ok(contrast(t.pt, t.ca) >= 4, `${name}: text on accent ${contrast(t.pt, t.ca).toFixed(1)}`)
}
for (const bg of bgs) for (const accent of accents) {
  const t = customTokens(bg, accent)
  assert.ok(contrast(t.ct, t.cb) >= 4.5, `custom ${bg}: text ${contrast(t.ct, t.cb).toFixed(1)}`)
  assert.ok(contrast(t.cm, t.cb) >= 2, `custom ${bg}: muted ${contrast(t.cm, t.cb).toFixed(1)}`)
  assert.ok(contrast(t.ct2, t.cb) >= 3.5, `custom ${bg}: secondary ${contrast(t.ct2, t.cb).toFixed(1)}`)
  assert.ok(contrast(t.pt, t.ca) >= 3, `custom ${bg}/${accent}: text on accent ${contrast(t.pt, t.ca).toFixed(1)}`)
  assert.ok(contrast(t.ct, t.sel) >= 3.5, `custom ${bg}/${accent}: text on a selected row ${contrast(t.ct, t.sel).toFixed(1)}`)
}
// the default custom pair reproduces Dark's page, accent and text
const same = customTokens(DEFAULT_CUSTOM.bg, DEFAULT_CUSTOM.accent)
assert.deepEqual([same.cb, same.ca, same.ct], ['#0d1525', '#e8a83a', '#e0e8f0'])
// nonsense falls back to dark rather than producing a broken theme
assert.equal(customTokens('nope', '#fff').cb, '#0d1525')
// the code editor follows the background
assert.equal(monacoBase('light'), 'vs')
assert.equal(monacoBase('teal'), 'vs-dark')
assert.equal(monacoBase('custom', { bg: '#f4f1ea', accent: '#1c3a6e' }), 'vs')
assert.equal(isDarkBackground('#0d1525'), true)
assert.equal(isDarkBackground('#eef0f5'), false)
console.log('theme.check: ok')
