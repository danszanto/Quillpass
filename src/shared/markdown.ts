// Text from other people (a comment, a commit message, a name) for one of Monaco's hovers, which are Markdown: every
// punctuation mark is escaped, so it reads exactly as written and can't become a picture, a link or HTML. A picture's
// address can make Windows contact a server as soon as the hover shows (security audit #54).
export const plainText = (text: string): string =>
  text.split(/\r?\n/).map((line) => line.trim().replace(/[!-/:-@[-`{-~]/g, '\\$&')).join('  \n')
