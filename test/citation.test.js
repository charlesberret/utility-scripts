"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const c = require("../ios/lib/citation.js");

test("book sets the imprint in parentheses after the title", () => {
  assert.equal(
    c.book({ author: "Cal Newport", title: "Deep Work", publisher: "Grand Central", year: 2016, page: "42-44" }),
    "Cal Newport, *Deep Work* (Grand Central, 2016), pp. 42-44."
  );
});

test("book omits the parts it does not have", () => {
  assert.equal(c.book({ title: "Deep Work", page: "42" }), "*Deep Work*, p. 42.");
  assert.equal(c.book({ author: "X" }), "X.");
  assert.equal(c.book({}), "");
});

test("article quotes the title and lists the publication", () => {
  assert.equal(
    c.article({ author: "Cal Newport", title: "On Depth", siteName: "Study Hacks", url: "https://x.test/a" }),
    'Cal Newport, "On Depth", Study Hacks, https://x.test/a.'
  );
});

test("pages normalises singular and range references", () => {
  assert.equal(c.pages("42"), "p. 42");
  assert.equal(c.pages("42-44"), "pp. 42-44");
  assert.equal(c.pages("pp. 42-44"), "pp. 42-44");
  assert.equal(c.pages("page 7"), "p. 7");
  assert.equal(c.pages(""), "");
  assert.equal(c.pages(null), "");
});

test("format picks the book shape when there is a publisher or a page", () => {
  assert.match(c.format({ title: "T", publisher: "P" }), /\*T\*/);
  assert.match(c.format({ title: "T", page: "9" }), /\*T\*/);
});

test("format picks the article shape otherwise", () => {
  assert.match(c.format({ title: "T", url: "https://x.test" }), /"T"/);
});

test("format honours an explicit kind", () => {
  assert.match(c.format({ title: "T", publisher: "P" }, "article"), /"T"/);
  assert.match(c.format({ title: "T", url: "u" }, "book"), /\*T\*/);
});

test("format ends with exactly one full stop", () => {
  const out = c.format({ author: "A", title: "T.", url: "u" });
  assert.ok(out.endsWith("."));
  assert.ok(!out.endsWith(".."));
});

test("toFields produces sparse front-matter values", () => {
  const f = c.toFields({ author: "A", title: "T", page: 42 });
  assert.equal(f.author, "A");
  assert.equal(f.work, "T");
  assert.equal(f.page, "42");
  assert.equal(f.publisher, "");
});

test("toFields tolerates an empty object", () => {
  assert.doesNotThrow(() => c.toFields());
  assert.equal(c.toFields().author, "");
});
