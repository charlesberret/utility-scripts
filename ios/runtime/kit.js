"use strict";
/**
 * The single import for every entry script.
 *
 *   const kit = importModule("capture-kit/runtime/kit");
 *   const K = await kit.boot();
 *
 * Holds the config, the pure libraries and the on-device helpers, and owns the
 * one decision every script shares: how a finished note reaches its
 * destination.
 *
 * Touches Scriptable globals, so it is not covered by the Node test suite.
 */

const BASE = "capture-kit";

const defaults = importModule(`${BASE}/runtime/defaults`);
const io = importModule(`${BASE}/runtime/io`);
const ui = importModule(`${BASE}/runtime/ui`);

const text = importModule(`${BASE}/lib/text`);
const note = importModule(`${BASE}/lib/note`);
const receipt = importModule(`${BASE}/lib/receipt`);
const readability = importModule(`${BASE}/lib/readability`);
const transcript = importModule(`${BASE}/lib/transcript`);
const citation = importModule(`${BASE}/lib/citation`);

/** Load `config.js` if the user has made one, otherwise run on defaults. */
function loadUserConfig() {
  try {
    return importModule(`${BASE}/config`) || {};
  } catch (e) {
    // No config.js yet. The defaults are a working setup, so carry on.
    return {};
  }
}

/**
 * Text handed in by the Shortcut.
 *
 * Shortcuts delivers a value under different keys depending on which action
 * passed it, so check all of them before falling back to the clipboard.
 * @returns {string}
 */
function inputText() {
  const candidates = [];
  if (typeof args !== "undefined") {
    if (args.plainTexts && args.plainTexts.length) candidates.push(args.plainTexts.join("\n\n"));
    if (typeof args.shortcutParameter === "string") candidates.push(args.shortcutParameter);
    else if (args.shortcutParameter && typeof args.shortcutParameter === "object") {
      // A dictionary parameter: take a `text` key if it has one.
      if (typeof args.shortcutParameter.text === "string") candidates.push(args.shortcutParameter.text);
    }
    if (args.urls && args.urls.length) candidates.push(args.urls.join("\n"));
  }
  for (const c of candidates) if (c && c.trim()) return c;
  return "";
}

/** A URL handed in by the Shortcut or sitting on the clipboard. */
function inputUrl() {
  if (typeof args !== "undefined" && args.urls && args.urls.length) return args.urls[0];
  const t = inputText().trim();
  const m = t.match(/https?:\/\/\S+/);
  if (m) return m[0];
  try {
    const clip = Pasteboard.pasteString();
    const cm = clip && clip.match(/https?:\/\/\S+/);
    if (cm) return cm[0];
  } catch (e) { /* no clipboard access */ }
  return "";
}

/**
 * Boot the kit: resolve config, surface any config warnings once.
 * @returns {Promise<object>}
 */
async function boot() {
  const { config: cfg, warnings } = defaults.resolve(loadUserConfig());
  for (const w of warnings) console.warn(`capture-kit config: ${w}`);
  if (warnings.length && ui.canPresent()) {
    await ui.notify("Capture Kit config", warnings[0]);
  }

  const K = {
    cfg, warnings,
    text, note, receipt, readability, transcript, citation,
    ui, io,
    inputText, inputUrl,
  };

  /**
   * Put a finished note where the config says it goes, then end the script.
   *
   * Apple Notes is written by the Shortcut, so for that destination we hand the
   * rendered text back and let the Shortcut file it. For the file destinations
   * we write the file ourselves and return an empty string, which is what the
   * Shortcut's "If Result is not empty" check keys off to skip its Notes step.
   *
   * @param {object} o
   * @param {string}   o.body
   * @param {string}   [o.title]
   * @param {string}   [o.source]
   * @param {string[]} [o.tags]
   * @param {boolean}  [o.quote]
   * @param {string}   [o.prefix]  filename prefix, e.g. "passage"
   * @param {Record<string, unknown>} [o.extra]  extra front-matter fields
   * @param {Date}     [o.date]
   * @returns {Promise<{destination: string, path: string|null, content: string}>}
   */
  K.deliver = async function deliver(o) {
    const opts = o || {};
    const date = opts.date || new Date();
    const toFile = cfg.destination === "markdown" || cfg.destination === "obsidian";

    const content = note.render({
      title: opts.title,
      body: opts.body,
      source: opts.source,
      tags: opts.tags,
      quote: !!opts.quote,
      date,
      frontMatter: toFile,
      extra: opts.extra,
    });

    if (!toFile) {
      Script.setShortcutOutput(content);
      if (cfg.notifyOnSave) {
        await ui.notify("Saved to Notes", opts.title || text.label(opts.body, 60));
      }
      return { destination: "notes", path: null, content };
    }

    const filename = note.filename({ date, title: opts.title || text.label(opts.body, 40), prefix: opts.prefix });
    const written = io.writeNote(cfg, filename, content);

    // Nothing for the Shortcut to file: the file is already on disk.
    Script.setShortcutOutput("");

    let openURL = null;
    if (cfg.destination === "obsidian" && cfg.obsidian.openAfterWrite && cfg.obsidian.vaultName) {
      const rel = (cfg.obsidian.subdir ? cfg.obsidian.subdir + "/" : "") + filename;
      openURL = io.obsidianOpenUrl(cfg.obsidian.vaultName, rel);
    }
    if (cfg.notifyOnSave) {
      await ui.notify("Saved", `${filename} \u2192 ${written.label}`, openURL ? { openURL } : undefined);
    }
    if (openURL) Safari.open(openURL);

    return { destination: cfg.destination, path: written.path, content };
  };

  /**
   * Report a failure in a way the user will actually see, then end cleanly so
   * the Shortcut does not show a raw stack trace.
   */
  K.fail = async function fail(message, err) {
    const detail = err && err.message ? `${message}: ${err.message}` : message;
    console.error(detail);
    await ui.notify("Capture failed", detail);
    Script.setShortcutOutput("");
    Script.complete();
  };

  /** End the script. */
  K.done = function done() {
    Script.complete();
  };

  return K;
}

module.exports = { boot, inputText, inputUrl, BASE };
