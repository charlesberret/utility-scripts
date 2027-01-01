"use strict";
/**
 * Runs the on-device diagnostic against the Scriptable stub.
 *
 * A checker that reports success regardless is worse than no checker, so these
 * cases verify that it actually fails when something is wrong: a missing
 * module, a bad config, an unwritable destination.
 */
const { test } = require("node:test");
const assert = require("node:assert");
const { run } = require("./harness/scriptable.js");

/** Parse the plain-text report the script hands back to Shortcuts. */
function parse(output) {
  const rows = {};
  for (const line of String(output).split("\n")) {
    const m = line.match(/^(ok  |FAIL) (.+?)(?: - (.*))?$/);
    if (m) rows[m[2]] = { ok: m[1] === "ok  ", detail: m[3] || "" };
  }
  return rows;
}

const BOOKMARKS = () => new Map([["vault", "/iCloud/Vault"]]);
const MD_CFG = { destination: "markdown", markdown: { bookmark: "vault", subdir: "captures" } };

test("every check passes on a healthy Apple Notes install", async () => {
  const { log } = await run("Check Install.js", { userConfig: { destination: "notes" } });
  assert.ok(log.completed);
  assert.match(log.shortcutOutput, /^All checks passed/);
  const rows = parse(log.shortcutOutput);
  const failures = Object.entries(rows).filter(([, v]) => !v.ok);
  assert.deepEqual(failures, [], `unexpected failures: ${JSON.stringify(failures)}`);
});

test("it reports each module and its export count", async () => {
  const { log } = await run("Check Install.js", { userConfig: { destination: "notes" } });
  const rows = parse(log.shortcutOutput);
  for (const m of ["lib/text", "lib/note", "lib/receipt", "lib/readability",
                   "lib/transcript", "lib/citation", "runtime/defaults",
                   "runtime/io", "runtime/ui", "runtime/kit"]) {
    assert.ok(rows[m], `no row for ${m}`);
    assert.ok(rows[m].ok, `${m} reported as failed`);
    assert.match(rows[m].detail, /\d+ exports/);
  }
});

test("it runs the library self-checks, not just the import checks", async () => {
  const { log } = await run("Check Install.js", { userConfig: { destination: "notes" } });
  const rows = parse(log.shortcutOutput);
  for (const name of [
    "OCR rejoins wrapped lines", "OCR repairs hyphen splits", "OCR drops page furniture",
    "sentence splitting respects abbreviations", "note filenames and slugs",
    "dates use local time, not UTC", "YAML quotes ambiguous values",
    "receipt amount parsing", "receipt total beats line items", "CSV escaping",
    "HTML to Markdown", "HTML entity decoding", "transcript cleanup",
    "action item extraction", "citation formatting", "end-to-end note render",
  ]) {
    assert.ok(rows[name], `self-check missing: ${name}`);
    assert.ok(rows[name].ok, `self-check failed: ${name}`);
  }
});

test("a missing config.js is reported as a state, not a failure", async () => {
  const { log } = await run("Check Install.js", {});   // no userConfig: import throws
  const rows = parse(log.shortcutOutput);
  assert.ok(rows["config.js"].ok, "absence of config.js must not count as a failure");
  assert.match(rows["config.js"].detail, /not present; Apple Notes defaults apply/);
  assert.match(log.shortcutOutput, /^All checks passed/,
    "the headline must not send someone hunting for a problem that is not there");
});

test("a present config.js reports how many keys it sets", async () => {
  const { log } = await run("Check Install.js", {
    userConfig: { destination: "notes", capture: { quote: false } },
  });
  const rows = parse(log.shortcutOutput);
  assert.match(rows["config.js"].detail, /loaded, 2 keys set/);
});

test("it surfaces a config warning as a failed check", async () => {
  const { log } = await run("Check Install.js", { userConfig: { destination: "evernote" } });
  const rows = parse(log.shortcutOutput);
  assert.equal(rows["resolves"].ok, false);
  assert.match(rows["resolves"].detail, /evernote/);
  assert.match(log.shortcutOutput, /check failed/);
});

test("it confirms the destination folder is writable and cleans up its probe", async () => {
  const { log, store } = await run("Check Install.js", {
    userConfig: MD_CFG, bookmarks: BOOKMARKS(),
  });
  const rows = parse(log.shortcutOutput);
  assert.ok(rows["folder is writable"].ok);
  assert.equal(rows["folder is writable"].detail, "/iCloud/Vault/captures");
  assert.equal(store.files.has("/iCloud/Vault/captures/.capture-kit-probe"), false,
    "the probe file must be removed again");
});

test("it fails loudly when the File Bookmark is missing", async () => {
  const { log } = await run("Check Install.js", {
    userConfig: MD_CFG, bookmarks: new Map(),
  });
  const rows = parse(log.shortcutOutput);
  assert.equal(rows['bookmark "vault"'].ok, false);
  assert.equal(rows["folder is writable"].ok, false);
  assert.match(rows["folder is writable"].detail, /File Bookmark "vault" not found/);
});

test("it says Apple Notes needs no folder check", async () => {
  const { log } = await run("Check Install.js", { userConfig: { destination: "notes" } });
  const rows = parse(log.shortcutOutput);
  assert.ok(rows["Apple Notes"].ok);
  assert.ok(!rows["folder is writable"], "there is no folder to check for Notes");
});

test("it reports the resolved destination, picker and chunk mode", async () => {
  const { log } = await run("Check Install.js", {
    userConfig: { destination: "notes", capture: { picker: "webview", chunkBy: "sentence" } },
  });
  const rows = parse(log.shortcutOutput);
  assert.equal(rows["destination"].detail, "notes");
  assert.equal(rows["picker"].detail, "webview");
  assert.equal(rows["chunk by"].detail, "sentence");
});

test("the Copy this report button copies the plain-text report", async () => {
  const { log } = await run("Check Install.js", {
    userConfig: { destination: "notes" },
    answers: { __tapButton: "Copy this report" },
  });
  assert.ok(log.copied, "nothing was copied");
  assert.equal(log.copied, log.shortcutOutput);
});

test("it reports a notification rather than a table in the background", async () => {
  const { log } = await run("Check Install.js", {
    userConfig: { destination: "notes" }, runsInApp: false,
  });
  assert.ok(!log.presented.includes("table"));
  assert.equal(log.notifications.length, 1);
  assert.match(log.notifications[0].body, /All checks passed/);
});
