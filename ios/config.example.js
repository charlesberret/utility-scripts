"use strict";
/**
 * Copy this to `config.js` in the same folder and edit it.
 *
 * `config.js` is gitignored, so your vault paths and note names stay out of
 * version control and survive a `git pull`.
 */
module.exports = {
  /**
   * Where captured text goes.
   *   "notes"    - hand the text back to Shortcuts, which files it in Apple Notes
   *   "markdown" - write a .md file into a bookmarked iCloud Drive folder
   *   "obsidian" - write a .md file into a bookmarked Obsidian vault folder
   */
  destination: "notes",

  /** Apple Notes. The Shortcut does the actual filing; these names must match
   *  what you set in the Shortcut's "Append to Note" / "Create Note" action. */
  notes: {
    /** Append everything to one running note, or create a note per capture. */
    mode: "append",          // "append" | "create"
    noteName: "Inbox",       // the note to append to, when mode is "append"
    folder: "Notes",         // the Apple Notes folder, for your own reference
  },

  /** Plain Markdown files in iCloud Drive. */
  markdown: {
    /** Name of a File Bookmark you created in Scriptable's settings.
     *  Leave empty to write inside Scriptable's own iCloud folder instead. */
    bookmark: "",
    /** Subfolder within that location. Created if missing. */
    subdir: "captures",
  },

  /** An Obsidian vault. Writing the file directly is more reliable than the
   *  `obsidian://` URL scheme, which has length limits and steals focus. */
  obsidian: {
    bookmark: "",            // File Bookmark pointing at the vault root
    vaultName: "",           // only needed when openAfterWrite is true
    subdir: "Inbox",
    /** Open the note in Obsidian once written. */
    openAfterWrite: false,
  },

  /** The OCR capture flow. */
  capture: {
    /** How the OCR text is cut up for selection.
     *  "paragraph" | "sentence" | "line" */
    chunkBy: "paragraph",
    /** "table"   - native list, tap rows to toggle (reliable, recommended)
     *  "webview" - web view with real iOS text selection, for sub-paragraph picks */
    picker: "table",
    /** Rejoin lines broken at the page margin and repair hyphenated splits. */
    repairLineBreaks: true,
    /** Drop page numbers and running heads. */
    dropPageFurniture: true,
    /** Fold smart quotes and ligatures to ASCII. */
    asciiQuotes: true,
    /** Wrap the saved text in a Markdown blockquote. */
    quote: true,
    /** Tags added to every capture. */
    tags: ["capture"],
  },

  /** Book and article passage capture. */
  passage: {
    /** Ask for author/title/page each time, or reuse the last answers. */
    askEveryTime: false,
    tags: ["reading", "passage"],
  },

  /** Read-it-later. */
  url: {
    /** Keep inline links in the saved Markdown. */
    links: true,
    /** Include images as Markdown image references. */
    images: false,
    /** Save the full article, or only the title, link and your own note. */
    fullText: true,
    tags: ["read-later"],
  },

  /** Receipt and expense logging. */
  receipt: {
    /** CSV file, relative to the markdown/obsidian location in use. */
    csvPath: "expenses.csv",
    /** Read 03/04 as 4 March rather than 3 April. */
    dayFirst: false,
    /** Offered in the category picker. */
    categories: ["meals", "coffee", "travel", "transit", "lodging", "supplies", "software", "other"],
    /** Also write a Markdown note per receipt, alongside the CSV row. */
    alsoWriteNote: false,
    /** Default when OCR finds no currency. */
    defaultCurrency: "USD",
  },

  /** Voice notes. */
  voice: {
    /** Turn spoken "comma" / "new paragraph" into real punctuation. */
    spokenPunctuation: true,
    /** Strip "um", "uh", "you know". */
    removeFillers: false,
    /** Pull "remind me to ..." lines into a task list at the top. */
    extractActionItems: true,
    tags: ["voice"],
  },

  /** Show a banner when a capture is filed. */
  notifyOnSave: true,
};
