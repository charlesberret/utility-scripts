"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const t = require("../ios/lib/text.js");

test("normalizeOcr rejoins margin-wrapped lines into one paragraph", () => {
  const raw = "The quick brown fox jumped over\nthe lazy dog and kept\ngoing.";
  assert.equal(t.normalizeOcr(raw), "The quick brown fox jumped over the lazy dog and kept going.");
});

test("normalizeOcr repairs words split by a line-break hyphen", () => {
  assert.equal(t.normalizeOcr("It was a re-\nmarkable thing."), "It was a remarkable thing.");
});

test("normalizeOcr keeps a hyphen before a capitalised fragment", () => {
  assert.equal(t.normalizeOcr("Anglo-\nSaxon runes."), "Anglo-Saxon runes.");
});

test("normalizeOcr preserves blank-line paragraph breaks", () => {
  assert.equal(t.normalizeOcr("First para.\n\nSecond para."), "First para.\n\nSecond para.");
});

test("normalizeOcr strips page numbers and running heads", () => {
  assert.equal(t.normalizeOcr("142\n\nReal prose here.\n\nCHAPTER FOUR"), "Real prose here.");
});

test("normalizeOcr keeps chrome when dropChrome is off", () => {
  assert.match(t.normalizeOcr("142\n\nReal prose.", { dropChrome: false }), /142/);
});

test("normalizeOcr folds smart quotes, dashes and ligatures to ASCII", () => {
  assert.equal(t.normalizeOcr("\u201COf\uFB01cial\u201D \u2014 he said\u2019s"), '"Official" -- he said\'s');
});

test("normalizeOcr survives empty and nullish input", () => {
  assert.equal(t.normalizeOcr(""), "");
  assert.equal(t.normalizeOcr(null), "");
  assert.equal(t.normalizeOcr(undefined), "");
});

test("isChrome recognises folios but not prose", () => {
  assert.equal(t.isChrome("12"), true);
  assert.equal(t.isChrome("- 12 -"), true);
  assert.equal(t.isChrome("xiv"), true);
  assert.equal(t.isChrome("INTRODUCTION"), true);
  assert.equal(t.isChrome("The quick brown fox."), false);
  assert.equal(t.isChrome(""), false);
});

test("splitParagraphs splits on blank lines only", () => {
  assert.deepEqual(t.splitParagraphs("a\nb\n\nc"), ["a\nb", "c"]);
});

test("splitSentences breaks on terminal punctuation", () => {
  assert.deepEqual(t.splitSentences("One. Two! Three?"), ["One.", "Two!", "Three?"]);
});

test("splitSentences does not break on common abbreviations", () => {
  assert.deepEqual(
    t.splitSentences("Dr. Smith arrived. He waited."),
    ["Dr. Smith arrived.", "He waited."]
  );
  assert.deepEqual(t.splitSentences("See e.g. Newport. Then stop."), ["See e.g. Newport.", "Then stop."]);
});

test("splitSentences keeps a trailing quote with its sentence", () => {
  assert.deepEqual(t.splitSentences('He said "go." She left.'), ['He said "go."', "She left."]);
});

test("splitSentences returns [] for empty input", () => {
  assert.deepEqual(t.splitSentences("   "), []);
});

test("chunk dispatches on mode and defaults to paragraph", () => {
  const s = "One. Two.\n\nThree.";
  assert.equal(t.chunk(s, "paragraph").length, 2);
  assert.equal(t.chunk(s, "sentence").length, 3);
  assert.equal(t.chunk(s, "line").length, 2);
  assert.deepEqual(t.chunk(s), t.chunk(s, "paragraph"));
});

test("label truncates on a word boundary with an ellipsis", () => {
  const out = t.label("the quick brown fox jumped over the lazy dog", 20);
  assert.ok(out.length <= 20, `got ${out.length}`);
  assert.ok(out.endsWith("\u2026"));
  assert.ok(!out.includes("  "));
});

test("label leaves short strings untouched", () => {
  assert.equal(t.label("short", 20), "short");
});

test("wordCount counts words, not characters", () => {
  assert.equal(t.wordCount("one two three"), 3);
  assert.equal(t.wordCount("  "), 0);
});
