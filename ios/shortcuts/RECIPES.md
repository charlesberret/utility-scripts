# Shortcut recipes

Each automation is a short Shortcut that gathers input and hands it to a
Scriptable script. The Shortcuts are deliberately tiny — three to six actions —
because all the real work happens in the JavaScript, where it can be read,
diffed and tested.

## Why you build these by hand

There is no `.shortcut` file to download here, and that is on purpose. iOS 15
and later refuse to import an unsigned shortcut file, and `shortcuts sign` on
macOS only reliably signs files the Shortcuts app produced itself — it rejects
hand-built property lists. Shipping generated `.shortcut` files would mean
shipping something that mostly fails to install. Each recipe below takes about
two minutes instead.

## Before you start

1. Install [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)
   (free).
2. Run `ios/install.sh` on a Mac, or copy the files by hand as described in
   [`../README.md`](../README.md).
3. Open Scriptable once on the phone so the scripts appear in its list.

Two settings that catch everyone:

- **Run in App must be ON** in every Run Script action. These scripts present a
  picker or a prompt, and a script running in the background cannot show one —
  it will appear to hang.
- **Pass the text as the action's input**, not by typing a variable name into
  the script. The scripts read `args.plainTexts` and `args.shortcutParameter`,
  both of which Shortcuts fills in for you.

Action names below are as they appear in the Shortcuts app's search field.
Apple moves these between categories from release to release, so search rather
than browse.

---

## 1. Capture Text

The main one: photograph some text, pick the part worth keeping, file it.

| # | Action | Settings |
| --- | --- | --- |
| 1 | **Take Photo** | Camera: Back. Show Camera Preview: on |
| 2 | **Extract Text from Image** | Image: `Photo` |
| 3 | **Run Script** (Scriptable) | Script: `Capture Text`. Run in App: **on**. Text: `Text from Image` |
| 4 | **If** | Input: `Shortcut Result`. Condition: *has any value* |
| 5 | **Append to Note** | Note: pick your inbox note. Text: `Shortcut Result` |
| 6 | **End If** | — |

Actions 4–6 exist so one Shortcut works for every destination. When
`config.js` writes a Markdown file, the script returns an empty string and the
`If` skips the Notes step. If you only ever use Apple Notes you can drop the
`If` and keep action 5; if you only ever write files, drop 4–6 entirely.

**To use it well:** add it to the Home Screen, or to Control Center via
Settings → Control Center → Add a Control → Shortcuts. The Action button on a
Pro model works too, which makes this a single press from locked.

Instead of **Take Photo**, you can use:

- **Select Photos** to run it on a screenshot or a photo you already took.
- **Receive Images from Share Sheet** (in the Shortcut's details pane, under
  *Use as Quick Action*) to run it from the share sheet of any image.

---

## 2. Capture Passage

Capture Text plus a citation. It asks for author, work and page, and remembers
your answers, so the second passage from the same book needs only a page
number.

| # | Action | Settings |
| --- | --- | --- |
| 1 | **Take Photo** | Camera: Back |
| 2 | **Extract Text from Image** | Image: `Photo` |
| 3 | **Run Script** (Scriptable) | Script: `Capture Passage`. Run in App: **on**. Text: `Text from Image` |
| 4 | **If** | Input: `Shortcut Result`. Condition: *has any value* |
| 5 | **Append to Note** | Note: your reading-notes note. Text: `Shortcut Result` |
| 6 | **End If** | — |

Set `passage.askEveryTime: true` in `config.js` if you would rather it never
prefills the previous book.

---

## 3. URL to Note

Read-it-later. Fetches the page, strips it to the article, converts it to
Markdown. This is the replacement for the old `archive/scrape-md.sh`.

| # | Action | Settings |
| --- | --- | --- |
| 1 | **Run Script** (Scriptable) | Script: `URL to Note`. Run in App: **on**. URLs: `Shortcut Input` |
| 2 | **If** | Input: `Shortcut Result`. Condition: *has any value* |
| 3 | **Append to Note** | Note: your reading list. Text: `Shortcut Result` |
| 4 | **End If** | — |

Then open the Shortcut's details pane (the ⓘ or the toggle icon) and set:

- **Use as Quick Action → Share Sheet**: on
- **Receive**: URLs *(turn off the other input types)*
- **If there's no input**: Ask For URLs

That last setting is what lets you run it from the Shortcuts app directly, not
just from Safari's share sheet. It also falls back to a URL on the clipboard.

---

## 4. Receipt Log

Photograph a receipt, confirm what the parser read, append a row to a CSV.

| # | Action | Settings |
| --- | --- | --- |
| 1 | **Take Photo** | Camera: Back |
| 2 | **Extract Text from Image** | Image: `Photo` |
| 3 | **Run Script** (Scriptable) | Script: `Receipt Log`. Run in App: **on**. Text: `Text from Image` |

No `If` or Notes action: the CSV is written by the script. The confirmation
prompt names any field OCR was unsure about, so a bad guess costs one tap
rather than a quietly wrong expense log.

The CSV needs somewhere to live, so this one requires the `markdown` or
`obsidian` destination and a File Bookmark. With the `notes` destination the
CSV lands in Scriptable's own iCloud folder, which works but is awkward to get
at.

Set `receipt.alsoWriteNote: true` to additionally keep a note per receipt with
the full OCR text folded into a collapsed block — useful if you ever need to
re-read what the parser saw. With that on, add actions 4–6 from recipe 1 so the
note can reach Apple Notes.

---

## 5. Voice Note

Dictate, then have the transcript cleaned up and any reminders pulled out into
a task list.

| # | Action | Settings |
| --- | --- | --- |
| 1 | **Dictate Text** | Language: your choice. Stop Listening: *After Pause* |
| 2 | **Run Script** (Scriptable) | Script: `Voice Note`. Run in App: **on**. Text: `Dictated Text` |
| 3 | **If** | Input: `Shortcut Result`. Condition: *has any value* |
| 4 | **Append to Note** | Note: your journal note. Text: `Shortcut Result` |
| 5 | **End If** | — |

Say "new paragraph" to break paragraphs, and start a sentence with "remind me
to", "I need to", "TODO" or "action item" to have it become a checkbox at the
top of the note.

Add it to a Siri phrase (rename the Shortcut to the phrase you want) to start
it hands-free.

---

## Check Install

No Shortcut needed — run it from Scriptable directly. It verifies the install,
the config, and that the destination folder is writable, then self-tests the
libraries on the device. Start here when something misbehaves; it will usually
name the cause.

---

## Troubleshooting

**"No text came through from the Shortcut."**
The Run Script action is not passing the OCR result. Open action 3 and check
that `Text from Image` is in its text/parameter field. If the field is not
visible, tap the chevron to expand the action's options.

**The Shortcut hangs on the Run Script action.**
*Run in App* is off. These scripts present a picker, which a background script
cannot do.

**The script runs but nothing reaches Notes.**
Check the `If` in action 4 is testing `Shortcut Result` and not `Shortcut
Input`. If `config.destination` is `markdown` or `obsidian` this is expected —
the file was written instead; look for the notification naming the filename.

**"File Bookmark … not found."**
Open Scriptable → Settings → File Bookmarks and add a bookmark whose name
matches `config.js` exactly, pointing at the folder you want written to.

**Anything else.** Run **Check Install** in Scriptable and read what it says,
or tap *Copy this report* and send it on.

**The picker shows one giant paragraph.**
Vision returned the page without blank lines between paragraphs. Set
`capture.chunkBy: "sentence"` in `config.js`, or switch to
`capture.picker: "webview"` and select by hand.
