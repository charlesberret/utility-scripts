# iOS capture automations

Five daily-use automations for iPhone. Each is a small Shortcut that collects
input and a Scriptable script that does the work.

| Automation | What it does |
| --- | --- |
| **Capture Text** | Photograph text → OCR → tap the parts to keep → filed as a note |
| **Capture Passage** | The same, plus author/work/page and a citation line |
| **URL to Note** | Share a link → fetch, strip to the article, save as Markdown |
| **Receipt Log** | Photograph a receipt → confirm vendor/date/total → append a CSV row |
| **Voice Note** | Dictate → punctuation repaired, reminders pulled out as tasks |
| **Check Install** | Diagnostic: verifies the install, config and destination |

All five capture automations write to whichever destination you configure: **Apple Notes**,
**Markdown files in iCloud Drive**, or an **Obsidian vault**. Switching between
them is one line in `config.js`; the Shortcuts do not change.

## How the pieces fit

Shortcuts can reach the camera, Apple's Vision OCR, dictation, the share sheet
and Apple Notes. It is a poor place to keep logic: no version control, no
tests, no diffs. Scriptable runs real JavaScript from plain files but cannot
reach the camera or Vision.

So each Shortcut stays three to six actions — gather input, call the script,
optionally hand the result to Notes — and everything else lives here:

```
ios/
  scriptable/      entry scripts, one per automation
  lib/             pure modules: OCR repair, chunking, Markdown, parsing
  runtime/         Scriptable-facing layer: config, files, pickers
  config.example.js
  install.sh
  shortcuts/RECIPES.md
```

`lib/` has no Scriptable dependencies at all, which is why it can be tested:
`npm test` runs 167 cases over it in Node, including the OCR line-rejoining,
the receipt parser, the HTML-to-Markdown converter, and an end-to-end run of
every entry script against a stubbed Scriptable API.

## Install

### From the phone alone, no Mac

Open Scriptable, tap **+**, paste in the whole of
[`bootstrap.js`](bootstrap.js), name it **Install Capture Kit**, and run it. It
downloads every file from this repo straight into Scriptable in the right
layout, and creates `config.js` for you.

Run it again any time to update. It never overwrites a `config.js` you have
edited, and it only writes inside Scriptable's own iCloud folder.

The repo is public, so this needs no token or sign-in. If you have moved this
work to another branch, change `BRANCH` at the top of the script.

### On a Mac

```bash
./ios/install.sh            # copies into Scriptable's iCloud folder
./ios/install.sh --dry-run  # show what it would do first
```

Note that Scriptable's folder lives under `~/Library/Mobile Documents/`, so it
cannot be shared with a remote agent — this one is for you to run locally.

### By hand

Open the Scriptable folder in iCloud Drive (Files → iCloud Drive → Scriptable)
and arrange it like this:

```
Scriptable/
  Capture Text.js            <- from ios/scriptable/
  Capture Passage.js
  URL to Note.js
  Receipt Log.js
  Voice Note.js
  capture-kit/
    lib/        <- from ios/lib/
    runtime/    <- from ios/runtime/
    config.js   <- copy of ios/config.example.js
```

The entry scripts must sit at the top level: that is where Scriptable's Run
Script action looks for them. The shared modules must be under `capture-kit/`,
because that is the path the scripts import.

## Configure

Copy `config.example.js` to `capture-kit/config.js` and edit it. Every key is
optional — the defaults are a working Apple Notes setup — and anything you omit
falls back, so a short config is fine:

```js
module.exports = {
  destination: "obsidian",
  obsidian: { bookmark: "vault", vaultName: "Main", subdir: "Inbox" },
  capture: { chunkBy: "sentence" },
};
```

`config.js` is gitignored, so your vault paths stay out of version control and
survive a `git pull`.

### Destinations

**`notes`** — needs no setup. The script hands the finished note text back to
the Shortcut, which files it with its own Append to Note action. Apple Notes
cannot be written from Scriptable directly, which is why the Shortcut keeps
that last step.

**`markdown`** and **`obsidian`** — the script writes the file itself, so it
needs permission to reach the folder. In Scriptable: **Settings → File
Bookmarks → add a bookmark**, point it at the folder, and put its name in
`config.js` as `bookmark`. Without a bookmark it falls back to writing inside
Scriptable's own iCloud folder.

Files get YAML front matter (title, source, captured, tags, word count).
Apple Notes gets the same information as plain lines at the top, since Notes
has nowhere to put front matter.

## When something is not working

Run **Check Install** in Scriptable. It reports which modules are present,
whether `config.js` resolves, whether the destination folder can actually be
written to, and whether the libraries behave on the phone the way they do in
the test suite. Tap *Copy this report* and paste it into an issue or a message
if you want a second pair of eyes.

That last group of checks exists because the test suite runs on V8 and the
phone runs JavaScriptCore. A string or regex method that differs between the
two would otherwise show up as a mysteriously wrong note rather than a failed
check.

It writes nothing except a probe file in the destination folder, which it
deletes again.

## Build the Shortcuts

See **[shortcuts/RECIPES.md](shortcuts/RECIPES.md)** for the action-by-action
build of each one, plus the two settings that trip everyone up.

There are no downloadable `.shortcut` files, because iOS 15+ rejects unsigned
shortcut files and `shortcuts sign` will not sign hand-built ones. The recipes
take about two minutes each.

## Development

```bash
npm test                 # everything
npm run test:unit        # the pure modules only
npm run test:integration # entry scripts against a stubbed Scriptable
npm run test:webview     # the highlight picker, in headless Chromium
```

The integration harness (`test/harness/scriptable.js`) stubs `FileManager`,
`Alert`, `UITable`, `WebView`, `Request`, `Notification` and `Script` well
enough to run the entry scripts headlessly and assert on what they wrote and
what they returned to Shortcuts. It is not an emulator; it covers the API
surface these scripts actually touch.

Anything in `runtime/` that talks to Scriptable is kept as thin as possible so
that the untested surface stays small. Decisions belong in `lib/` or
`runtime/defaults.js`, both of which are tested.

### Known limits

- The `webview` picker's bridge to Scriptable is exercised in Chromium, but the
  Scriptable half of it (`WebView#evaluateJavaScript` with a callback) can only
  be verified on a device.
- `lib/readability.js` is a string-level HTML converter, not a DOM parser —
  Scriptable has no DOM for arbitrary strings and no npm. It handles ordinary
  articles well and will not handle a JavaScript-rendered page at all, since
  there is nothing to render it with.
- Receipt parsing is heuristic. It reports a confidence per field and names
  anything it is unsure about in the confirmation prompt rather than guessing
  silently.
