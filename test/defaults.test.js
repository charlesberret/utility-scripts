"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const d = require("../ios/runtime/defaults.js");

test("merge layers nested overrides without dropping sibling keys", () => {
  const out = d.merge({ a: { x: 1, y: 2 }, b: 3 }, { a: { y: 9 } });
  assert.deepEqual(out, { a: { x: 1, y: 9 }, b: 3 });
});

test("merge replaces arrays wholesale rather than concatenating", () => {
  assert.deepEqual(d.merge({ tags: ["a", "b"] }, { tags: ["c"] }).tags, ["c"]);
});

test("merge ignores undefined overrides but honours null and false", () => {
  assert.equal(d.merge({ a: 1 }, { a: undefined }).a, 1);
  assert.equal(d.merge({ a: 1 }, { a: null }).a, null);
  assert.equal(d.merge({ a: true }, { a: false }).a, false);
});

test("merge does not mutate its inputs", () => {
  const base = { a: { x: 1 } };
  const over = { a: { x: 2 } };
  d.merge(base, over);
  assert.equal(base.a.x, 1);
  assert.equal(over.a.x, 2);
});

test("isPlainObject rejects arrays, null and class instances", () => {
  assert.equal(d.isPlainObject({}), true);
  assert.equal(d.isPlainObject([]), false);
  assert.equal(d.isPlainObject(null), false);
  assert.equal(d.isPlainObject(new Date()), false);
});

test("resolve returns the defaults for empty user config", () => {
  const { config, warnings } = d.resolve();
  assert.equal(config.destination, "notes");
  assert.equal(config.capture.chunkBy, "paragraph");
  assert.deepEqual(warnings, []);
});

test("resolve keeps unspecified nested defaults when the user sets one key", () => {
  const { config } = d.resolve({ capture: { quote: false } });
  assert.equal(config.capture.quote, false);
  assert.equal(config.capture.chunkBy, "paragraph");
  assert.deepEqual(config.capture.tags, ["capture"]);
});

test("resolve warns and falls back on an unknown destination", () => {
  const { config, warnings } = d.resolve({ destination: "evernote" });
  assert.equal(config.destination, "notes");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /evernote/);
});

test("resolve warns on an unknown chunk mode and picker", () => {
  const { config, warnings } = d.resolve({ capture: { chunkBy: "pages", picker: "magic" } });
  assert.equal(config.capture.chunkBy, "paragraph");
  assert.equal(config.capture.picker, "table");
  assert.equal(warnings.length, 2);
});

test("resolve disables Obsidian auto-open when the vault name is missing", () => {
  const { config, warnings } = d.resolve({ destination: "obsidian", obsidian: { openAfterWrite: true } });
  assert.equal(config.obsidian.openAfterWrite, false);
  assert.match(warnings[0], /vaultName/);
});

test("resolve allows Obsidian auto-open when the vault name is present", () => {
  const { config, warnings } = d.resolve({
    destination: "obsidian", obsidian: { openAfterWrite: true, vaultName: "Main" },
  });
  assert.equal(config.obsidian.openAfterWrite, true);
  assert.deepEqual(warnings, []);
});
