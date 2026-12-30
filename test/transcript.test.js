"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const t = require("../ios/lib/transcript.js");

test("clean converts spoken punctuation to real punctuation", () => {
  assert.equal(t.clean("hello comma world period", { paragraphs: false }), "Hello, world.");
  assert.equal(t.clean("really question mark", { paragraphs: false }), "Really?");
});

test("clean converts new paragraph and new line to breaks", () => {
  assert.equal(t.clean("one period new paragraph two period", { paragraphs: false }), "One.\n\nTwo.");
  assert.equal(t.clean("one new line two", { paragraphs: false }), "One\nTwo");
});

test("clean prefers the longer spoken phrase", () => {
  // "new paragraph" must not be consumed as "new" + "paragraph".
  assert.ok(t.clean("a new paragraph b", { paragraphs: false }).includes("\n\n"));
});

test("clean capitalises sentence starts and the pronoun I", () => {
  assert.equal(t.clean("i went. i saw.", { paragraphs: false }), "I went. I saw.");
});

test("clean tightens spacing around punctuation", () => {
  assert.equal(t.clean("hello , world .", { paragraphs: false }), "Hello, world.");
});

test("clean leaves spoken punctuation alone when disabled", () => {
  assert.match(t.clean("hello comma world", { spokenPunctuation: false, paragraphs: false }), /comma/);
});

test("clean removes fillers only when asked", () => {
  const raw = "um so the thing is uh important";
  assert.match(t.clean(raw, { paragraphs: false }), /um/i);
  assert.ok(!/\bum\b/i.test(t.clean(raw, { removeFillers: true, paragraphs: false })));
});

test("clean survives empty and nullish input", () => {
  assert.equal(t.clean(""), "");
  assert.equal(t.clean(null), "");
});

test("paragraphize breaks a long run of sentences into groups", () => {
  const one = "This is a sentence. ".repeat(9).trim();
  const out = t.paragraphize(one, 3);
  assert.equal(out.split("\n\n").length, 3);
});

test("paragraphize leaves short text as a single paragraph", () => {
  assert.ok(!t.paragraphize("One. Two.", 4).includes("\n\n"));
});

test("clean paragraphizes an unbroken dictation run by default", () => {
  const raw = "this is one. this is two. this is three. this is four. this is five. this is six.";
  assert.ok(t.clean(raw).includes("\n\n"));
});

test("clean does not re-paragraphize text that already has breaks", () => {
  const out = t.clean("one period new paragraph two period");
  assert.equal(out.split("\n\n").length, 2);
});

test("actionItems finds reminder and todo phrasings", () => {
  const { items } = t.actionItems("Remind me to email Sarah. The weather is fine. TODO: book the room.");
  assert.deepEqual(items, ["Email Sarah", "Book the room"]);
});

test("actionItems recognises obligation phrasings", () => {
  const { items } = t.actionItems("I need to call the bank. We should review the draft.");
  assert.equal(items.length, 2);
  assert.match(items[0], /^Call the bank$/);
});

test("actionItems returns nothing for prose with no tasks", () => {
  assert.deepEqual(t.actionItems("The weather is fine. It rained yesterday.").items, []);
});

test("actionItems leaves the body untouched", () => {
  const src = "Remind me to email Sarah.";
  assert.equal(t.actionItems(src).body, src);
});

test("titleFrom takes the first sentence, trimmed to a word boundary", () => {
  assert.equal(t.titleFrom("The main idea is attention. Then more."), "The main idea is attention");
  const long = t.titleFrom("a ".repeat(60), 20);
  assert.ok(long.length <= 20);
});

test("titleFrom returns an empty string for empty input", () => {
  assert.equal(t.titleFrom(""), "");
  assert.equal(t.titleFrom(null), "");
});
