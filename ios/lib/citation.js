"use strict";
/**
 * Build a provenance line for a captured passage.
 *
 * Not a bibliography generator. The goal is a single line you can read six
 * months later and know where the quote came from, in a shape that survives
 * being pasted into a real citation manager later.
 *
 * Pure CommonJS, no Scriptable globals.
 */

/** Join the parts that are present, with the given separator. */
function join(parts, sep) {
  return parts.filter((p) => p !== null && p !== undefined && String(p).trim() !== "")
    .map((p) => String(p).trim())
    .join(sep || ", ");
}

/** Normalize a page reference to `p. 42` or `pp. 42-44`. */
function pages(page) {
  const s = String(page == null ? "" : page).trim();
  if (!s) return "";
  const cleaned = s.replace(/^(?:pages?|pp?\.)\s*/i, "").trim();
  if (!cleaned) return "";
  return /[-\u2013,]/.test(cleaned) ? `pp. ${cleaned}` : `p. ${cleaned}`;
}

/** `Author, *Title* (Publisher, Year), p. 12.` */
function book(f) {
  const o = f || {};
  const title = o.title ? `*${String(o.title).trim()}*` : "";
  const imprint = join([o.publisher, o.year], ", ");
  const head = join([o.author, title], ", ");
  // Chicago sets the imprint in parentheses directly after the title, with no
  // comma before the opening bracket.
  const withImprint = imprint ? join([head, `(${imprint})`], " ") : head;
  const out = join([withImprint, pages(o.page)], ", ");
  return out ? out.replace(/\.?$/, ".") : "";
}

/** `Author, "Title," Publication, Year, url` */
function article(f) {
  const o = f || {};
  const title = o.title ? `"${String(o.title).trim()}"` : "";
  const out = join([o.author, title, o.publication || o.siteName, o.year || o.date, o.url], ", ");
  return out ? out.replace(/\.?$/, ".") : "";
}

/**
 * Format a citation.
 * @param {object} fields
 * @param {"book"|"article"|"auto"} [kind="auto"]
 */
function format(fields, kind) {
  const o = fields || {};
  const k = kind && kind !== "auto" ? kind : (o.publisher || o.page ? "book" : "article");
  return k === "book" ? book(o) : article(o);
}

/**
 * Bibliographic front-matter fields for a captured passage, sparse so
 * `note.frontMatter` can drop what is missing.
 *
 * Deliberately does NOT include a `source` key. Callers merge this into the
 * front matter as `extra`, which is applied over the note's own fields, so a
 * `source` here would overwrite the formatted citation with an empty string.
 * The citation line is passed separately, as `source`.
 */
function toFields(f) {
  const o = f || {};
  return {
    author: o.author || "",
    work: o.title || "",
    publisher: o.publisher || "",
    year: o.year || "",
    page: o.page ? String(o.page) : "",
  };
}

module.exports = { format, book, article, pages, toFields, join };
