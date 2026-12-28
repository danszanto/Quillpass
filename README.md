# Quillpass

**Write LaTeX papers with your co-authors, through GitHub.**

Quillpass is a desktop app for writing academic papers in LaTeX with other people. Every paper is a private GitHub repository. You write in a full editor with the PDF beside it, comment on passages, and hand the paper back and forth with Save & push and Pull. There is no Quillpass server: your papers live on GitHub and on your own computer.

Quillpass was called GitPaper up to version 0.17.

## What it does

- **Write.** A LaTeX editor (Monaco, the editor of VS Code) with completion for commands, labels and citations, spell and grammar checking, and an outline, search and replace, references, figures, tables, equations and to-dos in the sidebar.
- **See the PDF.** Compile with one key (Ctrl+S). The PDF sits beside the text, and clicking in either one jumps to the same place in the other (SyncTeX).
- **Work in turns.** Save & push sends your changes to GitHub, and Pull brings in your co-authors'. Conflicts are resolved in the app, line by line. Each paper has a status (in revision, submitted …) that everyone sees.
- **Review.** Comment on a passage in the text or the PDF, reply, @mention, and resolve. Comments are stored in the paper's own repository, so they travel with it.
- **Look back.** The history shows every save with its author. You can compare any two versions, as text or as marked-up PDFs, name versions ("Submitted to ICML"), and restore an old one.
- **LaTeX handled.** Quillpass uses MiKTeX or TeX Live if you have one, or installs TinyTeX for you (about 70 MB). Packages a paper needs are installed when it compiles.
- **Start fast.** Templates for a blank paper, an article, IEEE conference and journal papers, and a thesis, plus an example paper with comments and history to try things on.

## Install

On Windows, there are two ways:

- **[Get it from the Microsoft Store](https://apps.microsoft.com/detail/9NK2Q550XVQZ)** (recommended). Microsoft signs it, so Windows shows no warning, and the Store keeps it up to date. A new version can arrive there a few days later than here.
- **Download the installer** from the [latest release](https://github.com/danszanto/Quillpass/releases/latest) and run it. It installs for your user only, with no admin rights needed, and updates itself after that: it checks for a new version and asks before downloading it.

Choose one: the two keep their papers and sign-in separately. To remove either, uninstall Quillpass in Windows' Settings → Apps.

macOS and Linux builds exist but are unsigned previews that haven't been tested on real machines yet.

You need a GitHub account for your own papers. To look around first, choose **Try the example paper without signing in**. Signing in uses GitHub's device sign-in: Quillpass shows a code, and you enter it on github.com.

### "Windows protected your PC"

Windows shows this warning for the downloaded installer because it isn't code-signed: certificates cost money every year, and Quillpass is free. The Microsoft Store version doesn't have this problem. To install anyway, choose **More info → Run anyway**.

You don't have to take the installer on trust. From version 0.19.0, GitHub builds it from the source in this repository and records that. With the [GitHub CLI](https://cli.github.com), this shows which commit yours was built from, and fails if it was built anywhere else:

```sh
gh attestation verify Quillpass-Setup-<version>.exe --repo danszanto/Quillpass
```

## Privacy and security

> **Only open and compile papers from people you trust.** LaTeX is a programming language, so compiling a paper runs its author's code on your computer. Quillpass limits what that code can do and asks before the first compile of a paper others can change, but no LaTeX editor can make a stranger's paper safe.

Quillpass talks only to GitHub, to the LaTeX download mirrors when it installs LaTeX or a package, and to doi.org when you add a reference by its DOI. There is no telemetry. Your GitHub sign-in stays on your computer and is sent only to GitHub. [PRIVACY.md](PRIVACY.md) is the privacy policy, and [SECURITY.md](SECURITY.md) explains exactly what Quillpass can do with your GitHub account, where the sign-in is kept, and how to report a security problem. It also has prompts for checking all of this with an AI agent of your own.

## Build from source

You need [Node.js](https://nodejs.org/) 24 and Git.

```sh
npm ci                 # install the dependencies
npm run dev            # run the app from source, reloading on changes
npm test               # the checks (*.check.mjs); the ones that need LaTeX skip themselves without it
npm run typecheck      # type-check the main process and the window
npm run build:win      # build the Windows installer into release/ (also build:mac, build:linux)
```

The source is TypeScript throughout:

| Folder | What is there |
|---|---|
| `src/main/` | Electron's main process: git (isomorphic-git), GitHub (Octokit), compiling LaTeX, the app's files |
| `src/preload/` | The bridge that gives the window its `window.api` |
| `src/renderer/` | The window: React screens in `src/renderer/src/screens/` |
| `src/shared/` | Logic and types used by both sides, each module with a `*.check.mjs` beside it |
| `scripts/` | `run-checks.mjs` (`npm test`), `make-icons.cjs` (draws the icon), `licenses.mjs` (checks the bundled licences), `build-store.mjs` (the Microsoft Store package) |

## License

Quillpass is released under the [MIT License](LICENSE). It includes open-source software under its own licences, all listed with their texts in [licenses/third-party.txt](licenses/third-party.txt). The fonts' licence is in [licenses/fonts-OFL.txt](licenses/fonts-OFL.txt).

Quillpass was built with the help of AI (Claude, by Anthropic), but it has no AI features of its own.
