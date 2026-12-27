// One colour per person, the same everywhere: the editor's "Authors" gutter, the History list and the diffs.
// Stable per username (hashed), so a person keeps their colour across sessions and across papers.
export const BLAME_COLORS = ['#4ea1e8', '#e8734e', '#5bc27a', '#b878e8', '#e8c24e', '#4ecfd1', '#e86f9c', '#9aa5b1']
export const blameColor = (login: string): number => Array.from(login).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % BLAME_COLORS.length
export const authorColor = (login: string): string => BLAME_COLORS[blameColor(login)]

// Gutter bar classes (.gp-blame-N), added to the page once.
const CSS = BLAME_COLORS.map((c, i) => `.gp-blame-${i} { border-left: 4px solid ${c}; margin-left: 2px; }`).join(' ') + ' .gp-blame-new { border-left: 4px dashed var(--ca); margin-left: 2px; }'
if (typeof document !== 'undefined' && !document.getElementById('gp-blame-css')) {
  const style = document.createElement('style')
  style.id = 'gp-blame-css'
  style.textContent = CSS
  document.head.appendChild(style)
}
