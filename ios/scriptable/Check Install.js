// Variables used by Scriptable.
// icon-color: red; icon-glyph: stethoscope;
"use strict";
/**
 * Check Install
 *
 * Run this on the phone when something is not working. It reports, in order:
 * which modules are present, whether the config resolves, whether the
 * destination folder can actually be written to, and whether the pure
 * libraries behave on this device the way they do in the Node test suite.
 *
 * That last group matters because the test suite runs on V8 and the phone runs
 * JavaScriptCore. A regex or string method that differs between them would
 * otherwise show up as a mysteriously wrong note rather than a failed check.
 *
 * It writes nothing except a probe file, which it deletes again.
 */

const MODULES = [
  "capture-kit/lib/text",
  "capture-kit/lib/note",
  "capture-kit/lib/receipt",
  "capture-kit/lib/readability",
  "capture-kit/lib/transcript",
  "capture-kit/lib/citation",
  "capture-kit/runtime/defaults",
  "capture-kit/runtime/io",
  "capture-kit/runtime/ui",
  "capture-kit/runtime/kit",
];

const results = [];

/** Record a check. `detail` is shown whether it passed or failed. */
function record(group, name, ok, detail) {
  results.push({ group, name, ok, detail: detail || "" });
  return ok;
}

/** Run `fn`, recording a pass with its return value or a fail with the error. */
function check(group, name, fn) {
  try {
    const detail = fn();
    return record(group, name, true, typeof detail === "string" ? detail : "");
  } catch (e) {
    return record(group, name, false, e && e.message ? e.message : String(e));
  }
}

/** Assert helper for the self-checks. */
function eq(actual, expected, what) {
  if (actual !== expected) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

async function main() {
  // ---- 1. Modules present and loadable ----------------------------------
  const mods = {};
  for (const m of MODULES) {
    check("Modules", m.replace("capture-kit/", ""), () => {
      const loaded = importModule(m);
      if (!loaded || typeof loaded !== "object") throw new Error("loaded but exported nothing");
      mods[m] = loaded;
      return `${Object.keys(loaded).length} exports`;
    });
  }

  const allModules = MODULES.every((m) => mods[m]);
  if (!allModules) {
    // Nothing further will work. Report and stop rather than cascade failures.
    await report("Install incomplete");
    return;
  }

  const text = mods["capture-kit/lib/text"];
  const note = mods["capture-kit/lib/note"];
  const receipt = mods["capture-kit/lib/receipt"];
  const readability = mods["capture-kit/lib/readability"];
  const transcript = mods["capture-kit/lib/transcript"];
  const citation = mods["capture-kit/lib/citation"];
  const defaults = mods["capture-kit/runtime/defaults"];
  const io = mods["capture-kit/runtime/io"];

  // ---- 2. Config ---------------------------------------------------------
  // A missing config.js is a valid state, not a failure: the defaults are a
  // working Apple Notes setup. Reporting it as a failure would send someone
  // hunting for a problem that is not there.
  let userConfig = {};
  try {
    const loaded = importModule("capture-kit/config");
    if (!loaded || typeof loaded !== "object") throw new Error("exported nothing");
    userConfig = loaded;
    record("Config", "config.js", true, `loaded, ${Object.keys(loaded).length} keys set`);
  } catch (e) {
    record("Config", "config.js", true, "not present; Apple Notes defaults apply");
  }

  let cfg = null;
  check("Config", "resolves", () => {
    const resolved = defaults.resolve(userConfig);
    cfg = resolved.config;
    if (resolved.warnings.length) throw new Error(resolved.warnings.join("; "));
    return `destination: ${cfg.destination}`;
  });
  if (!cfg) cfg = defaults.resolve({}).config;

  record("Config", "destination", true, cfg.destination);
  record("Config", "picker", true, cfg.capture.picker);
  record("Config", "chunk by", true, cfg.capture.chunkBy);

  // ---- 3. Destination reachable and writable -----------------------------
  if (cfg.destination === "notes") {
    record("Destination", "Apple Notes", true, "filed by the Shortcut; nothing to check here");
  } else {
    const section = cfg.destination === "obsidian" ? cfg.obsidian : cfg.markdown;
    if (!section.bookmark) {
      record("Destination", "File Bookmark", true,
        "none set, so files go to Scriptable's own iCloud folder");
    } else {
      check("Destination", `bookmark "${section.bookmark}"`, () => {
        const fm = FileManager.iCloud();
        const p = fm.bookmarkedPath(section.bookmark);
        if (!p) throw new Error("resolved to nothing");
        return p;
      });
    }

    check("Destination", "folder is writable", () => {
      const base = io.resolveBase(cfg);
      io.ensureDir(base.fm, base.dir);
      const probe = base.fm.joinPath(base.dir, ".capture-kit-probe");
      base.fm.writeString(probe, "probe");
      const back = base.fm.readString(probe);
      try { base.fm.remove(probe); } catch (e) { /* leaves a harmless dotfile */ }
      if (back !== "probe") throw new Error("wrote a probe file but read back something else");
      return base.dir;
    });
  }

  if (cfg.destination === "obsidian" && cfg.obsidian.openAfterWrite) {
    record("Destination", "Obsidian auto-open", true, `vault: ${cfg.obsidian.vaultName}`);
  }

  // ---- 4. Library self-checks (V8 vs JavaScriptCore) ---------------------
  check("Self-check", "OCR rejoins wrapped lines", () => {
    eq(text.normalizeOcr("The quick brown fox jumped\nover the lazy dog."),
       "The quick brown fox jumped over the lazy dog.", "normalizeOcr");
  });

  check("Self-check", "OCR repairs hyphen splits", () => {
    eq(text.normalizeOcr("It was a re-\nmarkable thing."), "It was a remarkable thing.", "hyphen split");
    eq(text.normalizeOcr("Anglo-\nSaxon runes."), "Anglo-Saxon runes.", "proper noun hyphen");
  });

  check("Self-check", "OCR drops page furniture", () => {
    eq(text.normalizeOcr("142\n\nReal prose here."), "Real prose here.", "folio stripping");
  });

  check("Self-check", "sentence splitting respects abbreviations", () => {
    const out = text.splitSentences("Dr. Smith arrived. He waited.");
    eq(out.length, 2, "sentence count");
    eq(out[0], "Dr. Smith arrived.", "first sentence");
  });

  check("Self-check", "note filenames and slugs", () => {
    eq(note.slugify("On Method: A Study!"), "on-method-a-study", "slugify");
    eq(note.filename({ title: "On Method", date: new Date(2026, 11, 30) }),
       "2026-12-30-on-method.md", "filename");
  });

  check("Self-check", "dates use local time, not UTC", () => {
    // An 11pm capture must not be filed under tomorrow.
    eq(note.isoDate(new Date(2026, 11, 30, 23, 30)), "2026-12-30", "isoDate");
  });

  check("Self-check", "YAML quotes ambiguous values", () => {
    eq(note.yamlScalar("true"), '"true"', "boolean-looking string");
    eq(note.yamlScalar("2026-12-30"), '"2026-12-30"', "date-looking string");
    eq(note.yamlScalar("plain title"), "plain title", "plain string");
  });

  check("Self-check", "receipt amount parsing", () => {
    eq(receipt.parseAmount("1,234.56"), 1234.56, "US convention");
    eq(receipt.parseAmount("1.234,56"), 1234.56, "European convention");
  });

  check("Self-check", "receipt total beats line items", () => {
    const p = receipt.parse("SHOP\n12/30/2026\nBig 99.00\nSubtotal 9.75\nTax 0.87\nTOTAL 10.62");
    eq(p.total.value, 10.62, "total");
    eq(p.subtotal.value, 9.75, "subtotal");
  });

  check("Self-check", "CSV escaping", () => {
    eq(receipt.csvField("Blue Bottle, SF"), '"Blue Bottle, SF"', "comma quoting");
  });

  check("Self-check", "HTML to Markdown", () => {
    const md = readability.toMarkdown("<h2>T</h2><p>a <strong>b</strong></p><ul><li>one</li></ul>");
    if (md.indexOf("## T") === -1) throw new Error(`no heading in: ${md}`);
    if (md.indexOf("**b**") === -1) throw new Error(`no bold in: ${md}`);
    if (md.indexOf("- one") === -1) throw new Error(`no list item in: ${md}`);
  });

  check("Self-check", "HTML entity decoding", () => {
    eq(readability.decodeEntities("&mdash;"), readability.decodeEntities("&#8212;"),
       "named and numeric forms must agree");
  });

  check("Self-check", "transcript cleanup", () => {
    eq(transcript.clean("hello comma world period", { paragraphs: false }), "Hello, world.", "spoken punctuation");
  });

  check("Self-check", "action item extraction", () => {
    const items = transcript.actionItems("Remind me to email Sarah. The weather is fine.").items;
    eq(items.length, 1, "item count");
    eq(items[0], "Email Sarah", "item text");
  });

  check("Self-check", "citation formatting", () => {
    eq(citation.format({ author: "A", title: "T", publisher: "P", year: 2016, page: "4-5" }, "book"),
       "A, *T* (P, 2016), pp. 4-5.", "book citation");
    // Regression guard: toFields must not carry a `source` key, or it would
    // overwrite the citation when merged into front matter.
    if (Object.prototype.hasOwnProperty.call(citation.toFields({ url: "u" }), "source")) {
      throw new Error("toFields emits a `source` key, which clobbers the citation");
    }
  });

  check("Self-check", "end-to-end note render", () => {
    const out = note.render({
      title: "T", body: "Body.", source: "https://x.test", tags: ["a"],
      quote: true, date: new Date(2026, 11, 30, 14, 5), frontMatter: true,
    });
    if (out.indexOf("---") !== 0) throw new Error("front matter missing");
    if (out.indexOf("> Body.") === -1) throw new Error("blockquote missing");
    if (/\n{3,}/.test(out)) throw new Error("blank-line runs not collapsed");
  });

  const failed = results.filter((r) => !r.ok).length;
  await report(failed ? `${failed} check${failed === 1 ? "" : "s"} failed` : "All checks passed");
}

/** Show the results as a table in app, or a notification in the background. */
async function report(headline) {
  const failed = results.filter((r) => !r.ok);
  const lines = [headline, ""];
  let group = null;
  for (const r of results) {
    if (r.group !== group) { group = r.group; lines.push(`[${group}]`); }
    lines.push(`${r.ok ? "ok  " : "FAIL"} ${r.name}${r.detail ? ` - ${r.detail}` : ""}`);
  }
  const plain = lines.join("\n");
  console.log(plain);

  if (typeof config !== "undefined" && config.runsInApp) {
    const table = new UITable();
    table.showSeparators = true;

    const head = new UITableRow();
    head.isHeader = true;
    head.addText("Capture Kit", headline);
    table.addRow(head);

    let shown = null;
    for (const r of results) {
      if (r.group !== shown) {
        shown = r.group;
        const g = new UITableRow();
        g.isHeader = true;
        g.addText(r.group);
        table.addRow(g);
      }
      const row = new UITableRow();
      row.height = r.detail ? 56 : 44;
      row.dismissOnSelect = false;
      const mark = row.addText(r.ok ? "\u2713" : "\u2717");
      mark.widthWeight = 8;
      mark.centerAligned();
      const body = row.addText(r.name, r.detail);
      body.widthWeight = 92;
      body.subtitleColor = r.ok ? Color.gray() : Color.red();
      table.addRow(row);
    }

    const copy = new UITableRow();
    copy.dismissOnSelect = false;
    const btn = copy.addButton("Copy this report");
    btn.onTap = () => { Pasteboard.copy(plain); };
    table.addRow(copy);

    await table.present(true);
  } else {
    const n = new Notification();
    n.title = "Capture Kit";
    n.body = failed.length ? `${headline}: ${failed.map((f) => f.name).join(", ")}` : headline;
    await n.schedule();
  }

  Script.setShortcutOutput(plain);
  Script.complete();
}

try {
  await main();
} catch (e) {
  console.error(e);
  record("Checker", "itself crashed", false, e && e.message ? e.message : String(e));
  await report("The checker crashed");
}
