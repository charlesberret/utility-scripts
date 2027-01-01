"use strict";
/**
 * OCR text repair and chunking.
 *
 * Apple's Vision OCR returns one string with a newline per *visual* line, so a
 * paragraph from a book arrives pre-broken at the page's right margin and words
 * split across lines keep their hyphens. Everything here exists to undo that
 * and then cut the result into pieces a person can tap.
 *
 * Pure CommonJS, no Scriptable globals: `require`-able by the Node tests.
 */

/** Characters Vision emits that are awkward in Markdown or in a filename. */
const SMART_MAP = {
  "\u2018": "'", "\u2019": "'", "\u201A": "'", "\u201B": "'",
  "\u201C": '"', "\u201D": '"', "\u201E": '"', "\u201F": '"',
  "\u2013": "-", "\u2014": "--", "\u2015": "--",
  "\uFB00": "ff", "\uFB01": "fi", "\uFB02": "fl", "\uFB03": "ffi", "\uFB04": "ffl",
  "\u00A0": " ", "\u2007": " ", "\u202F": " ", "\u2009": " ",
};

/** Replace typographic characters with ASCII equivalents. */
function unsmarten(s) {
  return String(s).replace(/[\u2018-\u201F\u2013-\u2015\uFB00-\uFB04\u00A0\u2007\u202F\u2009]/g, (c) => SMART_MAP[c] || c);
}

/**
 * True when `line` looks like a running header, folio or page number rather
 * than prose: a bare number, a roman numeral, or a short all-caps line.
 */
function isChrome(line) {
  const t = line.trim();
  if (!t) return false;
  if (/^[-–—\s]*\d{1,4}[-–—\s]*$/.test(t)) return true;          // 12   |   - 12 -
  if (/^[ivxlcdm]{1,7}$/i.test(t) && t.length <= 7) return true;  // xiv
  if (t.length <= 40 && /^[^a-z]*$/.test(t) && /[A-Z]{3,}/.test(t)) return true; // CHAPTER FOUR
  return false;
}

/**
 * Join the visual lines of one paragraph back into a single line.
 *
 * A line ending in a hyphen is treated as a split word and rejoined without
 * the hyphen, unless the next line starts with a capital or the hyphen looks
 * deliberate (`well-` + `known` is left alone only when the following token is
 * lowercase *and* the pair is short, which we cannot know, so we take the
 * common case: drop it).
 */
function unwrap(lines) {
  let out = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (!out) { out = line; continue; }
    if (/[\u2010-\u2014-]$/.test(out)) {
      const next = line;
      // Keep the hyphen when the next fragment is capitalised (a proper noun
      // such as "Anglo-" + "Saxon"), otherwise assume a line-break split.
      out = /^[A-Z]/.test(next) ? out + next : out.replace(/[\u2010-\u2014-]$/, "") + next;
    } else {
      out += " " + line;
    }
  }
  return out;
}

/**
 * Clean a raw OCR dump.
 *
 * @param {string} raw            text straight out of Extract Text from Image
 * @param {object} [opts]
 * @param {boolean} [opts.dropChrome=true]  remove page numbers / running heads
 * @param {boolean} [opts.unwrap=true]      rejoin margin-wrapped lines
 * @param {boolean} [opts.ascii=true]       fold smart quotes and ligatures
 * @returns {string} paragraphs separated by a blank line
 */
function normalizeOcr(raw, opts) {
  const o = Object.assign({ dropChrome: true, unwrap: true, ascii: true }, opts);
  let s = String(raw == null ? "" : raw).replace(/\r\n?/g, "\n");
  if (o.ascii) s = unsmarten(s);
  s = s.replace(/[\t\u000B\f]/g, " ");

  // A blank line, or a line that clearly ends a sentence followed by a line
  // that clearly starts one, marks a paragraph boundary. Vision does not give
  // us indentation reliably, so sentence punctuation is the best signal.
  const rawLines = s.split("\n");
  const kept = o.dropChrome ? rawLines.filter((l) => !isChrome(l)) : rawLines;

  const paras = [];
  let buf = [];
  for (let i = 0; i < kept.length; i++) {
    const line = kept[i];
    if (!line.trim()) {
      if (buf.length) { paras.push(buf); buf = []; }
      continue;
    }
    buf.push(line);
  }
  if (buf.length) paras.push(buf);

  const joined = paras.map((p) => (o.unwrap ? unwrap(p) : p.join("\n").trim()));
  return joined
    .map((p) => p.replace(/[ ]{2,}/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

/** Split normalized text into paragraphs. */
function splitParagraphs(text) {
  return String(text == null ? "" : text)
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Split into non-empty lines. */
function splitLines(text) {
  return String(text == null ? "" : text)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Common abbreviations that must not end a sentence. */
const ABBREV = /\b(?:[A-Z]|Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|cf|ca|approx|Fig|No|Vol|pp|ed|trans)\.$/;

/**
 * Split into sentences. Deliberately conservative: a boundary needs terminal
 * punctuation, optional closing quote/bracket, whitespace, then an opening
 * quote/bracket or capital. Abbreviations above are never treated as ends.
 */
function splitSentences(text) {
  const src = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  if (!src) return [];
  const out = [];
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    if (!/[.!?]/.test(src[i])) continue;
    let j = i + 1;
    while (j < src.length && /["')\]\u2019\u201D]/.test(src[j])) j++;
    if (j >= src.length) break;
    if (!/\s/.test(src[j])) continue;
    let k = j;
    while (k < src.length && /\s/.test(src[k])) k++;
    if (k >= src.length) break;
    if (!/["'(\[\u2018\u201CA-Z0-9]/.test(src[k])) continue;
    const candidate = src.slice(start, j).trim();
    if (ABBREV.test(candidate)) continue;
    out.push(candidate);
    start = k;
    i = k - 1;
  }
  const tail = src.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

/**
 * Cut text into selectable chunks.
 * @param {string} text
 * @param {"paragraph"|"sentence"|"line"} [mode="paragraph"]
 * @returns {string[]}
 */
function chunk(text, mode) {
  switch (mode || "paragraph") {
    case "sentence": return splitSentences(text);
    case "line": return splitLines(text);
    case "paragraph":
    default: return splitParagraphs(text);
  }
}

/** Shorten for a one-line list label, breaking on a word boundary. */
function label(s, max) {
  const n = max || 72;
  const t = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).trimEnd() + "\u2026";
}

/** Rough word count, used for note metadata. */
function wordCount(s) {
  const t = String(s == null ? "" : s).trim();
  return t ? t.split(/\s+/).length : 0;
}

module.exports = {
  normalizeOcr, splitParagraphs, splitLines, splitSentences,
  chunk, label, wordCount, unsmarten, isChrome, unwrap,
};
