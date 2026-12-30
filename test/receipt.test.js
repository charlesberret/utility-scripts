"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const r = require("../ios/lib/receipt.js");

const CAFE = `BLUE BOTTLE COFFEE
66 Mint St
San Francisco, CA
415-555-0134

Order #4417
12/30/2026  09:14

Latte            5.50
Croissant        4.25
Subtotal         9.75
Tax              0.87
TOTAL           10.62
VISA ****1234
Thank you!`;

test("parseAmount reads the US decimal convention", () => {
  assert.equal(r.parseAmount("1,234.56"), 1234.56);
  assert.equal(r.parseAmount("10.62"), 10.62);
  assert.equal(r.parseAmount("7"), 7);
});

test("parseAmount reads the European decimal convention", () => {
  assert.equal(r.parseAmount("1.234,56"), 1234.56);
  assert.equal(r.parseAmount("3,00"), 3);
});

test("parseAmount treats a thousands separator as such, not a decimal", () => {
  assert.equal(r.parseAmount("1,234"), 1234);
  assert.equal(r.parseAmount("12.345"), 12345);
});

test("amountsIn finds every money token on a line", () => {
  assert.deepEqual(r.amountsIn("Latte 5.50 Tax 0.87").map((a) => a.value), [5.5, 0.87]);
  assert.deepEqual(r.amountsIn("TOTAL $10.62").map((a) => a.value), [10.62]);
  assert.deepEqual(r.amountsIn("no money here").map((a) => a.value), []);
});

test("findTotal prefers the labelled grand total over larger line items", () => {
  const t = r.findTotal(["Big item 99.00", "Subtotal 99.00", "TOTAL 12.00"]);
  assert.equal(t.value, 12);
});

test("findTotal ignores subtotal, tax and tip lines", () => {
  const t = r.findTotal(["Subtotal 9.75", "Tax 0.87", "Tip 2.00", "Total Due 12.62"]);
  assert.equal(t.value, 12.62);
  assert.equal(t.confidence, "high");
});

test("findTotal reads a value on the line after a bare label", () => {
  assert.equal(r.findTotal(["AMOUNT DUE", "43.19"]).value, 43.19);
});

test("findTotal falls back to the largest amount and says so", () => {
  const t = r.findTotal(["Coffee 4.00", "Cake 6.50"]);
  assert.equal(t.value, 6.5);
  assert.equal(t.confidence, "low");
});

test("findTotal reports nothing rather than guessing from no amounts", () => {
  const t = r.findTotal(["Thank you", "Come again"]);
  assert.equal(t.value, null);
  assert.equal(t.confidence, "none");
});

test("findVendor skips addresses, phone numbers and receipt furniture", () => {
  assert.equal(r.findVendor(["RECEIPT", "66 Mint St", "415-555-0134", "Blue Bottle"]).value, "Blue Bottle");
});

test("findVendor takes the first plausible line", () => {
  assert.equal(r.findVendor(CAFE.split("\n")).value, "BLUE BOTTLE COFFEE");
});

test("detectCurrency reads an ISO code or a symbol", () => {
  assert.equal(r.detectCurrency("Total 10.00 EUR").value, "EUR");
  assert.equal(r.detectCurrency("Total $10.00").value, "USD");
  assert.equal(r.detectCurrency("Total \u00A310.00").value, "GBP");
  assert.equal(r.detectCurrency("Total 10.00").value, null);
});

test("monthNumber handles names, abbreviations and Sept", () => {
  assert.equal(r.monthNumber("December"), 12);
  assert.equal(r.monthNumber("Dec."), 12);
  assert.equal(r.monthNumber("Sept"), 9);
  assert.equal(r.monthNumber("nope"), 0);
});

test("findDate prefers an unambiguous ISO date", () => {
  const d = r.findDate("Issued 2026-03-04 at 09:00");
  assert.equal(d.value.getMonth(), 2);
  assert.equal(d.value.getDate(), 4);
  assert.equal(d.confidence, "high");
});

test("findDate resolves a slashed date when one field exceeds 12", () => {
  const d = r.findDate("25/12/2026");
  assert.equal(d.value.getMonth(), 11);
  assert.equal(d.value.getDate(), 25);
  assert.equal(d.confidence, "medium");
});

test("findDate flags a genuinely ambiguous slashed date as low confidence", () => {
  const d = r.findDate("03/04/2026");
  assert.equal(d.confidence, "low");
  assert.equal(d.value.getMonth(), 2); // US reading by default
});

test("findDate honours dayFirst when told", () => {
  const d = r.findDate("03/04/2026", { dayFirst: true });
  assert.equal(d.value.getMonth(), 3);
  assert.equal(d.value.getDate(), 3);
});

test("findDate rejects an impossible date", () => {
  assert.equal(r.findDate("2026-13-45").value, null);
});

test("findDate builds dates at local noon so no timezone shifts the day", () => {
  assert.equal(r.findDate("2026-03-04").value.getHours(), 12);
});

test("parse extracts every field from a real-shaped receipt", () => {
  const p = r.parse(CAFE);
  assert.equal(p.vendor.value, "BLUE BOTTLE COFFEE");
  assert.equal(p.total.value, 10.62);
  assert.equal(p.subtotal.value, 9.75);
  assert.equal(p.tax.value, 0.87);
  assert.equal(p.date.value.getDate(), 30);
});

test("parse promotes confidence when subtotal plus tax equals the total", () => {
  const p = r.parse(CAFE);
  assert.equal(p.total.confidence, "high");
  assert.deepEqual(p.needsReview, []);
});

test("parse lists fields needing review when they are missing or guessed", () => {
  const p = r.parse("Some shop\nCoffee 4.00");
  assert.ok(p.needsReview.includes("date"));
  assert.ok(p.needsReview.includes("total"));
});

test("parse survives empty input without throwing", () => {
  const p = r.parse("");
  assert.equal(p.total.value, null);
  assert.deepEqual(p.needsReview.sort(), ["date", "total", "vendor"]);
});

test("csvField quotes only what RFC 4180 requires", () => {
  assert.equal(r.csvField("plain"), "plain");
  assert.equal(r.csvField("has,comma"), '"has,comma"');
  assert.equal(r.csvField('has"quote'), '"has""quote"');
  assert.equal(r.csvField("has\nnewline"), '"has\nnewline"');
  assert.equal(r.csvField(null), "");
});

test("toCsvRow writes fixed columns, money to two places and dates as ISO", () => {
  const row = r.toCsvRow({
    date: new Date(2026, 11, 30), vendor: "Blue Bottle, SF", total: 10.6,
    currency: "USD", category: "coffee", note: "", captured: "2026-12-30 09:14",
  });
  assert.equal(row, '2026-12-30,"Blue Bottle, SF",10.60,USD,coffee,,2026-12-30 09:14');
});

test("toCsvRow leaves missing columns empty rather than writing undefined", () => {
  assert.equal(r.toCsvRow({ vendor: "X" }), ",X,,,,,");
});
