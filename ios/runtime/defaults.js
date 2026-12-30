"use strict";
/**
 * Default configuration and the deep-merge used to layer the user's
 * `config.js` on top of it.
 *
 * Kept free of Scriptable globals so the merge logic is unit-tested.
 */

const DEFAULTS = {
  destination: "notes",
  notes: { mode: "append", noteName: "Inbox", folder: "Notes" },
  markdown: { bookmark: "", subdir: "captures" },
  obsidian: { bookmark: "", vaultName: "", subdir: "Inbox", openAfterWrite: false },
  capture: {
    chunkBy: "paragraph", picker: "table", repairLineBreaks: true,
    dropPageFurniture: true, asciiQuotes: true, quote: true, tags: ["capture"],
  },
  passage: { askEveryTime: false, tags: ["reading", "passage"] },
  url: { links: true, images: false, fullText: true, tags: ["read-later"] },
  receipt: {
    csvPath: "expenses.csv", dayFirst: false,
    categories: ["meals", "coffee", "travel", "transit", "lodging", "supplies", "software", "other"],
    alsoWriteNote: false, defaultCurrency: "USD",
  },
  voice: { spokenPunctuation: true, removeFillers: false, extractActionItems: true, tags: ["voice"] },
  notifyOnSave: true,
};

/** True for a plain object, as opposed to an array, null or a class instance. */
function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v) &&
    (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}

/**
 * Recursively merge `override` onto `base`, without mutating either.
 * Arrays are replaced wholesale, not concatenated: a user who lists two tags
 * means those two, not those two plus the defaults.
 */
function merge(base, override) {
  if (!isPlainObject(override)) return override === undefined ? base : override;
  const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
  for (const k of Object.keys(override)) {
    const o = override[k];
    if (o === undefined) continue;
    out[k] = isPlainObject(o) && isPlainObject(base && base[k]) ? merge(base[k], o) : o;
  }
  return out;
}

/** Known destinations, so a typo fails loudly instead of silently. */
const DESTINATIONS = ["notes", "markdown", "obsidian"];

/**
 * Merge user config over the defaults and check the values that would
 * otherwise fail deep inside a write.
 * @param {object} [user]
 * @returns {{config: object, warnings: string[]}}
 */
function resolve(user) {
  const config = merge(DEFAULTS, user || {});
  const warnings = [];

  if (DESTINATIONS.indexOf(config.destination) === -1) {
    warnings.push(`destination "${config.destination}" is not one of ${DESTINATIONS.join(", ")}; falling back to "notes"`);
    config.destination = "notes";
  }
  if (["paragraph", "sentence", "line"].indexOf(config.capture.chunkBy) === -1) {
    warnings.push(`capture.chunkBy "${config.capture.chunkBy}" is not paragraph, sentence or line; using paragraph`);
    config.capture.chunkBy = "paragraph";
  }
  if (["table", "webview"].indexOf(config.capture.picker) === -1) {
    warnings.push(`capture.picker "${config.capture.picker}" is not table or webview; using table`);
    config.capture.picker = "table";
  }
  if (config.destination === "obsidian" && config.obsidian.openAfterWrite && !config.obsidian.vaultName) {
    warnings.push("obsidian.openAfterWrite needs obsidian.vaultName; the note will be written but not opened");
    config.obsidian.openAfterWrite = false;
  }
  return { config, warnings };
}

module.exports = { DEFAULTS, DESTINATIONS, merge, isPlainObject, resolve };
