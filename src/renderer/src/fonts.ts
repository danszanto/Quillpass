// The two typefaces of the design, shipped inside the app (it works offline, so no CDN): IBM Plex Sans for the interface,
// JetBrains Mono for paths, numbers and the editors. Latin only; anything else falls back to the system font.
import '@fontsource/ibm-plex-sans/latin-300.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import '@fontsource/jetbrains-mono/latin-600.css'
import * as monaco from './monacoApi'

export const EDITOR_FONT = "'JetBrains Mono', Consolas, 'Courier New', monospace"

// Monaco measures its characters when an editor opens; if the font arrives later the cursor and selections would sit
// slightly off, so measure again once it has loaded.
void document.fonts.load("13px 'JetBrains Mono'").then(() => monaco.editor.remeasureFonts()).catch(() => { /* the fallback font is used */ })
