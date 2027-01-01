// Variables used by Scriptable.
// icon-color: blue; icon-glyph: highlighter;
"use strict";
/**
 * Capture Text
 *
 * Takes OCR text from a Shortcut, lets you pick the part worth keeping, and
 * files it. Run from the "Capture Text" Shortcut, which supplies the camera
 * and Apple's Vision OCR.
 *
 * In:  OCR text, as the Run Script action's parameter or text input.
 * Out: the rendered note when the destination is Apple Notes, otherwise an
 *      empty string once the file has been written.
 *
 * See ios/shortcuts/RECIPES.md for the Shortcut this pairs with.
 */

const kit = importModule("capture-kit/runtime/kit");

async function main() {
  const K = await kit.boot();
  const c = K.cfg.capture;

  const raw = K.inputText();
  if (!raw.trim()) {
    await K.fail("No text came through from the Shortcut. Check that Run Script passes the OCR result as its parameter.");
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
    const picked = await K.ui.pickChunks(chunks, { title: "Keep which parts?" });
    body = picked.join("\n\n");
  }

  if (!body.trim()) {
    // Cancelled, or nothing selected. Not an error.
    Script.setShortcutOutput("");
    await K.ui.notify("Nothing saved", "No text was selected.");
    K.done();
    return;
  }

  await K.deliver({
    title: K.text.label(body, 60),
    body,
    tags: c.tags,
    quote: c.quote,
    prefix: "capture",
    extra: { words: K.text.wordCount(body) },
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
