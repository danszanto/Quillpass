// Run: npx electron scripts/make-icons.cjs
// Draws the app icon (a quill in an inkwell on the navy badge) and writes:
//   build/icon.svg        the icon, for 48 px and up (navy disc, amber ring)
//   build/icon-small.svg  for 16–32 px: no ring (it blurs into the drawing there) and the drawing larger
//   build/icon.png        1024 px, from icon.svg (macOS and Linux builds)
//   build/icon.ico        Windows: 256, 128, 64 and 48 from icon.svg; 32, 24 and 16 from icon-small.svg
//   build/appx/*.png      the Microsoft Store package's tiles and taskbar icons
// The feather is generated, not hand-drawn: a curved shaft and a feather outline cut by long, thin, curved splits that
// follow the barbs, with a few fine wisps, so it reads as a used quill and not a leaf. Change the numbers below and
// run this again; Electron (already installed) rasterizes the SVGs, so nothing else is needed.
const fs = require('fs')
const path = require('path')
const NAVY = '#0d1525', AMBER = '#e8a83a'
const OUT = path.join(__dirname, '..', 'build')
const r = (n) => Math.round(n * 10) / 10
const P = (p) => `${r(p[0])},${r(p[1])}`
const add = (...vs) => vs.reduce((a, [v, k]) => [a[0] + v[0] * k, a[1] + v[1] * k], [0, 0])

// ── the quill, upright: tip at y ≈ -236, nib at y ≈ 214 ──
// shaft: a quadratic from the base of the vane (B) to the tip (T), the tip bent to the right
const B = [0, 100], C = [10, -70], T = [34, -236]
const at = (t) => [(1 - t) ** 2 * B[0] + 2 * (1 - t) * t * C[0] + t * t * T[0], (1 - t) ** 2 * B[1] + 2 * (1 - t) * t * C[1] + t * t * T[1]]
const normal = (t) => { // unit normal, pointing to the right of the shaft
  const d = [2 * (1 - t) * (C[0] - B[0]) + 2 * t * (T[0] - C[0]), 2 * (1 - t) * (C[1] - B[1]) + 2 * t * (T[1] - C[1])]
  const l = Math.hypot(d[0], d[1]); return [-d[1] / l, d[0] / l]
}
const tangent = (t) => { const n = normal(t); return [n[1], -n[0]] } // toward the tip

// the vane's outline: widest a third of the way up, the left side (s = -1) wider, a rounded tip
const HALF = { [-1]: 78, [1]: 60 }
const halfWidth = (t, s) => HALF[s] * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.55 * (1 - 0.3 * t) * (t > 0.9 ? 1 - (t - 0.9) * 4 : 1)
const edgeAt = (t, s, k = 1) => add([at(t), 1], [normal(t), s * halfWidth(t, s) * k])
const barbDir = (t, s, deg) => { const a = (deg * Math.PI) / 180; return add([normal(t), s * Math.cos(a)], [tangent(t), Math.sin(a)]) } // outward, leaned to the tip
function outline() {
  const N = 48, pts = []
  for (let i = 0; i <= N; i++) pts.push(edgeAt(0.02 + (0.98 * i) / N, -1))
  for (let i = N; i >= 0; i--) pts.push(edgeAt(0.02 + (0.98 * i) / N, 1))
  return `M${pts.map(P).join(' L')} Z`
}
// splits: [t where it meets the edge, how far in (0–1 of the width), lean in degrees, width at the edge, curl]
const SPLITS = {
  [-1]: [[0.15, 0.80, 52, 9, 1], [0.27, 0.95, 50, 6, -1], [0.33, 0.55, 50, 3, 1], [0.42, 0.90, 48, 8, 1.2], [0.55, 0.85, 46, 7, -1],
    [0.61, 0.45, 46, 3, 1], [0.69, 0.80, 44, 6, 1], [0.81, 0.70, 42, 5, -0.8]],
  [1]: [[0.18, 0.85, 52, 8, -1], [0.31, 0.92, 50, 7, 1], [0.38, 0.50, 50, 3, -1], [0.47, 0.88, 48, 7, 1], [0.60, 0.80, 46, 6, -1.2],
    [0.72, 0.75, 44, 5, 1], [0.84, 0.65, 42, 4, -0.8]]
}
function split(s, [t, depth, deg, w, curl]) {
  const O = edgeAt(t, s, 1.06)                                 // just outside the edge
  const dir = barbDir(t, s, deg), perp = [dir[1] * s, -dir[0] * s]
  const len = (halfWidth(t, s) * depth) / Math.cos((deg * Math.PI) / 180)
  const I = add([O, 1], [dir, -len])                           // the inner end, toward the shaft and the base
  const mid = add([O, 1], [dir, -len * 0.5], [perp, curl * len * 0.08])
  const a = add([O, 1], [perp, w]), b = add([O, 1], [perp, -w])
  return `M${P(a)} Q${P(add([mid, 1], [perp, w * 0.45]))} ${P(I)} Q${P(add([mid, 1], [perp, -w * 0.45]))} ${P(b)} Z`
}
// wisps: thin points sticking out past the edge just above some splits: [t, lean in degrees, length]
const WISPS = { [-1]: [[0.16, 50, 22], [0.43, 48, 18], [0.56, 46, 14], [0.70, 44, 12]], [1]: [[0.19, 50, 18], [0.48, 48, 16], [0.61, 46, 12]] }
function wisp(s, [t, deg, len]) {
  const root = edgeAt(t + 0.012, s, 0.96), dir = barbDir(t, s, deg + 8), perp = [dir[1] * s, -dir[0] * s]
  const tip = add([root, 1], [dir, len], [perp, 3])
  return `M${P(add([root, 1], [perp, 3.5]))} Q${P(add([root, 1], [dir, len * 0.6], [perp, 2.5]))} ${P(tip)} Q${P(add([root, 1], [dir, len * 0.5], [perp, -1]))} ${P(add([root, 1], [perp, -3.5]))} Z`
}
const sides = (f) => [...f(-1), ...f(1)]
// f = the feather's colour, g = the gaps' (the background's)
const quill = (f, g) => [
  `<path fill="${f}" d="${outline()}"/>`,
  ...sides((s) => WISPS[s].map((w) => `<path fill="${f}" d="${wisp(s, w)}"/>`)),
  ...sides((s) => SPLITS[s].map((c) => `<path fill="${g}" d="${split(s, c)}"/>`)),
  `<path fill="none" stroke="${g}" stroke-width="5" stroke-linecap="round" d="M2,104 Q${C[0]},${C[1]} ${T[0] - 4},${T[1] + 26}"/>`,
  `<path fill="${f}" d="M-7,96 L9,96 L5,182 L1,214 L-1,214 L-5,182 Z"/>`
].join('\n    ')

// ── the icon: the quill dipped in an inkwell (the nib inside the well, the shaft through its neck) ──
const inkwell = (f, g) => `
  <g transform="translate(281 245) rotate(32) scale(0.8)">
    ${quill(f, g)}
  </g>
  <path fill="${f}" d="M164,362 L164,340 Q164,330 174,330 L238,330 Q248,330 248,340 L248,362 Z"/>
  <path fill="${f}" d="M124,428 Q124,366 172,362 L240,362 Q288,366 288,428 Q288,442 274,442 L138,442 Q124,442 124,428 Z"/>
  <path fill="none" stroke="${g}" stroke-width="8" stroke-linecap="round" d="M150,398 L262,398"/>`
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}\n</svg>\n`
const ICON = svg(`
  <circle cx="256" cy="256" r="244" fill="${NAVY}" stroke="${AMBER}" stroke-width="16"/>${inkwell(AMBER, NAVY)}`)
const SMALL = svg(`
  <circle cx="256" cy="256" r="256" fill="${NAVY}"/>
  <g transform="translate(256 256) scale(1.12) translate(-246 -262)">${inkwell(AMBER, NAVY)}
  </g>`)

// The Store's wide tile: the icon in the middle, on the navy the tiles have (backgroundColor in build-store.mjs)
const WIDE = svg(inkwell(AMBER, NAVY)).replace('0 0 512 512', '-273 0 1058 512')

// A .ico of PNG images (Windows Vista and later read PNG entries at every size).
function ico(pngs) { // [[size, Buffer]]
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4)
  let offset = head.length
  pngs.forEach(([size, png], i) => {
    const e = 6 + 16 * i
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1)
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(offset, e + 12)
    offset += png.length
  })
  return Buffer.concat([head, ...pngs.map(([, png]) => png)])
}

const { app, BrowserWindow } = require('electron')
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  fs.writeFileSync(path.join(OUT, 'icon.svg'), ICON)
  fs.writeFileSync(path.join(OUT, 'icon-small.svg'), SMALL)
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  await win.loadURL('data:text/html,<body></body>')
  const raster = async (text, size, height = size) => Buffer.from(await win.webContents.executeJavaScript(`new Promise((ok, no) => {
    const img = new Image(); img.onerror = no
    img.onload = () => { const c = document.createElement('canvas'); c.width = ${size}; c.height = ${height}; c.getContext('2d').drawImage(img, 0, 0, ${size}, ${height}); ok(c.toDataURL('image/png').split(',')[1]) }
    img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(text).toString('base64'))}
  })`), 'base64')
  fs.writeFileSync(path.join(OUT, 'icon.png'), await raster(ICON, 1024))
  const sizes = [[256, ICON], [128, ICON], [64, ICON], [48, ICON], [32, SMALL], [24, SMALL], [16, SMALL]]
  const pngs = []
  for (const [size, text] of sizes) pngs.push([size, await raster(text, size)])
  fs.writeFileSync(path.join(OUT, 'icon.ico'), ico(pngs))
  // Windows picks among these by name: scale-200 for sharp screens, targetsize for the taskbar and Start, unplated = no tile behind it
  const appx = path.join(OUT, 'appx'); fs.mkdirSync(appx, { recursive: true })
  const put = async (name, ...args) => fs.writeFileSync(path.join(appx, name + '.png'), await raster(...args))
  for (const [name, size] of [['StoreLogo', 50], ['Square44x44Logo', 44], ['Square150x150Logo', 150]]) {
    await put(name, ICON, size); await put(name + '.scale-200', ICON, size * 2)
  }
  await put('Wide310x150Logo', WIDE, 310, 150); await put('Wide310x150Logo.scale-200', WIDE, 620, 300)
  for (const [size, text] of sizes.filter(([s]) => s <= 48 || s === 256)) for (const kind of ['', '_altform-unplated']) await put(`Square44x44Logo.targetsize-${size}${kind}`, text, size)
  console.log('wrote build/icon.svg, icon-small.svg, icon.png (1024), icon.ico (' + sizes.map(([s]) => s).join(', ') + '), appx/')
  app.quit()
})
