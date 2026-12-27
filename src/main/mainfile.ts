// Which .tex file a paper compiles: the one highlighted in the file list, when it is a complete document sitting at
// the paper's root (it has a \documentclass); a chapter that is only \include'd into the real document can't be
// compiled on its own, so it leaves the current choice alone.

// Only spaces and tabs before the %, not line breaks: with those, a file of blank lines took seconds (security audit #62).
const ROOT_TEX = /^[^/\\]+\.tex$/i

export function isRootDocument(path: string, text: string): boolean {
  return ROOT_TEX.test(path) && /\\documentclass\b/.test(text.replace(/^[^\S\r\n]*%.*$/gm, ''))
}
