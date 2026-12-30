"use strict";
/**
 * On-device prompts and pickers.
 *
 * Touches Scriptable globals (UITable, Alert, WebView, Notification) and so is
 * not covered by the Node test suite.
 *
 * Everything here must tolerate running with no UI at all: when a Shortcut runs
 * a script in the background, `config.runsInApp` is false and presenting a view
 * silently hangs. Each function checks and degrades instead.
 */

const text = importModule("capture-kit/lib/text");

/** True when we are allowed to put something on screen. */
function canPresent() {
  return typeof config !== "undefined" && config.runsInApp;
}

/** Banner notification. Safe to call from anywhere. */
async function notify(title, body, opts) {
  try {
    const n = new Notification();
    n.title = title;
    if (body) n.body = body;
    if (opts && opts.openURL) n.openURL = opts.openURL;
    await n.schedule();
  } catch (e) {
    console.log(`${title}: ${body || ""}`);
  }
}

/** Single-choice sheet. Returns the chosen string, or null if cancelled. */
async function choose(title, options, opts) {
  if (!canPresent()) return (opts && opts.fallback) || null;
  const a = new Alert();
  a.title = title;
  if (opts && opts.message) a.message = opts.message;
  for (const o of options) a.addAction(o);
  a.addCancelAction("Cancel");
  const i = await a.presentSheet();
  return i === -1 ? null : options[i];
}

/** Yes/no. Returns a boolean. */
async function confirm(title, message, confirmLabel) {
  if (!canPresent()) return true;
  const a = new Alert();
  a.title = title;
  if (message) a.message = message;
  a.addAction(confirmLabel || "OK");
  a.addCancelAction("Cancel");
  return (await a.presentAlert()) !== -1;
}

/**
 * Prompt for several short values at once.
 * @param {string} title
 * @param {{key: string, label: string, value?: string, keyboard?: string}[]} fields
 * @returns {Promise<Record<string,string>|null>} null if cancelled
 */
async function askFields(title, fields, opts) {
  if (!canPresent()) {
    const out = {};
    for (const f of fields) out[f.key] = f.value || "";
    return out;
  }
  const a = new Alert();
  a.title = title;
  if (opts && opts.message) a.message = opts.message;
  for (const f of fields) {
    const tf = a.addTextField(f.label, f.value || "");
    if (f.keyboard === "number" && tf) {
      try { tf.setNumberPadKeyboard(); } catch (e) { /* older Scriptable */ }
    }
  }
  a.addAction("Save");
  a.addCancelAction("Cancel");
  const i = await a.presentAlert();
  if (i === -1) return null;
  const out = {};
  fields.forEach((f, idx) => { out[f.key] = a.textFieldValue(idx); });
  return out;
}

/**
 * Tap-to-toggle list of chunks. This is the "highlight the part I want" step.
 *
 * Returns the chunks the user left selected, in document order. Scriptable
 * presents a Done button in the navigation bar, and `present()` resolves when
 * the view is dismissed, so the selection is read from the closure afterwards.
 *
 * @param {string[]} chunks
 * @param {{title?: string, preselect?: boolean}} [opts]
 * @returns {Promise<string[]>}
 */
async function pickChunks(chunks, opts) {
  const o = opts || {};
  if (!chunks.length) return [];
  if (!canPresent()) return chunks.slice();

  const selected = chunks.map(() => !!o.preselect);
  let cancelled = false;

  const table = new UITable();
  table.showSeparators = true;

  const render = () => {
    table.removeAllRows();

    const header = new UITableRow();
    header.isHeader = true;
    const count = selected.filter(Boolean).length;
    header.addText(
      cancelled ? "Cancelled" : (o.title || "Tap to select"),
      cancelled ? "Tap Done to close without saving" : `${count} of ${chunks.length} selected — tap Done when finished`
    );
    table.addRow(header);

    const controls = new UITableRow();
    controls.dismissOnSelect = false;
    const all = controls.addButton(count === chunks.length ? "Clear all" : "Select all");
    all.onTap = () => {
      const target = count !== chunks.length;
      for (let i = 0; i < selected.length; i++) selected[i] = target;
      render();
      table.reload();
    };
    // A presented UITable cannot be dismissed from code, so Cancel marks the
    // run as abandoned and the header tells the user to tap Done.
    const cancel = controls.addButton(cancelled ? "Undo cancel" : "Cancel");
    cancel.onTap = () => {
      cancelled = !cancelled;
      if (cancelled) for (let i = 0; i < selected.length; i++) selected[i] = false;
      render();
      table.reload();
    };
    table.addRow(controls);

    chunks.forEach((c, i) => {
      const row = new UITableRow();
      row.dismissOnSelect = false;
      row.height = 58;
      const mark = row.addText(selected[i] ? "\u25C9" : "\u25CB");
      mark.widthWeight = 8;
      mark.centerAligned();
      const body = row.addText(text.label(c, 90), `${text.wordCount(c)} words`);
      body.widthWeight = 92;
      body.subtitleColor = Color.gray();
      row.onSelect = () => {
        selected[i] = !selected[i];
        render();
        table.reload();
      };
      table.addRow(row);
    });
  };

  render();
  await table.present(true);
  if (cancelled) return [];
  return chunks.filter((_, i) => selected[i]);
}

/**
 * Web view that allows real iOS text selection, for picking part of a
 * paragraph. Paragraphs can also be tapped to toggle, as in the table picker.
 *
 * `evaluateJavaScript(js, true)` resolves when the page calls `completion()`,
 * so the page drives when we get an answer. `present()` is deliberately not
 * awaited: awaiting it would block until the view is dismissed, which happens
 * after the page has already reported the selection.
 *
 * @param {string} body  normalized text
 * @returns {Promise<string>} the chosen text, empty if cancelled
 */
async function highlightInWebView(body) {
  if (!canPresent()) return body;

  const paragraphs = text.splitParagraphs(body);
  const data = JSON.stringify(paragraphs);
  const html = `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>
  :root { color-scheme: light dark; }
  body { font: -apple-system-body, -apple-system, system-ui, sans-serif;
         margin: 0; padding: 0 0 92px; line-height: 1.5;
         background: Canvas; color: CanvasText; }
  header { position: sticky; top: 0; padding: 12px 16px; backdrop-filter: blur(12px);
           background: color-mix(in srgb, Canvas 82%, transparent);
           border-bottom: 1px solid color-mix(in srgb, CanvasText 14%, transparent);
           font-size: 15px; font-weight: 600; }
  header small { display: block; font-weight: 400; opacity: .6; margin-top: 2px; }
  p { margin: 0; padding: 14px 16px; border-bottom: 1px solid color-mix(in srgb, CanvasText 10%, transparent);
      -webkit-user-select: text; user-select: text; }
  p.on { background: color-mix(in srgb, Highlight 24%, Canvas);
         box-shadow: inset 3px 0 0 Highlight; }
  footer { position: fixed; left: 0; right: 0; bottom: 0; display: flex; gap: 10px;
           padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
           background: color-mix(in srgb, Canvas 92%, transparent);
           border-top: 1px solid color-mix(in srgb, CanvasText 14%, transparent); }
  button { flex: 1; font: inherit; font-weight: 600; padding: 13px; border: 0;
           border-radius: 11px; background: Highlight; color: HighlightText; }
  button.ghost { background: color-mix(in srgb, CanvasText 10%, transparent); color: CanvasText; }
</style></head><body>
<header>Tap paragraphs to select<small>Or select text by hand, then Save selection</small></header>
<main id="m"></main>
<footer>
  <button class="ghost" id="cancel">Cancel</button>
  <button id="save">Save</button>
</footer>
<script>
  var paras = ${data};
  var m = document.getElementById("m");
  paras.forEach(function (t, i) {
    var p = document.createElement("p");
    p.textContent = t;
    p.dataset.i = String(i);
    p.addEventListener("click", function (e) {
      // A deliberate text selection must not be clobbered by the tap handler.
      var sel = window.getSelection();
      if (sel && String(sel).trim().length > 1) return;
      p.classList.toggle("on");
      sync();
    });
    m.appendChild(p);
  });
  function chosen() {
    return Array.prototype.slice.call(document.querySelectorAll("p.on"))
      .map(function (p) { return p.textContent; });
  }
  function sync() {
    var n = chosen().length;
    document.getElementById("save").textContent = n ? "Save " + n : "Save";
  }
  // Scriptable injects completion() only into the scope of the script passed to
  // evaluateJavaScript, not into this page. So the page parks its answer on
  // window and calls the bridge if it has already been installed; whichever of
  // the two happens second delivers the value.
  function report(value) {
    window.__result = value;
    if (typeof window.__report === "function") window.__report(value);
  }
  document.getElementById("save").addEventListener("click", function () {
    var sel = window.getSelection();
    var manual = sel ? String(sel).trim() : "";
    var picked = chosen();
    // A hand-made selection wins when no paragraph has been tapped.
    report(picked.length ? picked.join("\\n\\n") : manual);
  });
  document.getElementById("cancel").addEventListener("click", function () { report(""); });
  sync();
</script></body></html>`;

  const view = new WebView();
  await view.loadHTML(html);
  // Not awaited on purpose: present() resolves only when the view is dismissed,
  // which happens after the page has already reported its selection.
  view.present(true);
  const bridge = `
    window.__report = completion;
    if (typeof window.__result === "string") completion(window.__result);
  `;
  const picked = await view.evaluateJavaScript(bridge, true);
  return typeof picked === "string" ? picked : "";
}

/**
 * Show the parsed receipt and let the user fix anything that looks wrong.
 * Fields the parser is unsure about are listed first in the message.
 *
 * @param {object} parsed output of lib/receipt.parse
 * @param {object} cfg
 * @returns {Promise<object|null>} flat corrected values, or null if cancelled
 */
async function confirmReceipt(parsed, cfg) {
  const parsedDay = isoDay(parsed.date.value);
  const seed = {
    vendor: parsed.vendor.value || "",
    date: parsedDay,
    total: parsed.total.value === null ? "" : String(parsed.total.value.toFixed(2)),
    currency: parsed.currency.value || cfg.receipt.defaultCurrency,
  };

  const message = parsed.needsReview.length
    ? `Check ${parsed.needsReview.join(", ")} \u2014 OCR was unsure.`
    : "Parsed cleanly. Edit anything that looks wrong.";

  const answers = await askFields("Receipt", [
    { key: "vendor", label: "Vendor", value: seed.vendor },
    { key: "date", label: "Date (YYYY-MM-DD)", value: seed.date },
    { key: "total", label: "Total", value: seed.total, keyboard: "number" },
    { key: "currency", label: "Currency", value: seed.currency },
  ], { message });
  if (!answers) return null;

  const category = await choose("Category", cfg.receipt.categories, { fallback: "other" });
  if (category === null) return null;

  return {
    vendor: answers.vendor.trim(),
    date: answers.date.trim(),
    total: Number(String(answers.total).replace(/[^0-9.-]/g, "")) || 0,
    currency: (answers.currency || "").trim().toUpperCase(),
    category,
  };
}

/** `YYYY-MM-DD` for a Date, or today's date when it is null. */
function isoDay(d) {
  const t = d instanceof Date ? d : new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
}

module.exports = {
  canPresent, notify, choose, confirm, askFields,
  pickChunks, highlightInWebView, confirmReceipt,
};
