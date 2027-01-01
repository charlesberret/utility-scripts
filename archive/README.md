# archive

Shell scripts written in 2016, kept for history. They are not maintained and
are not wired into anything else in this repo.

Preserved as-is apart from one later fix that replaced a hardcoded
`/Users/charles/...` output path with `${SCRAPE_DIR:-$HOME/notes/scraped}` in
the two scrape scripts.

| Script | What it did | Why it is retired |
| --- | --- | --- |
| `scrape-md.sh` | Pulled a URL through Pandoc into a dated Markdown file. | Superseded by `ios/scriptable/URL to Note.js`. The `+RTS -K16777216 -RTS` buffer flags it passes also need a Pandoc built with `-rtsopts`, which the official binaries are not. |
| `scrape-txt.sh` | Lynx dumped a page, Pandoc converted it to text. | Same replacement. Pandoc 2.0 dropped both `-S` (smart, now an extension) and `--normalize`, so this script cannot run on any current Pandoc. |
| `batch-pdf-text.sh` | Ran `pdftotext` across a tree, then swept `.txt` files into `txt/`. | `for f in $(find -name *.pdf)` leaves `*.pdf` unquoted, so the shell expands it against the current directory before `find` ever sees it, and the unquoted command substitution then word-splits every path containing a space. |
| `find-replace-perl.sh` | Wrapped `perl -pe` for find-and-replace. | Interpolated the arguments straight into the Perl expression, so any `/` or regex metacharacter in the input corrupted the substitution. It also printed to stdout rather than editing the file, despite the description. |
| `gitsetup.sh` | Created a GitHub repo and pushed a local directory into it. | `curl -d '{"name":"$3"}'` is single-quoted, so it sent the literal string `$3` as the repo name. The GitHub API also no longer accepts password auth, and `git push -u origin master` predates the `main` default. |

If you want any of these behaviours back, they are better rewritten than
revived.
