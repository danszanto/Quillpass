# Privacy policy

This is the privacy policy of Quillpass, a desktop app by Daniel Szanto. Last changed on 27 December 2026.

**Quillpass collects nothing.** It has no server, no telemetry, no analytics, no crash reports and no ads, and its developer receives no data from it.

## What the app uses, and where it goes

- **Your GitHub sign-in.** You sign in on github.com, and GitHub gives the app a token. The app keeps it on your computer, encrypted where the system offers that (always on Windows and macOS), and sends it only to GitHub.
- **Your GitHub name, picture and repositories, and your co-authors' names and pictures.** The app gets them from GitHub to show them, and to put your name on the changes you save.
- **Your papers and comments.** They are on your computer, and in the GitHub repositories you save them to. Who can see them there is up to you and GitHub: anyone with access to a repository can read its papers, comments and history, including the names in them.
- **Downloads.** When it installs LaTeX or a package, the app contacts GitHub or a LaTeX download server. When you look up a reference by its DOI, it contacts doi.org and the agency that DOI is registered with. The version from GitHub also checks there for updates. Like any website, these services see your internet address.
- **An error log.** It stays on your computer unless you copy it and send it to someone.

GitHub handles your data under [its own privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). If you install Quillpass from the Microsoft Store, Microsoft's privacy statement covers the Store itself.

[SECURITY.md](SECURITY.md) has the details: every address the app connects to and what is sent there.

## Removing your data

- **The sign-in:** sign out in Quillpass (Settings → Account), and revoke its access in [GitHub's settings](https://github.com/settings/applications).
- **Papers on GitHub:** delete the repository, in Quillpass or on GitHub.
- **Papers on your computer:** uninstalling Quillpass leaves them. They are in the folder `Quillpass` in your user folder (Microsoft Store version) or in `%APPDATA%\GitPaper` (version from GitHub). A draft you never published exists only there.

## Questions

Open an [issue](https://github.com/danszanto/Quillpass/issues). Issues are public, so leave out anything private. If this policy changes, the new text will be on this page, and its earlier versions in the page's history.
