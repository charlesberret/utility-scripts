"use strict";
/**
 * End-to-end runs of each entry script against the Scriptable stub.
 *
 * These check wiring rather than logic: that the scripts import the modules
 * they expect, read config keys that exist, pass the right fields between the
 * libraries and the UI, and return to Shortcuts in the shape each destination
 * requires.
 */
const { test } = require("node:test");
const assert = require("node:assert");
const { run } = require("./harness/scriptable.js");

// Chunk 0 is the running title, 1 and 2 are the prose. The bare "14" is a
// folio and should be dropped by normalizeOcr before any chunking happens.
const OCR = [
  "The Practice of Everyday Life",
  "14",
  "",
  "The presence and circulation of a representation",
  "tells us nothing about what it is for its users.",
  "",
  "We must first analyse its manipulation by",
  "practitioners who are not its makers.",
].join("\n");

const NOTES_CFG = { destination: "notes" };
const MD_CFG = {
  destination: "markdown",
  markdown: { bookmark: "vault", subdir: "captures" },
};
const BOOKMARKS = () => new Map([["vault", "/iCloud/Vault"]]);

/* ------------------------------------------------------------------ */
/* Capture Text                                                        */
/* ------------------------------------------------------------------ */

test("Capture Text returns the picked paragraphs to Shortcuts for Apple Notes", async () => {
  const { log } = await run("Capture Text.js", {
    userConfig: NOTES_CFG,
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [1] },
  });
  assert.ok(log.completed, "script did not complete");
  assert.match(log.shortcutOutput, /presence and circulation/);
  assert.ok(!log.shortcutOutput.includes("---"), "Apple Notes output must not carry YAML front matter");
  assert.match(log.shortcutOutput, /^> /m, "capture.quote defaults to true");
});

test("Capture Text repairs the OCR line wrapping before showing it", async () => {
  const { log } = await run("Capture Text.js", {
    userConfig: NOTES_CFG,
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [1] },
  });
  // The two source lines must have been rejoined into one.
  assert.match(log.shortcutOutput, /representation tells us nothing/);
  assert.ok(!log.shortcutOutput.includes("\n14\n"), "page number should be dropped");
});

test("Capture Text writes a Markdown file and returns nothing to Shortcuts", async () => {
  const { log, writes } = await run("Capture Text.js", {
    userConfig: MD_CFG,
    bookmarks: BOOKMARKS(),
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [1, 2] },
  });
  assert.equal(log.shortcutOutput, "", "a written file leaves nothing for the Shortcut to file");
  assert.equal(writes.length, 1);
  assert.match(writes[0].path, /^\/iCloud\/Vault\/captures\/\d{4}-\d{2}-\d{2}-capture-.*\.md$/);
  assert.match(writes[0].content, /^---$/m, "file destinations get YAML front matter");
  assert.match(writes[0].content, /^tags:$/m);
  assert.match(writes[0].content, /practitioners who are not its makers/);
});

test("Capture Text selects both chunks in document order", async () => {
  const { writes } = await run("Capture Text.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [2, 1] },   // tapped out of order
  });
  const body = writes[0].content;
  assert.ok(body.indexOf("presence and circulation") < body.indexOf("practitioners"),
    "chunks must be saved in document order regardless of tap order");
});

test("Capture Text saves nothing when no chunk is selected", async () => {
  const { log, writes } = await run("Capture Text.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [] },
  });
  assert.equal(log.shortcutOutput, "");
  assert.equal(writes.length, 0);
  assert.match(log.notifications.map((n) => n.title).join(), /Nothing saved/);
});

test("Capture Text fails cleanly when the Shortcut passes no text", async () => {
  const { log } = await run("Capture Text.js", { userConfig: NOTES_CFG, args: { plainTexts: [] } });
  assert.equal(log.shortcutOutput, "");
  assert.ok(log.completed);
  assert.match(log.notifications.map((n) => n.title).join(), /Capture failed/);
  assert.match(log.notifications[0].body, /Run Script/);
});

test("Capture Text accepts text via shortcutParameter as well as plainTexts", async () => {
  const { log } = await run("Capture Text.js", {
    userConfig: NOTES_CFG,
    args: { plainTexts: [], shortcutParameter: OCR },
    answers: { __tableSelect: [1] },
  });
  assert.match(log.shortcutOutput, /presence and circulation/);
});

test("Capture Text honours the webview picker setting", async () => {
  const { log } = await run("Capture Text.js", {
    userConfig: { destination: "notes", capture: { picker: "webview" } },
    args: { plainTexts: [OCR] },
    answers: { __webview: "Hand-picked sentence." },
  });
  assert.ok(log.presented.includes("webview"));
  assert.match(log.shortcutOutput, /Hand-picked sentence/);
});

test("Capture Text respects capture.quote false", async () => {
  const { log } = await run("Capture Text.js", {
    userConfig: { destination: "notes", capture: { quote: false } },
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [0] },
  });
  assert.ok(!/^> /m.test(log.shortcutOutput));
});

test("Capture Text runs on defaults when there is no config.js", async () => {
  const { log } = await run("Capture Text.js", {
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [1] },
  });
  assert.ok(log.completed);
  assert.match(log.shortcutOutput, /presence and circulation/);
});

test("Capture Text warns about a bad destination instead of failing", async () => {
  const { log } = await run("Capture Text.js", {
    userConfig: { destination: "evernote" },
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [0] },
  });
  assert.match(log.warnings.join(), /evernote/);
  assert.ok(log.shortcutOutput.length > 0, "it should still save, to the fallback destination");
});

/* ------------------------------------------------------------------ */
/* Capture Passage                                                     */
/* ------------------------------------------------------------------ */

test("Capture Passage adds a citation line and remembers the book", async () => {
  const answers = {
    __tableSelect: [1],
    Source: { fields: ["Michel de Certeau", "The Practice of Everyday Life", "California", "1984", "xiii"] },
  };
  const first = await run("Capture Passage.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(), args: { plainTexts: [OCR] }, answers,
  });
  const content = first.writes.find((w) => w.path.endsWith(".md")).content;
  assert.match(content, /Michel de Certeau, \*The Practice of Everyday Life\* \(California, 1984\), p\. xiii\./);
  assert.match(content, /^author: Michel de Certeau$/m);
  assert.match(content, /^page: xiii$/m);

  // The source is persisted so the next passage only needs a page number.
  const state = first.store.files.get("/local/Library/capture-kit-last-source.json");
  assert.ok(state, "last-source state was not written");
  assert.equal(JSON.parse(state).author, "Michel de Certeau");
});

test("Capture Passage titles the note with the work and page", async () => {
  const { writes } = await run("Capture Passage.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(), args: { plainTexts: [OCR] },
    answers: { __tableSelect: [1], Source: { fields: ["A. Author", "Some Work", "", "", "42"] } },
  });
  // writes[0] is the remembered-source state file; the note is the .md write.
  const md = writes.find((w) => w.path.endsWith(".md"));
  assert.ok(md, "no note was written");
  assert.match(md.content, /^title: Some Work, p\. 42$/m);
});

test("Capture Passage aborts when the source prompt is cancelled", async () => {
  const { log, writes } = await run("Capture Passage.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(), args: { plainTexts: [OCR] },
    answers: { __tableSelect: [1], Source: { cancel: true } },
  });
  assert.equal(writes.length, 0);
  assert.equal(log.shortcutOutput, "");
  assert.match(log.notifications.map((n) => n.title).join(), /Nothing saved/);
});

/* ------------------------------------------------------------------ */
/* URL to Note                                                         */
/* ------------------------------------------------------------------ */

const PAGE = `<!doctype html><html><head><title>Deep Work | Study Hacks</title>
<meta name="author" content="Cal Newport">
<meta property="og:site_name" content="Study Hacks">
<link rel="canonical" href="https://calnewport.com/deep-work/"></head>
<body><nav><a href="/">Home</a></nav><article><h1>Deep Work</h1>
<p>${"Professional activity performed without distraction. ".repeat(20)}</p>
<p>See the <a href="/book">book</a>.</p></article>
<footer><p>Footer junk</p></footer></body></html>`;

test("URL to Note fetches, extracts and files an article", async () => {
  const { log, writes } = await run("URL to Note.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { urls: ["https://calnewport.com/deep-work/"] },
    fetch: PAGE,
    answers: { "Add a note?": { fields: [""] } },
  });
  assert.ok(log.completed);
  assert.equal(writes.length, 1);
  const c = writes[0].content;
  assert.match(c, /^title: Deep Work$/m);
  assert.match(c, /^author: Cal Newport$/m);
  assert.match(c, /^site: Study Hacks$/m);
  assert.match(c, /^source: https:\/\/calnewport\.com\/deep-work\/$/m);
  assert.match(c, /Professional activity performed without distraction/);
  assert.ok(!c.includes("Footer junk"), "page furniture must not survive");
  assert.match(c, /\[book\]\(https:\/\/calnewport\.com\/book\)/, "relative links must be absolutized");
});

test("URL to Note prepends your own comment above the article", async () => {
  const { writes } = await run("URL to Note.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { urls: ["https://calnewport.com/deep-work/"] },
    fetch: PAGE,
    answers: { "Add a note?": { fields: ["Worth rereading"] } },
  });
  assert.match(writes[0].content, /\*\*Note:\*\* Worth rereading/);
});

test("URL to Note finds a URL on the clipboard when the Shortcut passes none", async () => {
  const { log } = await run("URL to Note.js", {
    userConfig: NOTES_CFG,
    clipboard: "look at https://calnewport.com/deep-work/ sometime",
    fetch: PAGE,
    answers: { "Add a note?": { fields: [""] } },
  });
  assert.match(log.shortcutOutput, /Deep Work/);
});

test("URL to Note reports a fetch failure instead of writing an empty note", async () => {
  const { log, writes } = await run("URL to Note.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { urls: ["https://calnewport.com/deep-work/"] },
    // no `fetch` option: the stub rejects
  });
  assert.equal(writes.length, 0);
  assert.match(log.notifications.map((n) => n.body).join(), /Could not fetch/);
});

test("URL to Note reports a page with no article text", async () => {
  const { log, writes } = await run("URL to Note.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { urls: ["https://x.test/"] },
    fetch: "<!doctype html><html><body><nav>only nav</nav></body></html>",
  });
  assert.equal(writes.length, 0);
  assert.match(log.notifications.map((n) => n.body).join(), /no article text/);
});

test("URL to Note fails cleanly with no URL anywhere", async () => {
  const { log } = await run("URL to Note.js", { userConfig: NOTES_CFG });
  assert.match(log.notifications.map((n) => n.body).join(), /No URL found/);
  assert.ok(log.completed);
});

/* ------------------------------------------------------------------ */
/* Receipt Log                                                         */
/* ------------------------------------------------------------------ */

const RECEIPT = [
  "BLUE BOTTLE COFFEE", "66 Mint St", "415-555-0134", "",
  "12/30/2026 09:14", "Latte 5.50", "Croissant 4.25",
  "Subtotal 9.75", "Tax 0.87", "TOTAL $10.62",
].join("\n");

test("Receipt Log appends a CSV row with a header on first write", async () => {
  const { log, store } = await run("Receipt Log.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { plainTexts: [RECEIPT] },
    answers: { Receipt: { fields: null }, Category: { choose: "coffee" } },
  });
  assert.ok(log.completed);
  assert.equal(log.shortcutOutput, "", "the CSV is written here; nothing goes back to Shortcuts");
  const csv = store.files.get("/iCloud/Vault/captures/expenses.csv");
  assert.ok(csv, "expenses.csv was not written");
  const lines = csv.trim().split("\n");
  assert.equal(lines[0], "date,vendor,total,currency,category,note,captured");
  assert.match(lines[1], /^2026-12-30,BLUE BOTTLE COFFEE,10\.62,USD,coffee,,/);
  assert.match(log.notifications.map((n) => n.title).join(), /Expense log started/);
});

test("Receipt Log appends to an existing CSV without rewriting the header", async () => {
  const existing = "date,vendor,total,currency,category,note,captured\n2026-12-01,Old Shop,3.00,USD,other,,2026-12-01 10:00\n";
  const { store, log } = await run("Receipt Log.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    files: { "/iCloud/Vault/captures/expenses.csv": existing },
    args: { plainTexts: [RECEIPT] },
    answers: { Receipt: { fields: null }, Category: { choose: "coffee" } },
  });
  const lines = store.files.get("/iCloud/Vault/captures/expenses.csv").trim().split("\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "date,vendor,total,currency,category,note,captured");
  assert.match(lines[1], /Old Shop/);
  assert.match(lines[2], /BLUE BOTTLE/);
  assert.match(log.notifications.map((n) => n.title).join(), /Expense logged/);
});

test("Receipt Log downloads a placeholder iCloud CSV before appending to it", async () => {
  const existing = "date,vendor,total,currency,category,note,captured\n2026-12-01,Old Shop,3.00,USD,other,,x\n";
  const p = "/iCloud/Vault/captures/expenses.csv";
  const { store } = await run("Receipt Log.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    files: { [p]: existing },
    notDownloaded: [p],
    args: { plainTexts: [RECEIPT] },
    answers: { Receipt: { fields: null }, Category: { choose: "coffee" } },
  });
  const lines = store.files.get(p).trim().split("\n");
  assert.equal(lines.length, 3, "the existing row must survive: an undownloaded file reads as empty");
});

test("Receipt Log takes the user's corrections over the parse", async () => {
  const { store } = await run("Receipt Log.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { plainTexts: [RECEIPT] },
    answers: {
      Receipt: { fields: ["Blue Bottle, SF", "2026-12-29", "11.00", "eur"] },
      Category: { choose: "meals" },
    },
  });
  const line = store.files.get("/iCloud/Vault/captures/expenses.csv").trim().split("\n")[1];
  assert.equal(line.split(",").length, 8, "the vendor's comma must be quoted, not split");
  assert.match(line, /^2026-12-29,"Blue Bottle, SF",11\.00,EUR,meals,,/);
});

test("Receipt Log logs nothing when the confirmation is cancelled", async () => {
  const { log, store } = await run("Receipt Log.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { plainTexts: [RECEIPT] },
    answers: { Receipt: { cancel: true } },
  });
  assert.equal(store.files.has("/iCloud/Vault/captures/expenses.csv"), false);
  assert.match(log.notifications.map((n) => n.title).join(), /Nothing logged/);
});

test("Receipt Log can also write a note alongside the CSV row", async () => {
  const { store, writes } = await run("Receipt Log.js", {
    userConfig: { destination: "markdown", markdown: { bookmark: "vault", subdir: "captures" }, receipt: { alsoWriteNote: true } },
    bookmarks: BOOKMARKS(),
    args: { plainTexts: [RECEIPT] },
    answers: { Receipt: { fields: null }, Category: { choose: "coffee" } },
  });
  assert.ok(store.files.get("/iCloud/Vault/captures/expenses.csv"));
  const note = writes.find((w) => w.path.endsWith(".md"));
  assert.ok(note, "no receipt note was written");
  assert.match(note.content, /^amount: "10\.62"$/m);
  assert.match(note.content, /OCR text/);
});

/* ------------------------------------------------------------------ */
/* Voice Note                                                          */
/* ------------------------------------------------------------------ */

const DICTATION = "the main idea is that attention is a resource period new paragraph " +
  "remind me to email sarah about the draft period i should also book the room period";

test("Voice Note cleans spoken punctuation and extracts tasks", async () => {
  const { log, writes } = await run("Voice Note.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { plainTexts: [DICTATION] },
  });
  assert.ok(log.completed);
  const c = writes[0].content;
  assert.match(c, /^## Tasks$/m);
  assert.match(c, /^- \[ \] Email sarah about the draft$/m);
  assert.match(c, /^- \[ \] Also book the room$/m);
  assert.match(c, /^## Notes$/m);
  assert.match(c, /The main idea is that attention is a resource\./);
  assert.ok(!c.includes(" period"), "spoken punctuation should be gone");
});

test("Voice Note skips the task section when there are no tasks", async () => {
  const { writes } = await run("Voice Note.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
    args: { plainTexts: ["the weather was fine today period it rained yesterday period"] },
  });
  assert.ok(!writes[0].content.includes("## Tasks"));
});

test("Voice Note can leave spoken punctuation alone", async () => {
  const { writes } = await run("Voice Note.js", {
    userConfig: {
      destination: "markdown", markdown: { bookmark: "vault", subdir: "captures" },
      voice: { spokenPunctuation: false, extractActionItems: false },
    },
    bookmarks: BOOKMARKS(),
    args: { plainTexts: ["hello comma world"] },
  });
  assert.match(writes[0].content, /comma/);
});

test("Voice Note fails cleanly on an empty transcript", async () => {
  const { log } = await run("Voice Note.js", { userConfig: NOTES_CFG, args: { plainTexts: [""] } });
  assert.match(log.notifications.map((n) => n.body).join(), /No transcript/);
});

/* ------------------------------------------------------------------ */
/* Destination handling shared by every script                         */
/* ------------------------------------------------------------------ */

test("a missing File Bookmark produces an actionable message, not a stack trace", async () => {
  const { log, writes } = await run("Capture Text.js", {
    userConfig: MD_CFG,
    bookmarks: new Map(),            // the bookmark was never created
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [1] },
  });
  assert.equal(writes.length, 0);
  const said = log.notifications.map((n) => n.body).join() + log.errors.join();
  assert.match(said, /File Bookmark "vault" not found/);
  assert.match(said, /Settings/);
});

test("the Obsidian destination writes into the vault and can open the note", async () => {
  const { log, writes } = await run("Capture Text.js", {
    userConfig: {
      destination: "obsidian",
      obsidian: { bookmark: "obs", vaultName: "Main", subdir: "Inbox", openAfterWrite: true },
    },
    bookmarks: new Map([["obs", "/iCloud/Obsidian/Main"]]),
    args: { plainTexts: [OCR] },
    answers: { __tableSelect: [1] },
  });
  assert.match(writes[0].path, /^\/iCloud\/Obsidian\/Main\/Inbox\//);
  assert.equal(log.opened.length, 1);
  assert.match(log.opened[0], /^obsidian:\/\/open\?vault=Main&file=Inbox%2F/);
  assert.ok(!log.opened[0].includes(".md"), "the file parameter drops the extension");
});

test("two captures on the same day do not overwrite each other", async () => {
  const cfg = { destination: "markdown", markdown: { bookmark: "vault", subdir: "captures" } };
  const first = await run("Capture Text.js", {
    userConfig: cfg, bookmarks: BOOKMARKS(), args: { plainTexts: [OCR] }, answers: { __tableSelect: [1] },
  });
  const existing = {};
  for (const [k, v] of first.store.files) existing[k] = v;
  const second = await run("Capture Text.js", {
    userConfig: cfg, bookmarks: BOOKMARKS(), files: existing,
    args: { plainTexts: [OCR] }, answers: { __tableSelect: [1] },
  });
  assert.notEqual(second.writes[0].path, first.writes[0].path);
  assert.match(second.writes[0].path, /-2\.md$/);
});
