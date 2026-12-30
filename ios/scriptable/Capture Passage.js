// Variables used by Scriptable.
// icon-color: deep-purple; icon-glyph: book-open;
"use strict";
/**
 * Capture Passage
 *
 * The reading-notes version of Capture Text: same OCR pick, but it asks for
 * author, work and page, writes a citation line, and remembers your answers so
 * the next passage from the same book needs only a new page number.
 *
 * In:  OCR text from the Shortcut.
 * Out: note text for Apple Notes, or an empty string once a file is written.
 */

const kit = importModule("capture-kit/runtime/kit");

async function main() {
  const K = await kit.boot();
  const c = K.cfg.capture;
  const p = K.cfg.passage;

  const raw = K.inputText();
  if (!raw.trim()) {
    await K.fail("No text came through from the Shortcut.");
    return;
  }

  const cleaned = K.text.normalizeOcr(raw, {
    unwrap: c.repairLineBreaks,
    dropChrome: c.dropPageFurniture,
    ascii: c.asciiQuotes,
  });

  let body;
  if (c.picker === "webview") {
    body = await K.ui.highlightInWebView(cleaned);
  } else {
    const chunks = K.text.chunk(cleaned, c.chunkBy);
    body = (await K.ui.pickChunks(chunks, { title: "Which passage?" })).join("\n\n");
  }
  if (!body.trim()) {
    Script.setShortcutOutput("");
    await K.ui.notify("Nothing saved", "No passage was selected.");
    K.done();
    return;
  }

  // Reuse the last book unless the config says to ask from scratch each time.
  const last = p.askEveryTime ? {} : K.io.readState("last-source", {});
  const answers = await K.ui.askFields("Source", [
    { key: "author", label: "Author", value: last.author || "" },
    { key: "title", label: "Work", value: last.title || "" },
    { key: "publisher", label: "Publisher (optional)", value: last.publisher || "" },
    { key: "year", label: "Year (optional)", value: last.year || "" },
    { key: "page", label: "Page", value: "" },
  ], { message: "Leave blank to skip a field." });

  if (!answers) {
    Script.setShortcutOutput("");
    await K.ui.notify("Nothing saved", "Cancelled at the source prompt.");
    K.done();
    return;
  }

  // Remember everything except the page, which changes with every passage.
  K.io.writeState("last-source", {
    author: answers.author, title: answers.title,
    publisher: answers.publisher, year: answers.year,
  });

  const cite = K.citation.format(answers, "book");
  const noteTitle = answers.title
    ? `${answers.title}${answers.page ? `, ${K.citation.pages(answers.page)}` : ""}`
    : K.text.label(body, 60);

  await K.deliver({
    title: noteTitle,
    body,
    source: cite || undefined,
    tags: p.tags,
    quote: true,
    prefix: "passage",
    extra: Object.assign(K.citation.toFields(answers), { words: K.text.wordCount(body) }),
  });
  K.done();
}

// A thrown error would otherwise surface in Shortcuts as a raw stack trace and
// leave the Shortcut's own output unset. Route it through the kit's reporter.
try {
  await main();
} catch (e) {
  console.error(e);
  try {
    const K = await kit.boot();
    await K.fail("Unexpected error", e);
  } catch (_) {
    // The kit itself failed to load; at least leave Shortcuts a clean output.
    Script.setShortcutOutput("");
    Script.complete();
  }
}
