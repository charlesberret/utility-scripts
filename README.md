# utility-scripts

Small tools I actually use. Currently: a set of iOS capture automations, and an
archive of some 2016-era shell scripts kept for history.

## iOS capture automations

Five automations for iPhone, each a short Shortcut paired with a Scriptable
script:

| Automation | What it does |
| --- | --- |
| **Capture Text** | Photograph text → OCR → tap the parts worth keeping → filed as a note |
| **Capture Passage** | The same, plus author/work/page and a citation line |
| **URL to Note** | Share a link → fetch, strip to the article, save as Markdown |
| **Receipt Log** | Photograph a receipt → confirm vendor/date/total → append a CSV row |
| **Voice Note** | Dictate → punctuation repaired, reminders pulled out as tasks |

Plus **Check Install**, a diagnostic that verifies the install and self-tests
the libraries on the device.

Each writes to **Apple Notes**, **Markdown in iCloud Drive**, or an **Obsidian
vault**, chosen by one line of config.

→ **[ios/README.md](ios/README.md)** for setup
→ **[ios/shortcuts/RECIPES.md](ios/shortcuts/RECIPES.md)** to build the Shortcuts

Installing needs no Mac: paste [`ios/bootstrap.js`](ios/bootstrap.js) into a new
Scriptable script and run it, and it pulls everything else down itself.

### The split

Shortcuts owns the things only it can do — camera, Apple's Vision OCR,
dictation, the share sheet, Apple Notes. Everything else is JavaScript in this
repo, where it can be reviewed, diffed and tested. Each Shortcut is three to
six actions; the logic is in `ios/lib/`, which has no Scriptable dependencies
and is covered by 167 tests.

```bash
npm test
```

That runs the pure modules in Node, every entry script end-to-end against a
stubbed Scriptable API, and the highlight picker in headless Chromium.

### Why you build the Shortcuts by hand

There are no downloadable `.shortcut` files here. iOS 15 and later refuse to
import unsigned shortcut files, and macOS's `shortcuts sign` only reliably
signs files the Shortcuts app made itself — it rejects hand-built property
lists. Generating them would mean shipping something that mostly fails to
install, so the repo ships exact build recipes instead. They take about two
minutes each.

## archive/

Five shell scripts from 2016. Not maintained, not wired into anything, kept
because they are the ancestors of some of the above — `scrape-md.sh` in
particular is what `URL to Note` replaces. See
[archive/README.md](archive/README.md) for what each did and why it is retired.

## Licence

MIT. See [LICENSE](LICENSE).
