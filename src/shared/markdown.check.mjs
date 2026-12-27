// Run: node --no-warnings src/shared/markdown.check.mjs
import assert from 'node:assert/strict'
import { marked } from 'monaco-editor/base/common/marked/marked.js'
import { plainText } from './markdown.ts'

const html = (t) => marked.parse('**Ann:** ' + plainText(t))
const seen = (t) => html(t).replace(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&').trim()
for (const t of ['![x](file:///.//127.0.0.1/pipe/x.png)', '![x][y]\n\n[y]: file:////h/s', '<img src="file:////h/s/x">', '[a](https://x.example)', '<file:////h/s>', 'https://x.example/a_b', '&#33;[x](y)', '`code` ~~x~~ $(icon)', '\\![x](y)', '# x', '    ![x](y)', '| a |\n|---|\n| b |']) {
  assert.doesNotMatch(html(t), /<(img|a|code|del|h1|table|pre)\b/, t)
  if (!t.includes('\n') && !t.startsWith(' ')) assert.equal(seen(t), 'Ann: ' + t)
}
assert.match(html('one\ntwo'), /one<br>\s*two/)
console.log('markdown.check: ok')
