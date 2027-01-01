"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const n = require("../ios/lib/note.js");

const D = new Date(2026, 11, 30, 14, 5, 0); // 30 Dec 2026, local

test("isoDate uses local time, not UTC", () => {
  // An 11pm capture in a negative-offset zone must not be filed as tomorrow.
  assert.equal(n.isoDate(new Date(2026, 11, 30, 23, 30)), "2026-12-30");
  assert.equal(n.isoDate(D), "2026-12-30");
});

test("stamp renders date and time", () => {
  assert.equal(n.stamp(D), "2026-12-30 14:05");
});

test("isoStamp carries an explicit offset", () => {
  assert.match(n.isoStamp(D), /^2026-12-30T14:05:00[+-]\d{2}:\d{2}$/);
});

test("slugify strips punctuation, accents and case", () => {
  assert.equal(n.slugify("On Method: A Study!"), "on-method-a-study");
  assert.equal(n.slugify("Caf\u00E9 na\u00EFve"), "cafe-naive");
  assert.equal(n.slugify("it's fine"), "its-fine");
});

test("slugify truncates on a word boundary", () => {
  const s = n.slugify("the quick brown fox jumped over the lazy dog", 20);
  assert.ok(s.length <= 20);
  assert.ok(!s.endsWith("-"));
});

test("slugify never returns an empty string", () => {
  assert.equal(n.slugify(""), "untitled");
  assert.equal(n.slugify("!!!"), "untitled");
  assert.equal(n.slugify(null), "untitled");
});

test("filename combines date, optional prefix and slug", () => {
  assert.equal(n.filename({ title: "On Method", date: D }), "2026-12-30-on-method.md");
  assert.equal(n.filename({ title: "On Method", date: D, prefix: "passage" }), "2026-12-30-passage-on-method.md");
  assert.equal(n.filename({ title: "On Method", date: null }), "on-method.md");
  assert.equal(n.filename({ title: "Data", date: D, ext: ".csv" }), "2026-12-30-data.csv");
});

test("frontMatter omits empty values and renders arrays as a list", () => {
  const fm = n.frontMatter({ title: "T", source: "", tags: ["a", "b"], empty: null });
  assert.equal(fm, '---\ntitle: T\ntags:\n  - a\n  - b\n---\n');
});

test("frontMatter returns an empty string when nothing survives", () => {
  assert.equal(n.frontMatter({ a: "", b: null }), "");
  assert.equal(n.frontMatter({}), "");
});

test("yamlScalar quotes values that would otherwise change type", () => {
  assert.equal(n.yamlScalar("true"), '"true"');
  assert.equal(n.yamlScalar("no"), '"no"');
  assert.equal(n.yamlScalar("2026-12-30"), '"2026-12-30"');
  assert.equal(n.yamlScalar("12.5"), '"12.5"');
  assert.equal(n.yamlScalar("key: value"), '"key: value"');
  assert.equal(n.yamlScalar("- leading dash"), '"- leading dash"');
  assert.equal(n.yamlScalar("plain title"), "plain title");
});

test("yamlScalar escapes embedded quotes", () => {
  assert.equal(n.yamlScalar('say "hi": now'), '"say \\"hi\\": now"');
});

test("blockquote prefixes every line and keeps blank lines as bare markers", () => {
  assert.equal(n.blockquote("a\n\nb"), "> a\n>\n> b");
});

test("heading clamps the level to 1-6", () => {
  assert.equal(n.heading("T", 0), "# T");
  assert.equal(n.heading("T", 9), "###### T");
});

test("render emits front matter for markdown destinations", () => {
  const out = n.render({ title: "T", body: "Body.", tags: ["x"], date: D });
  assert.ok(out.startsWith("---\n"));
  assert.match(out, /^# T$/m);
  assert.match(out, /^Body\.$/m);
});

test("render puts provenance in the body when front matter is off", () => {
  const out = n.render({ title: "T", body: "Body.", source: "https://x.test", tags: ["x"], frontMatter: false, date: D });
  assert.ok(!out.includes("---"));
  assert.match(out, /https:\/\/x\.test/);
  assert.match(out, /Captured 2026-12-30 14:05/);
  assert.match(out, /#x/);
});

test("render wraps the body in a quote when asked", () => {
  const out = n.render({ body: "Quoted.", quote: true, frontMatter: false });
  assert.match(out, /^> Quoted\.$/m);
});

test("render collapses runs of blank lines and ends with one newline", () => {
  const out = n.render({ title: "T", body: "A.\n\n\n\nB.", frontMatter: false });
  assert.ok(!/\n{3,}/.test(out));
  assert.ok(out.endsWith("\n"));
  assert.ok(!out.endsWith("\n\n"));
});
