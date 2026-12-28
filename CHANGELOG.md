# Changelog

What's new in each Quillpass release (GitPaper up to 0.17), in plain terms.

## 0.20.0 — 2026-12-27

### New
- **You can try Quillpass without a GitHub account.** "Try the example paper without signing in", on the sign-in screen, opens the example paper: write in it, compile it, comment, and look through its history. It stays on your computer, and what you save or comment there is by "You". Your own papers still need GitHub.

### Changed
- **The example paper also works without a connection.** Saving, commenting and naming a version in it no longer need GitHub to answer.

## 0.19.0 — 2026-12-27

### New
- **On Linux without a keyring, Quillpass says that your sign-in isn't protected.** Without one (such as GNOME Keyring or KWallet), the saved sign-in can't be properly encrypted. The sign-in screen and Settings → Account now say so, and what to do about it. Nothing changes on Windows and macOS.

### Changed
- **Installers are now built on GitHub, from the public source,** and you can check which commit one was built from (the README says how). Updates now come from the public Quillpass repository. This version still arrives the old way, and nothing changes in how you update.

### Fixed
- **Signing in on Linux without a keyring failed with "Network error",** although the network was fine. It now works, with the warning above. If a sign-in can't be saved for another reason, such as a locked keyring, Quillpass says that instead.

## 0.18.0 — 2026-12-27

### New
- **Keyboard shortcuts can be changed, in Settings → Keyboard shortcuts.** The list has every shortcut of Quillpass's own: Compile (Ctrl+S), posting a comment, reply or edit (Ctrl+Enter) and inserting an equation from its dialog (Ctrl+Enter), plus editor commands that had no key until now and can be given one: add a comment, insert or modify an equation, New figure, New table, and inserting a figure or equation reference. Click a shortcut and press the keys you want; Backspace turns it off and Escape keeps it as it was. A key that something else in the same place already uses (another shortcut, or one of the editor's own like Ctrl+F for Find) is pointed out, a plain letter is refused (it would fire while you type), and each changed shortcut can be reset, or all of them at once. The hints that name a key ("Ctrl+S to compile") follow your choice.
- **The sign-in screen says what you are giving Quillpass, before GitHub asks.** Above "Sign in with GitHub", in three short points: read and write access to your repositories (each paper is one; deleting a repository only happens when you choose "Delete GitHub repo…"); that nothing goes anywhere else (no Quillpass server, no tracking, the sign-in stays on your computer and is only sent to GitHub, and the only other places Quillpass contacts are the LaTeX download mirrors and doi.org); and a link to GitHub's settings, where you can take the access back at any time.
- **Quillpass asks before it first compiles a paper others can change.** LaTeX can read files on your computer, and on Windows a harmful paper could send them to someone while it compiles, so Quillpass asks once per paper whether you trust the people who can edit it. A paper you make here isn't asked about until changes come in from GitHub; one you download, or make from a custom template, is asked about right away. That includes your own papers, so expect the question once for each paper you already have. Until you answer, thumbnails and the Diff tab's PDFs of that paper aren't built either.

### Changed
- **The README and the dialog for adding an existing repository now say to use only papers from people you trust,** since compiling a paper runs its LaTeX on your computer.
- **Quillpass is open-source software under the MIT license,** and it now ships the licences of the open-source software it includes: `licenses/third-party.txt` in the install folder lists every bundled package and its licence text, next to the fonts' licence.
- **GitPaper is now called Quillpass.** Other companies already use the name GitPaper. The window, the welcome, sign-in, Settings, the update card, messages and the installer (`Quillpass-Setup-<version>.exe`) all say Quillpass. Nothing else changes: your sign-in, settings, papers, local drafts and the LaTeX that was installed for you stay where they were and are picked up as before, updates keep coming the same way, and papers on GitHub are untouched (collaborators still on GitPaper can keep working on the same papers; see the note below).
- **Signing in asks GitHub for less.** Quillpass no longer asks for access to your profile ("update all user data" on GitHub's sign-in screen): it never used it, since your name and username are public anyway and it never reads your e-mail address. It still asks for your repositories (each paper is one) and for deleting repositories (for "Delete GitHub repo…"). If you are already signed in, nothing changes until you sign out and in again.
- **A new icon: a quill in an inkwell,** amber on the navy badge, in place of the "GP" letters. At the small sizes Windows uses in the taskbar and the title bar, the ring is left off and the drawing is larger, so the quill and the well still read.
- **Papers always compile with restricted shell escape.** Since a paper is shared, it can no longer run programs through LaTeX's `\write18`, even if you have switched full shell escape on in your TeX installation: only TeX's short list of safe helpers runs (such as `bibtex`, and `repstopdf` for EPS figures). A paper also can't write files outside its build folder. A paper that needs full shell escape (for example `minted`) won't compile in Quillpass.
- **Links open only if they are web or mail links** (`https:`, `http:`, `mailto:`). A link to a file or to another program, for example in a paper's text, is not opened.
- **Deleting a GitHub repository asks once more,** in a dialog of its own, after you type the repository's name. So do inviting someone, and adding an existing repository as a paper.
- **Clearer wording in four places.** Publish lists the people it is about to invite. Invite says they can read and edit the whole paper. Adding an existing repository says what it needs and what it changes there (it used to promise a "view only" state and a "Request access" button that don't exist). The update card says a downloaded update also installs when you close Quillpass.

### Fixed
- **Named versions now reach your co-authors.** A version named by one person never showed up for the others: neither downloading a paper nor pulling brought it along.
- **Security: pulling or downloading a paper could write a file anywhere on your computer,** on a Mac, or on Windows with Developer Mode, if a co-author had committed a symbolic link and a file whose names differ only in upper and lower case. Quillpass no longer creates links from a paper at all, which also stops a link from making Windows contact someone else's server.
- **Security: hovering over a comment's marker or an author's bar could make Windows contact a server a co-author had chosen,** through a picture address hidden in a comment or a commit message. Comments and commit messages now show as plain text there, and the window can no longer load pictures from file or network addresses.
- **Security: other users of a shared Windows computer could add programs to Quillpass's TinyTeX folder** when it is in `C:\ProgramData` (it is there if your user name has a space or an accent in it). The folder is now closed to them, and one that belongs to someone else isn't used. The first check of an installed TinyTeX takes a few seconds, once.
- **Publishing a paper started under another GitHub account no longer leaves an empty repository in the wrong one.** Quillpass says which account to sign in with instead.
- **Security: a reference added by its DOI could bring LaTeX commands into your paper,** which ran the next time you compiled it. Quillpass now writes the reference itself, from the record's fields, and refuses a record with commands it doesn't know to be harmless. Commands are taken in titles only. BibTeX you paste is added as before.
- **Removing a named version no longer deletes a tag of the same name that you made yourself** (`gp/…`).
- **Publishing a paper can be tried again if the connection fails halfway.** Before, the new repository could stay behind, empty, and its name counted as taken.
- **On a Mac, opening the window again after closing it no longer fails.**
- **On some system languages (German, Swedish and others), Quillpass still asked Google for a spelling dictionary** it never used. It no longer does.
- **A file with tens of thousands of blank lines could freeze the app** when opened.
- **Security: with MiKTeX, a paper could write files to any folder when you compiled it,** through options on its first line. TinyTeX was not affected.
- **Security: restoring an old version could write to another drive** if the old version held a folder named like one. Your GitHub sign-in also no longer follows a proxy named in a paper's git settings.
- **Cancelling a sign-in always cancels it.** If Quillpass was just checking with GitHub, approving the code later could still sign you in.
- **Security: a shared paper could reach files outside its folder through symbolic links.** On macOS and Linux (and on Windows with Developer Mode), a co-author could commit a link pointing elsewhere on your computer. Quillpass would then follow it: opening, compiling or restoring a version could read or overwrite the file it pointed to. Links in a paper are now never followed or listed, and every file the app reads or writes is checked to be inside the paper. Found by the security audit before the source goes public.
- **Security: on Windows, a shared paper could run a program on your computer when you compiled it.** LaTeX may start a few helper programs, and Windows looked for them in the paper's folder first, so a co-author could add a file named like one of them (`bibtex.bat`, for example) and it ran. This affects GitPaper 0.17 and older. Programs in a paper are no longer copied to where LaTeX runs, and Windows no longer looks for them there. A paper also can't replace LaTeX itself with its own format file. (On Windows, a listing that reads a `.bat` or `.cmd` file from the paper no longer finds it.)
- **Security: pulling into a conflict could write files outside the paper** through a symbolic link a co-author had put in it. Quillpass now leaves such a paper unchanged and names the links.
- **Security: the app's window could ask for files outside a paper,** and for actions on any repository the sign-in can reach. The main process now checks every path and paper name it gets from the window, changes a repository on GitHub only if it is a paper, and gives your sign-in to github.com only.
- **Signing out now says the sign-in stays valid at GitHub until you revoke it there,** with a link to the page. The sign-in screen now says the access covers every repository your account can reach, your organizations' included.
- **Security: Quillpass now runs on a supported version of Electron** (45, with the Chromium of late 2026) instead of one that no longer received security fixes, and its window is locked down further: it runs in Electron's sandbox, and it may only load the app's own scripts and send nothing anywhere, so even text that somehow got into the page as code couldn't fetch or run anything.
- **Security: LaTeX packages are only installed if TeX Live's signature on them checks out.** Packages Quillpass installs for a paper came over HTTPS but were never checked against TeX Live's signature, because the TinyTeX it installs has no way to check one on Windows or a Mac. Quillpass now checks it itself, with TeX Live's key built in, and installs nothing from a package list that doesn't verify. If that ever happens (usually while a mirror is updating), the compile says so and you can try again later.
- **A history bar entry could lose its coloured top line.** After you selected an entry and then another, the line in its author's colour along its top disappeared (one entry at a time, never the ones you hadn't clicked). It now stays.

### Notes
- **Papers move to Quillpass's names the next time you Save & push them.** A paper keeps some files of the app's own next to your LaTeX: its review comments were in a `.gitpaper` folder, its status in `.gitpaper.json`, its named versions were tags starting `gp/`, and it was found through the `gitpaper` topic on GitHub. These are now `.quillpass`, `.quillpass.json`, `qp/` and the `quillpass` topic. Quillpass reads both the old and the new names, so every paper opens as before, with its comments, status and versions. The first Save & push of a paper moves its comments and status file in that commit, moves its versions and adds the new topic. Nothing in the paper's text changes. **Collaborators still on GitPaper (0.17 or older) should update:** after the move, GitPaper no longer shows the paper's comments, status or named versions, though it still lists the paper (papers keep the old topic too) and anything it adds is picked up and moved by Quillpass.

## 0.17.0 — 2026-11-30

### New
- **An Equations tab.** It lists every displayed equation in the paper, file by file, with a thumbnail of the equation itself, its `\label` (each one, for an `align` with a label per line) and whether it is numbered. It finds every display-math form, not only `\begin{equation}`: `multline`, `align`, `alignat`, `flalign`, `gather`, `eqnarray`, IEEE's `IEEEeqnarray`, breqn's `dmath`, each with its `*` form, and `\[ … \]`, `$$ … $$` and `displaymath`. A `subequations` group is one entry. **Ref** puts `Eq.~\eqref{…}` at the cursor; right-click has a reference for each label, **Go to** and **Copy LaTeX**. The thumbnails are compiled with your main file's preamble, so your own macros work, all of them in one compile that is reused until an equation or the preamble changes.
- **A To-dos tab.** One list of what's left to do in the paper, gathered from places that already exist: the unchecked `- [ ]` items in `notes.md`, the `% TODO:` and `% FIXME:` comments (and `\todo{…}` notes) in the `.tex` files, and the review comments nobody has resolved. Click a row to go there. Nothing new is stored: tick an item off in `notes.md`, or delete the comment, and it's gone from the list.
- **Set the main file.** Right-click a document at the top of the paper (a `.tex` file with `\documentclass`) → **Set as main file**. It gets a yellow star, and it is what compiles, whichever file you open, so a paper with two versions (say `main.tex` and `main-ieee.tex`) no longer switches between them depending on which one you opened last. **Unset main file** goes back to that behaviour, where a hollow star shows the document being compiled. The choice is kept on this computer only, so it doesn't make a commit or change what your co-authors see; a rename moves the star with the file, and if the file is deleted or gone after a pull, the main file goes back to `main.tex`.
- **Merged cells in New figure.** In the picture cells under the layout grid, **⇹** merges a cell with the one to its right into one wider cell, and **Split** undoes it. For example, 2 × 2 with the bottom two merged gives two pictures side by side over a third as wide as both. The merged cell is as wide as its columns plus the gap between them (0.98 of the line for two 0.48 cells), in all three styles (`\subfloat`, `subfigure` and plain `minipage`).
- **An Article template** for new papers: a one-column `article` with real content (abstract, sections, an equation, a `booktabs` table, a figure with two sub-figures, cross-references and `natbib` citations), next to Blank, IEEE Conference, IEEE Journal and Thesis.
- **New papers start with a `notes.md`** with a short to-do checklist, as a place for paper-wide notes; its unchecked items show in the To-dos tab. It's in the paper, so co-authors see it too. The example paper has one.

### Changed
- **The file list shows its levels more clearly.** A folder's files are indented under the folder's icon (16 pixels a level, where before they started to the left of the folder's name and looked like its neighbours), a thin line runs down each open folder's contents (a little stronger for the folder holding the open file), folders have a folder icon and a bolder name without the trailing `/`, files have a page icon tinted by kind (`.tex`, `.bib`, pictures, PDFs), and there is a little space between top-level folders.

### Fixed
- **A table's column spec was spell-checked.** In `\begin{tabular}{lcc}`, "lcc" was underlined as a possible misspelling (and counted as a word). The column spec is now skipped, as are the other code-like arguments of tables and boxes: `tabular*`'s width, `tabulary`, `longtable`, a `minipage`'s or `wrapfigure`'s width, and the span and spec of `\multicolumn{2}{lr}{…}` and `\multirow{3}{*}{…}`. The text in the cells is still checked.

## 0.16.0 — 2026-11-29

### New
- **A Tables tab.** It lists the paper's tables, by caption, with their `\label`: table files (a `.tex` file holding only a table, previewed on their own) with a thumbnail and where each is `\input`, then the tables written inline in a section, with the file and line they are on. **Ref** puts `Table~\ref{…}` at the cursor, **Insert** puts `\input{…}` for a table file, **+ New table** opens the table picker, and right-click has the same plus **Go to** and, for a table file, **Delete…**.
- **Thumbnails for figure files.** In the Figures tab, a figure file (like `multifig.tex`) now shows the figure itself, cropped from its own preview, instead of a dashed "figure" box. A thumbnail is made the first time the figure scrolls into view (about a second, one figure at a time) and is reused until the figure, the pictures it includes or the main file change; if the figure doesn't compile, the box says "no preview" and hovering it says why.
- **Delete from the Figures tab.** Right-click a figure file or a picture → **Delete…**. It asks first, and the question names every line that still uses the file (`\input in main.tex:7`, `\includegraphics in figures/multifig.tex:3` …), since those lines would no longer compile. As with the file list's Delete, it leaves GitHub at the next Save & push and stays in the paper history.
- **The left sidebar can be resized.** Drag its right edge, like the preview's and the comments' handles; it keeps between 220 and 560 pixels, remembers its width, and a double-click puts it back to the usual width. It doesn't fold away, since Save & push lives in it.

### Changed
- **The sidebar's panels are an icon strip down its left side,** instead of a row of tabs along the top that had run out of room: Files, Outline, Search, Refs, Figures and Tables, each with an icon and its name, the open one highlighted. The arrow keys move between them. The sidebar is a little wider by default to make room for the strip, so the panels keep their width.
- **New figure and New table show the layout you chose.** The cells of the chosen rows × columns are filled, with a thicker outline; while you move over the grid, the layout under the mouse is only outlined, on top of it, and the size above the grid reads "2 × 2 → 3 × 3" (the chosen one first). Before, moving the mouse replaced what was chosen, so you couldn't tell what you had picked.

## 0.15.0 — 2026-11-28

### Changed
- **New figure follows IEEE's recommendation for sub-figures.** With sub-captions, it now writes each picture as `\subfloat[(a) sub-caption \label{…}]{…}` (the `subfig` package) instead of `subcaption`'s `subfigure` environment, and if the paper loads neither package it adds IEEE's recommended `\usepackage[caption=false,font=footnotesize]{subfig}`, which keeps IEEEtran's own caption style (no "caption: Unknown document class" warning). A paper that already loads `subcaption` keeps getting `subfigure` environments, since the two packages clash. New IEEE papers (conference and journal, and their worked examples) start with `subfig` loaded; in IEEE's own template that is the line IEEE ships commented out, now switched on. **Ref** and the Figures tab understand `\subfloat`: a picture's reference is its sub-figure's label, the figure's is its own.

### Fixed
- **Missing LaTeX packages could no longer be installed.** When TeX Live moves on, the managed TinyTeX's package manager (tlmgr) refuses to install anything until it has updated itself, so every automatic package install failed, with a message that showed only the end of tlmgr's output ("…not verified: pubkey missing") instead of the reason. GitPaper now updates the package manager when it asks for that (on Windows, finishing the update the way TeX Live's own launcher does) and tries again; when an install still fails, the message says why.

## 0.14.0 — 2026-11-28

### New
- **New table, from a template.** Right-click in a `.tex` file → **New table…** opens a picker like Word's Insert table: sweep over a grid to choose rows × columns, give it a name (its label becomes `tab:<name>`) and a caption, and choose a header row, clean `booktabs` rules (`\toprule`, `\midrule`, `\bottomrule`; otherwise `\hline`) and whether it spans both columns (`table*`). It goes in at your cursor, or into a file of its own, `tables/<name>.tex`, with `\input` for it at the cursor. A table file is previewed on its own like a figure file ("Table preview"). If the rules need `booktabs` and the main file doesn't load it, the `\usepackage` line is added for you (into the editor when the main file is the one open, so it can be undone).
- **Right-click a file tab** for **Close**, **Close all except <that file>** and **Close all**.

### Fixed
- **Adding a package to the main file while it was open could be lost.** New figure added `\usepackage{subcaption}` to the main file on disk even when that file was open in the editor, where the next automatic save would overwrite it. It now goes into the editor in that case.
- **A section with a figure in it compiled on its own.** Since 0.13.0, a section file that contained an inline `figure` (like `sections/sources.tex`) was taken for a figure file, so opening it previewed it alone with the main file's preamble, and its references and citations to the rest of the paper came up undefined. Only a file that holds nothing but a figure environment (and comments) is a figure file now; a section with text compiles the whole paper again, from the main file.

## 0.13.0 — 2026-11-28

### New
- **Figure files, previewed on their own.** A figure can live in a `.tex` file of its own, holding just the `figure` environment (its pictures, sub-figures, captions and `\label`), brought into the paper with `\input`. GitPaper recognises such a file by itself. Open one and the preview shows that figure alone, compiled with your paper's own preamble (class, column width and packages), so it looks exactly as it will in the paper; Ctrl + S previews it again after a change, in about a second. The paper's own PDF is left as it was, and nothing extra is written into the paper.
- **Figures and Pictures in the Figures tab.** The tab now lists **Figures** (the figure files, with their label, where each is `\input`, **Ref** for `Figure~\ref{…}` and **Insert** for `\input{…}` at the cursor) above **Pictures** (the image files, now also saying which figure file uses each).
- **New figure, from a template.** **+ New figure** in the Figures tab (or right-click → **New figure…** in the editor) opens a picker: sweep over a grid to choose rows × columns (1 × 1 is a single picture, 2 × 2 a grid of four), give it a name and a caption, choose whether it spans both columns of a two-column page (`figure*`) and whether each picture gets its own sub-caption (a), (b) … with its own label, and pick a picture for each cell or leave a placeholder. GitPaper writes `figures/<name>.tex` with the widths worked out, adds `\usepackage{subcaption}` to the main file if sub-captions need it and it isn't there, can put `\input` for it at your cursor, and opens it with its own preview.
- **Insert figure and equation references.** Right-click in a `.tex` file → **Insert figure reference** puts `Figure~\ref{}` at the cursor and lists only the labels of figures to choose from; **Insert equation reference** does the same with `Equation~\eqref{}` and equation labels. What a label belongs to is read from where it is (inside a figure, an equation or `align`, a table, after a heading), so it works whatever your labels are called.
- **Ref in the Figures tab.** Each figure has a **Ref** button (and a right-click item) that puts `Figure~\ref{its label}` at the cursor. It is greyed out, with the reason, for an image that isn't in a figure yet or whose figure has no `\label`.
- **Replace an image with the one on the clipboard.** Right-click a PNG or JPEG in the file list or the Figures tab → **Replace with clipboard image** (offered when the clipboard holds an image), or **Replace** in the image viewer. After asking, it overwrites the file under the same name, in the same format, so every `\includegraphics` and `\ref` of it stays as it is; the old picture stays in the paper history. (A PDF figure can't be replaced with a picture.)

### Changed
- **Package warnings with no line now go somewhere.** A warning a package gives while it loads, such as "caption: Unknown document class (or package), standard defaults will be used", has no line number; clicking it now goes to the `\usepackage` that loads the package (it also finds one package loaded by another: `\usepackage{subcaption}` is what loads `caption`).
- The image viewer's buttons are shorter (**Replace**, **Copy LaTeX**), so the file name stays visible.

## 0.12.0 — 2026-11-28

### New
- **Pictures open as pictures.** Opening a PNG, JPEG, GIF, WebP or BMP file shows the image in place of the text editor, on a checkerboard so transparent parts show, with its size in pixels and its file size; **Fit** shrinks a large one to the pane and **100%** shows it at its own size. A PDF figure shows its first page. **Copy figure LaTeX** copies a ready `\begin{figure} … \includegraphics{…}` block for it, to paste into a `.tex` file. Other files that aren't text (fonts, archives, Word files …, or anything whose content turns out to be binary) show a short note instead of an editor.
- **A Figures tab** in the left sidebar, next to Refs. It lists every image the paper can include (PNG, JPEG, PDF), from any folder, each with a thumbnail, its folder and size, and how often the text includes it (**used ×2**, which jumps to the first place, or **unused**); it also names any `\includegraphics` of a file that isn't in the paper. Click a thumbnail to see it larger right there, so the `.tex` file you are writing stays open. **Insert** puts a `\begin{figure} … \includegraphics{…}` block at your cursor, on lines of its own. Right-click a figure for Insert at cursor, Open in viewer, Copy figure LaTeX and Go to each place it is used; a search box filters by name.
- **Insert as figure in the file list.** Right-click an image → **Insert as figure** does the same, without leaving the `.tex` file you have open.

### Fixed
- **Opening an image could damage it.** An image or other binary file used to open as garbled text in the editor, and typing in it saved that text over the file. Such files are now never opened as text.

## 0.11.0 — 2026-11-28

### New
- **File tabs.** A thin bar above the editor and the preview has a tab for each file you have opened in the paper, so you can flip between the ones you are working on. A file gets a tab only when you open it (from the file list, or by jumping to it from Search, Outline, Refs or Problems), never just because it is in the paper. Close one with its ×, or a middle-click. Each paper remembers its tabs and which one was showing. Renaming a file keeps its tab under the new name; deleting it removes the tab and shows the tab next to it.
- **Paste an image into a folder.** Copy an image (a screenshot, or an image copied in another app), then in the file list highlight a folder and press Ctrl + V, or right-click → **Paste image**. A free name is suggested (`pasted-image.png`, `pasted-image-2.png` …) in the name box, where you can change it before pressing Enter; it is saved as a PNG. (Pasting into the editor still saves the image under `figures/` and inserts it as a figure.)

### Changed
- **A new example paper.** New installations (and **Settings → Papers and sync → Add the example paper**) now get "The Transmission Line Eel: *Electrophorus* as a Biological Transmission Line Pulse Generator" instead of "Counting Crabs". It is a joke paper about using an electric eel as an ESD test instrument, built on real eel measurements and real citations, and it says so in a footnote and in an AI disclaimer at its end. It is written as a collaboration between Daniel Szanto, who made GitPaper, and Claude: Daniel starts, reviews and submits it, and Claude writes the text and answers the review. Daniel's avatar is his real GitHub picture and opens his profile; Claude's is drawn. It shows the same things as before over three weeks: a rename, a branch and its merge, review comments with replies (one resolved, one edited, one that mentions you), two named versions, a status change, a figure, citations and a few unsaved edits. An example paper you already have is not changed.
- **Back buttons with a proper icon.** "My Papers" in the editor, "Back" in Settings and "Back to papers" on the editor's error screen show a drawn chevron instead of a "←" text arrow.

## 0.10.0 — 2026-11-25

### New
- **A grammar check.** It underlines a few common slips in your text: a word written twice ("the the"), "a" / "an" ("a example"), a sentence that starts with a small letter, a missing space after a comma or a stray space before one, "could of" (could have), "more then" (more than) and ",,". Right-click → **Grammar suggestions…**, or Ctrl + ., offers the fix. It runs entirely on your computer; your text is not sent anywhere. It is deliberately cautious (it says nothing where it can't be sure, such as after maths, a citation or an abbreviation like "e.g."), and it is not a full grammar checker. Switch it off in **Settings → Writing**.
- **Remove a reference from the Refs tab.** Right-click an entry → **Remove…** deletes it from its `.bib` file, after asking; if it is still cited, it says how many times (those citations will show as [?]). The same menu has **Go to entry** and **Cite at cursor**.

### Changed
- **People show by their GitHub display name** ("Daniel Szanto") instead of their username ("danszanto") in comments, the collaborator avatars and ping, Recent activity, History, Diff, the Authors colouring and the pull banner. Hover a name or avatar for the username. Someone with no display name on GitHub still shows by username. Nothing stored in the paper changes: comments and @mentions still record usernames, and typing "@Dan" now also suggests @danszanto.
- **Click a profile picture to open that person's GitHub page** in your browser: the avatars at the top of the editor, in comments, History, Recent activity and on paper cards. (The example paper's made-up people have none.)
- **Spelling corrections on right-click.** Right-click a word with the blue squiggle → **Spelling suggestions…** (at the top of the menu) shows the corrections and "Add to the dictionary" right at the word. They were only on the lightbulb, or Ctrl + . with the cursor on the word, which still work.

### Fixed
- **Deleting a comment in a narrow comments panel.** The Delete / Keep / Resolve buttons were cut off at the panel's left edge; they now wrap onto the next line.

## 0.9.0 — 2026-11-23

### New
- **Insert and modify equations.** Right-click in a `.tex` file → **Insert equation…** opens a small window: type the LaTeX and see the equation drawn as you type, or click buttons for the common pieces (fraction, power, index, root, sum, integral, limit, brackets, a matrix, Greek letters, relations, bold / upright / text). **✓** (or Ctrl + Enter) puts it in: as `$…$` inside a sentence, or as a numbered `equation` on lines of its own (the default on an empty line; a tick box switches). Right-click an existing equation (`$…$`, `\(…\)`, `\[…\]`, `$$…$$`, or an `equation`, `align`, `gather`, `multline` environment, starred or not) → **Modify equation…** reopens it; only the maths inside changes, its delimiters and layout stay. The preview is drawn by KaTeX, not LaTeX, so commands defined in your paper may not show in it; the PDF is unaffected.
- **Duplicate a file.** Right-click a file in the file list → **Duplicate** makes a copy next to it named `name_copy.ext` (then `_copy2`, `_copy3` …) and opens it.

### Changed
- **Autocomplete searches what a command is, not just its name.** Typing `\infinity` offers `\infty`, `\union` offers `\cup`, `\arrow` every arrow, `\bold` `\textbf` and `\mathbf`. The list now has every Greek letter and the common operators, relations, arrows, big operators, dots, brackets, accents and function names, each showing what it looks like.
- **An undefined citation or reference shows where it is still used.** Click "Citation `x' undefined" (or "Reference …") in Problems: with one place it goes straight there, with several it lists them (file and line) to pick from, and with none it says so. Problems that name a line already went to it.

## 0.8.0 — 2026-11-03

### Changed
- **The app icon now reads "GP"** with a capital P (it was "Gp"), in the same navy and amber. It shows on the installer, the desktop and taskbar, and the window.

## 0.7.1 — 2026-10-08

### Changed
- In the welcome, the word **GitPaper** is in the app's orange.

### Fixed
- **A flicker in the welcome.** After OK on the first screen, the text of the privacy note showed for a moment before the screen faded in properly.

## 0.7.0 — 2026-10-08

### New
- **A welcome when you first install GitPaper.** Before sign-in, once and never again: "Welcome to GitPaper — Inspired by humans, created using Claude", then a short note that papers are kept in private GitHub repositories (public only if you choose) and that GitPaper has no AI features. Each screen fades in and, after **OK**, fades out. Anyone who already uses GitPaper is not shown it.
- **An example paper to explore.** A new installation starts with "Counting Crabs: Citizen Science in Tidal Pool Surveys" in My Papers: a made-up paper written by three made-up people over three weeks, with a rename, a branch and its merge, review comments with replies (one resolved, one edited, one that mentions you), two named versions, a status change, a figure, citations, and a few unsaved edits of your own to look at. Recent activity, the collaborator avatars, History, the History bar, Authors colouring, Diff and the PDF view all have something to show. It lives only on this computer: **Save** saves on this computer, there is nothing to push, pull or invite, and it can be deleted from its menu and brought back from **Settings → Papers and sync**. Only new installations get it automatically.

### Changed
- **The window and the screens fit better.** GitPaper opens maximized the first time and afterwards where you left it (size, place and whether maximized). It can now be made as small as 960 × 600 (it was 1280 wide), so it snaps to half a screen. The page itself never scrolls any more: My Papers keeps its top bar in view and scrolls only the papers, Settings keeps its title in view, and the empty band under Recent activity is gone. In a window 1400 pixels or wider, Recent activity sits in a column beside the papers instead of underneath. In a small window the editor folds the comments (and, if need be, the preview) away rather than squeezing them to a sliver; they come back when the window is wider.
- **Settings is split into sections.** A list on the left — Account, Appearance, Papers and sync, Writing, LaTeX, Updates and about — shows one section at a time instead of one long page; GitPaper remembers the one you were on. Nothing was removed: Papers and sync holds the pull-on-start switch, hidden papers and the not-verified delay; Writing the spell check and the editor / PDF sync switch; Updates and about the update check, diagnostics and the welcome tour. **Reset to defaults** is at the bottom of every section.

## 0.6.0 — 2026-10-08

### New
- **PDF view in the Diff pane.** Next to **Text**, a **PDF** view shows the paper as typeset at both points you compare, older on the left and newer on the right, with zoom. The typeset lines whose source changed are tinted: red on the older side (changed or removed), green on the newer (changed or added); **Highlight changes** switches that off. A change to something that prints nothing (a comment, a blank line) marks nothing, and a changed line is marked in full, not word by word. Each version is built with LaTeX the first time you look (tens of seconds for a long paper; "Unsaved changes" is built from your folder every time); an older saved version's PDF is kept afterwards, so looking again is instant. If a version does not build, it says why.
- **Ctrl + mouse wheel** changes the text size in the editor and zooms the PDF preview and the Diff pane's PDF view (a trackpad pinch works the same way).

### Fixed
- **Unsaved changes against an older point.** In the Diff pane, picking an older version on the left and "Unsaved changes" on the right still compared your folder with the last save; it now compares it with the version you picked.

## 0.5.0 — 2026-10-08

### New
- **Editor | Diff | History.** Three panes, switched from the middle of the top bar.
  - **Diff** compares any two points of the paper: pick a left and a right side from two lists (any commit, or **Unsaved changes (now)**). It opens on your unsaved changes against the last save — or, when nothing is unsaved, on the latest save against the one before — with the changed files, Split / Inline, and a coloured bar by each added line (a dashed bar for lines not saved yet). If you pick the sides the wrong way round it swaps them. The pull banner's **View changes**, **Changes since this version** and a file clicked in History all open here.
  - **History** keeps the List and Tree views. Select a revision to see who made it, when, and which files it changed, then **View diff**, **↺ Restore this version…**, or work with its ★ version.

- **Packages under the files.** The Files tab ends with **Packages · N**: the LaTeX packages, the class and the bibliography style the paper asks for (read from `\usepackage`, `\documentclass` and `\bibliographystyle` in its files), each as a chip — missing ones in violet with a "!". Below it: "✓ All installed", or "N not installed" with an **Install** button when GitPaper manages the LaTeX (**Retry install** with the reason if it fails, for example offline); with another LaTeX it says that LaTeX installs them when you compile. It re-reads shortly after you edit, after a compile, and when files change.

- **History bar along the bottom** (in every pane): the paper's revisions as a row of chips, oldest to newest, each with its author's colour, message and time ago (★ and the version's name for a named version), ending in **Now**. Click a chip to see that revision in the Diff pane; **Now** shows your unsaved changes (and how many files); **★ Name version** opens History ready to name the paper as it is; **View full log** opens History.

### Changed
- **The PDF preview, the comments and the Authors colouring are always on.** The Preview, Comments and Authors buttons are gone. Drag the handle in front of the preview or the comments to resize it; drag it narrower than a small minimum (or double-click the handle) to fold it away, and drag or double-click again to bring it back — the choice is remembered. On a small window the text always keeps room (the panes' default widths are shares of the window). Authors colouring is skipped for a very large file so typing stays quick. "@ you" / "new reply" tags in the comments are cleared with **Mark N read** (or by leaving the paper).
- **The editor's top bar now holds everything about the paper and the people on it**: the theme dots, the avatars of who is on the paper, **Invite**, the ping bell and the **Settings** gear (they were split between two rows).

## 0.4.0 — 2026-10-06

### New
- **Restore a past version.** In History, select an older commit and choose **Restore this version…**. GitPaper makes the files look as they did then and records that as a **new revision** on top of the current history — nothing is rewritten and every commit in between stays in the log. Comments and the paper's status are left alone. It refuses if you have unsaved changes (they would be overwritten). The new revision is saved on your computer; **Save & push** shares it.

- **Editor top bar.** Above the editor there is now a bar with **← My Papers**, the paper's name, a `main` pill, the paper's **status** (In Revision / Awaiting Response / Submitted / Published — click to change it without going back to My Papers; anyone with write access can) and a **Settings** gear. Settings opens from the editor and returns to the same paper.

- **Editor status strip** above the text: the file's name, its encoding (UTF-8), the number of open comments on it, **A− / A+** to change the text size (9–28, remembered) and the cursor's **Ln / Col**.

- **Compare any two commits.** In History, **Compare…** lets you pick two commits (not just neighbours) and shows everything that changed between them — files, diffs and who wrote the added lines. Click a third commit to replace the first one you picked.

- **Colour themes.** **Settings → Appearance** offers **Dark**, **Light**, **Teal** and **Custom** (pick a background and an accent from swatches, a colour picker or a typed hex, with a live preview; the rest of the colours are worked out so text stays readable). The whole app re-colours at once, including the code editor, and the choice is remembered. In a paper, the **three dots** at the top right cycle Dark → Light → Teal. **Reset to defaults** (with a confirmation) restores the colours and the not-verified delay, and changing a setting there now shows a short confirmation.

- **Recent activity on My Papers.** Below your papers, a list of the newest saves across them ("ann saved *Paper* — “Ann tweaks the intro”", "You saved …") with how long ago, read from GitHub each time the list loads (up to 14 entries from your 8 most recently updated papers; merges are left out).
- **My Papers grid scrolls inside a fixed height** (about two rows) so Recent activity stays in view, as in the design.

- **History Tree view.** A **List / Tree** switch in History. Tree draws the commit graph: your line of work, with branches that split off and rejoin where someone's work was merged in, each lane in its own colour. Click a dot to see that commit's changes, exactly as in the list. The choice is remembered.

- **Settings → Account** shows your avatar, name and @handle with a **Connected** badge (it checks that GitHub still accepts the saved sign-in). If the sign-in has stopped working it says **Disconnected** and the button becomes **Reconnect** (you sign in with GitHub again; papers on this computer are kept); if GitHub can't be reached it says so instead of claiming you are disconnected.
- Turning **Sync selections**, **Pull all on startup** or **Spell check** on or off, or changing the spell-check language, now shows a short confirmation.

### Changed
- **The app now ships its own fonts**: IBM Plex Sans for the interface and JetBrains Mono for file names, numbers and the editors (editor, History diffs, merge editor), as in the design. Before, these were named but never included, so Windows substituted its own fonts. Both are open-licensed (SIL OFL; the licence text is installed with the app).

## 0.3.0 — 2026-10-05

### New
- **Named versions.** In History, **Save version…** marks the paper as it is on GitHub right now with a name such as "Submitted to ICML 2026". Versions appear as ★ labels on their commit; select that commit and **Changes since this version** shows everything that happened afterwards, as one diff. Versions are stored with the paper on GitHub, so collaborators get them when they pull, and **Remove** deletes a version's name (never the commits). Saving needs everything saved and pushed first, so a version means the same thing to everyone.
- **Show hidden papers** in Settings → Papers takes you straight to the Hidden list on My Papers.

## 0.2.0 — 2026-10-04

From now on a new feature raises the middle number (0.2, 0.3, …) and a fix-only release raises the last one.

### New
- **Folders in the file list can be closed.** Click the arrow beside a folder (or double-click its name) to close or open it; a closed folder shows how many files it holds. Each paper remembers which folders you closed. A closed folder opens by itself when the file you are working in is inside it (for example after a jump from the Outline, Search or a comment) or when you drop something into it.

## 0.1.10 — 2026-10-04

### New
- **Drag and drop in the file list.** Drag a file or a folder onto a folder to move it there, onto another file to move it into that file's folder, or onto empty space to move it to the top level. The target folder is outlined while you drag. Comments on the moved files, and the open file, follow, exactly as with Rename.
- **History and Authors follow moved and renamed files.** A file that was moved shows in History as "renamed from …" with only the real edits as its diff, and the Authors colouring keeps crediting the original authors (and their commits) instead of whoever moved it — through any number of moves, and also for a move that hasn't been saved yet. A file that was moved *and* mostly rewritten still shows as deleted and added, as in Git itself.

## 0.1.9 — 2026-10-04

### New
- **"What the merge brought in".** After you resolve a merge conflict, the same banner you get after a pull appears ("Merged 3 commits from bob, ann") with **View changes**, which shows exactly what arrived, as resolved.

### Fixed
- The banner after a pull counted your own merge commit and listed you as one of the authors; it now counts only the commits that came in.

## 0.1.8 — 2026-10-04

### New
- **Edit your own comments and replies.** An **Edit** link appears on your own words in the Comments panel (Ctrl+Enter saves, Esc cancels); edited text shows "(edited)". Only the author can edit; the original stays in the paper's history.
- **@mentions in comments.** Type `@` in a comment or reply and the paper's collaborators appear to finish the name; mentions are highlighted. When you pull, an amber **@2** on the Comments button counts the threads with something new for you (a comment that mentions you, or a reply in a thread you started or joined); each is tagged "@ you" or "new reply", and it counts as read when you close the panel. A mention is only text in the comment: it doesn't email anyone (use the bell's **Ping** for that).
- **Pull all** on My Papers pulls every paper you have downloaded in one go and says what it did ("Pulled 2 papers (5 new commits)"). A paper with unsaved changes, or one where both sides edited the same lines, is never touched: it is listed so you can open it and deal with it. Nothing is ever left half-merged.
- **Pull all on startup** (Settings → Papers, off by default) does the same when GitPaper opens, and only speaks up if something changed or needs you.

## 0.1.7 — 2026-10-04

### New
- **Word count.** The Outline tab shows the words in the whole paper (following `\input`/`\include`), and selecting text shows how many words are selected. Only prose counts: no commands, maths, comments, citation keys, bibliography or preamble.
- **The Outline highlights the heading you are in** as the cursor moves.
- **Rename** in the file list's right-click menu, for files and folders. Type a different folder to move it. The open file follows, and comments on the renamed file (or on files inside a renamed folder) move with it. GitPaper never replaces an existing file; a name that is taken is refused in the box.

### Notes
- Collaborators on an older GitPaper will see comments on a renamed file stay under its old name until they update. Authorship in History does not follow a renamed file yet (it shows as new lines).

## 0.1.6 — 2026-10-04

### New
- **Diagnostics** (Settings): **Copy diagnostic info** puts the version, your system, the LaTeX in use and the latest errors on the clipboard for a bug report (your user folder shows as ~; no tokens or paper contents). **Show log file** opens the folder with GitPaper's error log, which is kept between runs.
- **Drop or paste images into the editor.** Drag a PNG, JPEG or PDF onto a `.tex` file (it lands where you drop it) or paste a screenshot, and GitPaper saves it in the paper's `figures/` folder — safe name, never overwriting — and inserts a ready-made `figure` with `\includegraphics`, a caption and a label.
- **Missing images are flagged.** An `\includegraphics` whose file isn't in the paper gets a yellow squiggle on the path (extensions are optional, as in LaTeX; commented-out lines are ignored; nothing is flagged if the paper uses `\graphicspath`). It clears as soon as the file is added.

## 0.1.5 — 2026-10-03

### New
- **Papers you've removed from this computer stay in My Papers.** A paper that is only on GitHub shows as a dashed, dimmer card with a "GitHub only" badge and a **Download** button. A **Show** filter switches between All, On this computer, Only on GitHub and Hidden (remembered).
- **Hide from my list** (menu on a card) takes a paper out of the list without deleting anything; **Hidden** brings it back, and **Unhide** restores it.
- **Remove from this computer** (was Delete Local) now deletes only the local copy. If the paper has changes that were never saved or pushed, it warns you first and the button becomes **Remove anyway**. Deleting a local-only draft is clearly marked as permanent.

### Fixed
- My Papers only looked at your 100 most recently updated GitHub repos, so an older paper could be missing; it now reads up to 1,000.
- Adding an existing repo also tags it as a GitPaper paper (when you have permission), so it actually appears in the list.

## 0.1.4 — 2026-10-03

### New
- **Pings carry a short message.** The bell now lets you pick a collaborator, type an optional note (up to 280 characters) and press **Send ping to <name>**. It says plainly that this emails that one person (via GitHub, if their notification settings allow it) — a note to one collaborator, not the whole team. Anyone else you @-mention in the note is neutralised.
- **Right-click menu in the file list**: **New file**, **New folder**, **Add files…** and **Delete** (for a file or a whole folder). Right-click a folder to create or add things inside it; right-click empty space for the top level. Deleting asks first; it leaves GitHub on the next Save & push and stays in the paper's history.
- **Folders can be selected** in the file list (click or right-click one to highlight it, like a file). New file, New folder and Add files then work inside the selected folder.
- After **Cite** (or typing a citation) in a paper that has no bibliography, GitPaper offers to add one that reads your `.bib` file; for a paper with a hand-typed reference list (like the IEEE templates) it offers to replace that list, so citations stop showing as [?].
- **Outline, Search and Refs tabs** in the left sidebar. **Outline** lists the paper's headings (following `\input`/`\include` into chapter files); click one to jump. **Search** finds text across every file (match case, whole word, regular expressions) and can **Replace all** after asking first. **Refs** lists your `.bib` entries with how often each is cited, flags cited keys that don't exist, inserts `\cite{…}` with one click, and adds a reference from a **DOI or pasted BibTeX**.
- Each paper reopens on the file you last had open.
- **New folder** button next to **New file** in the file list. Paths like `figures/plots` create nested folders. (Git only keeps folders that contain a file, so an empty one reaches GitHub once you put something in it.)

### Fixed
- `.gitpaper.json` (the paper's status file) no longer shows in the file list; it is app data, like the hidden comments folder, and is still saved with the paper.
- When the preview is not of the file you selected, the old PDF now gets a grey shade with "No preview yet — press Ctrl+S to compile" above it, so it is obvious the pages shown belong to another file.
- The close button of the Find box flickered when hovered: its tooltip landed on top of the button. Tooltips no longer take the pointer.

## 0.1.3 — 2026-10-03

### Fixed
- Updating from inside the app no longer opens the installer's setup wizard: after **Restart now** the update installs silently and GitPaper reopens by itself.

## 0.1.2 — 2026-10-02

### New
- **Autocomplete for LaTeX.** Type `\` for commands with ready-made snippets; inside `\cite{…}` get your `.bib` keys (with author and year); inside `\ref{…}` your labels; also image and chapter files, environments (accepting one writes the matching `\end`), packages and document classes. Your own `\newcommand`s are offered too.
- **LaTeX syntax colouring** for `.tex` and `.bib` files.
- **Spell check.** Misspelled words are underlined (commands, maths, comments, citation keys and file names are ignored). **Ctrl+.** on a word offers corrections or **Add to dictionary**. Settings → Spell check: on/off, US or UK English, and your personal dictionary.
- **Check for updates** button in Settings, with the version you have and the result (up to date, a new version is available, or why the check failed).

### Fixed
- Editor features that had been missing since the editor was bundled for offline use — find, hover cards, folding and quick fixes — are back.
- The update card, the first-launch walkthrough and the confirmation boxes appeared in a different (serif) font from the rest of the app; the whole app now uses one font.

## 0.1.1 — 2026-10-02

### New
- **History.** A **History** button shows every commit — who made it, when, and the message — newest first. Click a commit to see which files it changed and exactly what changed, side by side or inline.
- **"What changed since I pulled."** After a Pull that brings in new work, a banner says "Pulled 3 commits from bob, ann". **View changes** shows everything that arrived in one diff.
- **Who wrote what.** An **Authors** button colors the gutter beside every line by who wrote it, with a legend and a hover card (who, when, which commit). Lines you've edited but not saved yet show a dashed amber bar. The same person-to-color match carries into History: a bar on each commit, and a bar beside each added line in the diffs.
- **Refresh** button on My Papers, to reload papers, collaborators and statuses from GitHub.
- **LaTeX packages page** (Settings): see everything installed in GitPaper's LaTeX, search it, **Reinstall** a package, or **Uninstall** one. Base pieces (the engines, BibTeX, standard fonts) can be reinstalled but not removed, and anything a paper needs is fetched again automatically.
- **Template packages come pre-installed.** Right after GitPaper sets up its LaTeX, it installs everything the templates need, so a new paper compiles straight away. Settings also has a button to do this for an existing install.
- **Compile and preview the file you pick.** Click a `.tex` file in the file list and **Ctrl+S** builds that file, and the preview follows it. Chapters pulled in with `\include` leave the choice alone.
- **IEEE templates.** IEEE Conference and IEEE Journal start from IEEE's own example file as `main.tex`, plus a filled-in `example.tex` and a `references.bib`.
- **First-launch walkthrough.** A short guided start: what GitPaper is, whether LaTeX is available (with a one-click install), and your first paper. Replay it from Settings.

### Changed
- **Pings** are now an @mention comment on the paper's latest commit instead of a comment on a long-lived "GitPaper pings" issue, so nothing piles up in your issue list and it works with Issues turned off.
- Publishing a draft and aborting a merge now ask in the app instead of with a Windows dialog.

### Fixed
- The **Invite** box could stop accepting typing; the native Windows dialogs that could cause it are gone.
- Compiling a template that uses the Courier font (IEEE's `\texttt`) no longer fails on a fresh LaTeX install: missing font metrics are installed automatically.
- The IEEE and Thesis templates no longer give an empty-bibliography error.

## 0.1.0 — 2026-10-02

The first release.

### Writing
- Write LaTeX in a built-in editor with word wrap and a live PDF preview. **Ctrl+S** compiles; errors appear as squiggles and in a Problems panel, with Overfull-box warnings.
- The preview remembers zoom and scroll, refreshes in place, and has selectable, copyable text.
- Click the PDF to jump to the matching source line (double-click), or jump from the editor to the PDF (**Go to cursor**). An optional setting makes selections follow between editor and PDF automatically.
- LaTeX is found automatically (MiKTeX, TeX Live) or installed for you (TinyTeX, about 70 MB); missing packages are added on demand.
- New file, add files, and open-folder buttons; an "N files changed" indicator.
- The editor works offline.

### Papers and syncing
- Every paper is a GitHub repository. New papers start as a local draft and become a private GitHub repo on the first **Save & push**.
- **Save & push**, **Pull**, and recovery from an expired sign-in or a rejected push.
- **Merge conflicts** are resolved in the app, either in an editor-style view with Accept Current / Incoming / Both or in a side-by-side view.
- Invite collaborators by GitHub username, see who has been active recently, and ping someone to say it's their turn.
- A status on every paper (In Revision, Awaiting Response, Submitted, Published), kept in the repo.
- A background check flags a paper when GitHub has newer changes.
- Starter templates: Blank, IEEE Conference, IEEE Journal and Thesis.

### Review
- **Comments** on any passage: add, reply, resolve and reopen, delete. They highlight in the editor, appear as numbered markers on the PDF, follow the text as it moves, and travel with the paper through Save & push and Pull — two people commenting at once never conflicts.
- Right-click selected text in the editor or the PDF to add a comment.

### The app
- Windows installer; the app updates itself from GitHub Releases (a small card offers **Download** or **Later**).
