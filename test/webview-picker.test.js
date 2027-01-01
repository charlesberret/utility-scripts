"use strict";
/**
 * Exercises the HTML page that `runtime/ui.highlightInWebView` injects into a
 * Scriptable WebView.
 *
 * The page is the one piece of UI logic in this repo that can be tested off
 * device: it is plain HTML and JS, so it runs in headless Chromium. The
 * Scriptable side of the bridge (completion()) is stubbed the same way
 * Scriptable injects it.
 */
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  chromium = null;
}

/**
 * Pull the page out of ui.js and build it exactly as Scriptable receives it.
 *
 * The template literal is *evaluated*, not string-substituted: reading the raw
 * source between the backticks would skip escape processing, so `\n` inside the
 * page's own JS would stay a literal backslash-n and the test would be checking
 * a page that never ships.
 */
function buildPage(paragraphs) {
  const src = fs.readFileSync(path.join(__dirname, "..", "ios", "runtime", "ui.js"), "utf8");
  const m = src.match(/const html = (`[\s\S]*?`);\n/);
  if (!m) throw new Error("could not find the html template in ui.js");
  const data = JSON.stringify(paragraphs);
  // eslint-disable-next-line no-new-func
  return new Function("data", `return ${m[1]};`)(data);
}

const PARAS = ["First paragraph here.", "Second paragraph here.", "Third paragraph here."];

let browser, page;

before(async () => {
  if (!chromium) return;
  browser = await chromium.launch();
  page = await browser.newPage();
});

after(async () => {
  if (browser) await browser.close();
});

/** Load the page and install the completion bridge exactly as ui.js does. */
async function load(paragraphs) {
  await page.setContent(buildPage(paragraphs || PARAS));
  await page.evaluate(() => {
    window.__reported = undefined;
    window.__report = (v) => { window.__reported = v; };
  });
}

test("page renders one element per paragraph", { skip: !chromium }, async () => {
  await load();
  assert.equal(await page.locator("main p").count(), 3);
  assert.equal((await page.locator("main p").nth(1).textContent()).trim(), PARAS[1]);
});

test("tapping a paragraph selects it and updates the save count", { skip: !chromium }, async () => {
  await load();
  await page.locator("main p").nth(0).click();
  assert.equal(await page.locator("p.on").count(), 1);
  assert.equal((await page.locator("#save").textContent()).trim(), "Save 1");
});

test("tapping twice deselects", { skip: !chromium }, async () => {
  await load();
  const first = page.locator("main p").nth(0);
  await first.click();
  await first.click();
  assert.equal(await page.locator("p.on").count(), 0);
  assert.equal((await page.locator("#save").textContent()).trim(), "Save");
});

test("save reports the selected paragraphs joined by a blank line, in order", { skip: !chromium }, async () => {
  await load();
  await page.locator("main p").nth(2).click();
  await page.locator("main p").nth(0).click();
  await page.locator("#save").click();
  assert.equal(await page.evaluate(() => window.__reported), `${PARAS[0]}\n\n${PARAS[2]}`);
});

test("cancel reports an empty string", { skip: !chromium }, async () => {
  await load();
  await page.locator("main p").nth(0).click();
  await page.locator("#cancel").click();
  assert.equal(await page.evaluate(() => window.__reported), "");
});

test("a hand-made text selection is used when no paragraph is tapped", { skip: !chromium }, async () => {
  await load();
  await page.evaluate(() => {
    const p = document.querySelectorAll("main p")[1];
    const range = document.createRange();
    // Select "Second" from "Second paragraph here."
    range.setStart(p.firstChild, 0);
    range.setEnd(p.firstChild, 6);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await page.locator("#save").click();
  assert.equal(await page.evaluate(() => window.__reported), "Second");
});

test("tapped paragraphs win over a stray selection", { skip: !chromium }, async () => {
  await load();
  await page.locator("main p").nth(0).click();
  await page.evaluate(() => {
    const p = document.querySelectorAll("main p")[1];
    const range = document.createRange();
    range.setStart(p.firstChild, 0);
    range.setEnd(p.firstChild, 6);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await page.locator("#save").click();
  assert.equal(await page.evaluate(() => window.__reported), PARAS[0]);
});

test("a deliberate selection inside a paragraph does not toggle it", { skip: !chromium }, async () => {
  await load();
  // Drag-select within the first paragraph, which fires a click on mouse-up.
  const box = await page.locator("main p").nth(0).boundingBox();
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();
  assert.equal(await page.locator("p.on").count(), 0, "drag-selecting must not select the paragraph");
});

test("the answer survives being reported before the bridge is installed", { skip: !chromium }, async () => {
  // Scriptable may evaluate the bridge after the user has already tapped Save.
  await page.setContent(buildPage(PARAS));
  await page.locator("main p").nth(0).click();
  await page.locator("#save").click();
  const replayed = await page.evaluate(() => {
    let got;
    window.__report = (v) => { got = v; };
    if (typeof window.__result === "string") window.__report(window.__result);
    return got;
  });
  assert.equal(replayed, PARAS[0]);
});

test("the page copes with a single paragraph and with none", { skip: !chromium }, async () => {
  await load(["Only one."]);
  assert.equal(await page.locator("main p").count(), 1);
  await load([]);
  assert.equal(await page.locator("main p").count(), 0);
  await page.locator("#save").click();
  assert.equal(await page.evaluate(() => window.__reported), "");
});

test("paragraph text is inserted as text, not parsed as HTML", { skip: !chromium }, async () => {
  await load(["<img src=x onerror=alert(1)>", "plain"]);
  assert.equal(await page.locator("main p img").count(), 0);
  assert.equal((await page.locator("main p").nth(0).textContent()), "<img src=x onerror=alert(1)>");
});
