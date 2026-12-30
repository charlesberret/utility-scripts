// Variables used by Scriptable.
// icon-color: green; icon-glyph: receipt;
"use strict";
/**
 * Receipt Log
 *
 * Reads an OCR'd receipt, guesses vendor, date and total, shows you what it
 * guessed so you can fix it, then appends a row to a CSV.
 *
 * The parser never pretends to be certain: anything it is unsure about is named
 * in the confirmation prompt, so a wrong guess costs one tap rather than a
 * silently wrong expense log.
 *
 * In:  OCR text from the Shortcut.
 * Out: always an empty string. The CSV is written here; there is nothing for
 *      the Shortcut to file. A per-receipt note is optional, and when the
 *      destination is Apple Notes that note is returned instead.
 */

const kit = importModule("capture-kit/runtime/kit");

async function main() {
  const K = await kit.boot();
  const r = K.cfg.receipt;

  const raw = K.inputText();
  if (!raw.trim()) {
    await K.fail("No text came through from the Shortcut.");
    return;
  }

  const parsed = K.receipt.parse(raw, { dayFirst: r.dayFirst });
  const fields = await K.ui.confirmReceipt(parsed, K.cfg);
  if (!fields) {
    Script.setShortcutOutput("");
    await K.ui.notify("Nothing logged", "Cancelled.");
    K.done();
    return;
  }

  const captured = K.note.stamp(new Date());
  const row = K.receipt.toCsvRow({
    date: fields.date,
    vendor: fields.vendor,
    total: fields.total,
    currency: fields.currency || r.defaultCurrency,
    category: fields.category,
    note: "",
    captured,
  });

  let written;
  try {
    written = K.io.appendCsvRow(K.cfg, r.csvPath, K.receipt.COLUMNS, row);
  } catch (e) {
    await K.fail("Could not write the expense log", e);
    return;
  }

  const money = `${fields.currency || r.defaultCurrency} ${fields.total.toFixed(2)}`;

  if (r.alsoWriteNote) {
    // deliver() handles the Apple Notes case by returning the text to Shortcuts.
    await K.deliver({
      title: `${fields.vendor} \u2014 ${money}`,
      body: [
        `- **Vendor:** ${fields.vendor}`,
        `- **Date:** ${fields.date}`,
        `- **Total:** ${money}`,
        `- **Category:** ${fields.category}`,
        "",
        "<details><summary>OCR text</summary>",
        "",
        "```",
        raw.trim(),
        "```",
        "",
        "</details>",
      ].join("\n"),
      tags: ["receipt", fields.category],
      quote: false,
      prefix: "receipt",
      date: new Date(),
      extra: {
        vendor: fields.vendor, amount: fields.total.toFixed(2),
        currency: fields.currency, category: fields.category, spent_on: fields.date,
      },
    });
  } else {
    Script.setShortcutOutput("");
    if (K.cfg.notifyOnSave) {
      await K.ui.notify(
        written.created ? "Expense log started" : "Expense logged",
        `${fields.vendor} \u2014 ${money} \u2192 ${r.csvPath}`
      );
    }
  }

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
