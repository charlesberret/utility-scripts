"use strict";
/**
 * Pull structured fields out of a receipt that has been through OCR.
 *
 * This is heuristic by nature. Every field carries its own confidence so the
 * caller can decide what to show the user for confirmation rather than
 * pretending a guess is a fact.
 *
 * Pure CommonJS, no Scriptable globals.
 */

const CURRENCY_SIGNS = { "$": "USD", "\u20AC": "EUR", "\u00A3": "GBP", "\u00A5": "JPY", "\u20B9": "INR", "\u20A9": "KRW" };
const CURRENCY_CODES = /\b(USD|EUR|GBP|JPY|CAD|AUD|CHF|SEK|NOK|DKK|INR|MXN|BRL|KRW|CNY|NZD)\b/i;

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** Month name or abbreviation to 1-12, or 0 when unrecognised. */
function monthNumber(name) {
  const k = String(name == null ? "" : name).toLowerCase().replace(/\.$/, "");
  return MONTHS[k.slice(0, 4)] || MONTHS[k.slice(0, 3)] || 0;
}

/** Keywords that mark the grand total, strongest first. */
const TOTAL_KEYS = [
  { re: /\b(grand\s*total|amount\s*due|balance\s*due|total\s*due|you\s*paid|card\s*total)\b/i, score: 100 },
  { re: /\btotal\b/i, score: 70 },
  { re: /\b(amount|charged|payment)\b/i, score: 40 },
];
/** Keywords that mean "definitely not the grand total". */
const NOT_TOTAL = /\b(sub\s*-?\s*total|subtotal|tax|vat|gst|hst|pst|tip|gratuity|change|cash|discount|savings|coupon|balance\s*remaining)\b/i;

/**
 * Every money-looking token on a line, as numbers.
 * Handles `1,234.56`, `1.234,56`, `12.50`, `$3`, `3,00 EUR`.
 */
function amountsIn(line) {
  const out = [];
  const re = /(?:[$\u20AC\u00A3\u00A5\u20B9\u20A9]\s*)?(\d{1,3}(?:[.,\u202F\s]\d{3})*(?:[.,]\d{2})|\d+[.,]\d{2}|\d+)(?:\s*(?:USD|EUR|GBP|JPY|CAD|AUD|CHF|SEK|NOK|DKK|INR|MXN|BRL|KRW|CNY|NZD))?/gi;
  let m;
  while ((m = re.exec(line)) !== null) {
    const token = m[1];
    const n = parseAmount(token);
    if (n !== null) out.push({ value: n, raw: m[0].trim(), index: m.index });
  }
  return out;
}

/**
 * Parse one money token. Decides between `,` and `.` as the decimal separator
 * by position: a separator with exactly two digits after it and nothing further
 * is the decimal point.
 */
function parseAmount(token) {
  if (token == null) return null;
  let t = String(token).replace(/[\s\u202F]/g, "");
  const lastDot = t.lastIndexOf(".");
  const lastComma = t.lastIndexOf(",");
  const sep = Math.max(lastDot, lastComma);
  if (sep !== -1 && t.length - sep - 1 === 2) {
    const intPart = t.slice(0, sep).replace(/[.,]/g, "");
    const frac = t.slice(sep + 1);
    t = `${intPart}.${frac}`;
  } else {
    t = t.replace(/[.,]/g, "");
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Detect the currency from a symbol or an ISO code anywhere in the text. */
function detectCurrency(text) {
  const s = String(text == null ? "" : text);
  const code = s.match(CURRENCY_CODES);
  if (code) return { value: code[1].toUpperCase(), confidence: "high" };
  for (const sign of Object.keys(CURRENCY_SIGNS)) {
    if (s.indexOf(sign) !== -1) return { value: CURRENCY_SIGNS[sign], confidence: "medium" };
  }
  return { value: null, confidence: "none" };
}

/** Build a local-noon Date, avoiding any timezone day-shift. */
function mkDate(y, m, d) {
  if (y < 100) y += y < 70 ? 2000 : 1900;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

/**
 * Find the transaction date.
 *
 * `dayFirst` disambiguates `03/04/2026`. When unset, a value over 12 in either
 * position decides it; otherwise the US reading (month first) wins and the
 * confidence drops to "low" to signal the guess.
 *
 * @param {string} text
 * @param {{dayFirst?: boolean}} [opts]
 */
function findDate(text, opts) {
  const s = String(text == null ? "" : text);
  const dayFirst = opts && typeof opts.dayFirst === "boolean" ? opts.dayFirst : null;

  // 2026-12-30 — unambiguous, always preferred.
  let m = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) {
    const d = mkDate(+m[1], +m[2], +m[3]);
    if (d) return { value: d, confidence: "high", raw: m[0] };
  }

  // 30 Dec 2026 / Dec 30, 2026
  m = s.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{2,4})\b/);
  if (m) {
    const mo = monthNumber(m[2]);
    if (mo) {
      const d = mkDate(+m[3], mo, +m[1]);
      if (d) return { value: d, confidence: "high", raw: m[0] };
    }
  }
  m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{2,4})\b/);
  if (m) {
    const mo = monthNumber(m[1]);
    if (mo) {
      const d = mkDate(+m[3], mo, +m[2]);
      if (d) return { value: d, confidence: "high", raw: m[0] };
    }
  }

  // 12/30/2026 or 30.12.2026
  m = s.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3];
    let d = null, conf = "medium";
    if (a > 12 && b <= 12) d = mkDate(y, b, a);
    else if (b > 12 && a <= 12) d = mkDate(y, a, b);
    else if (dayFirst === true) d = mkDate(y, b, a);
    else if (dayFirst === false) d = mkDate(y, a, b);
    else { d = mkDate(y, a, b); conf = "low"; }
    if (d) return { value: d, confidence: conf, raw: m[0] };
  }

  return { value: null, confidence: "none", raw: null };
}

/**
 * Guess the merchant: the first line that reads like a name rather than an
 * address, a phone number, a price or receipt furniture.
 */
function findVendor(lines) {
  const skip = /^(?:receipt|invoice|tax\s*invoice|order|customer\s*copy|merchant\s*copy|thank\s*you|welcome|www\.|https?:|tel[:.]?\s|phone|order\s*#)/i;
  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const t = lines[i].trim();
    if (!t || t.length < 2 || t.length > 48) continue;
    if (skip.test(t)) continue;
    if (/^\d/.test(t)) continue;                       // street number
    if (/\d{3}[-.\s]?\d{3,4}/.test(t)) continue;       // phone
    if (/^[\d\s.,$\u20AC\u00A3-]+$/.test(t)) continue; // pure money/number line
    if (!/[A-Za-z]{2}/.test(t)) continue;
    return { value: t.replace(/\s{2,}/g, " "), confidence: i === 0 ? "medium" : "low", line: i };
  }
  return { value: null, confidence: "none", line: -1 };
}

/** Best amount for a labelled field, scanning the label's line then the next. */
function findLabelled(lines, labelRe, excludeRe) {
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!labelRe.test(line)) continue;
    if (excludeRe && excludeRe.test(line)) continue;
    let amts = amountsIn(line);
    // "TOTAL" alone on its line, value on the next.
    if (!amts.length && i + 1 < lines.length) amts = amountsIn(lines[i + 1]);
    if (!amts.length) continue;
    const pick = amts[amts.length - 1];
    if (!best || pick.value > best.value) best = pick;
  }
  return best;
}

/**
 * Find the grand total.
 *
 * Scores each keyword-bearing line, takes the highest-scoring match, and falls
 * back to the largest amount anywhere when nothing is labelled.
 */
function findTotal(lines) {
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (NOT_TOTAL.test(line) && !/\b(grand\s*total|total\s*due|amount\s*due)\b/i.test(line)) continue;
    for (const k of TOTAL_KEYS) {
      if (!k.re.test(line)) continue;
      let amts = amountsIn(line);
      if (!amts.length && i + 1 < lines.length && !NOT_TOTAL.test(lines[i + 1])) amts = amountsIn(lines[i + 1]);
      if (!amts.length) continue;
      const pick = amts[amts.length - 1];
      const cand = { value: pick.value, raw: pick.raw, score: k.score, line: i };
      if (!best || cand.score > best.score || (cand.score === best.score && cand.line > best.line)) best = cand;
      break;
    }
  }
  if (best) return { value: best.value, confidence: best.score >= 100 ? "high" : best.score >= 70 ? "medium" : "low", raw: best.raw };

  // Nothing labelled: the largest amount on the receipt is the usual answer.
  let max = null;
  for (const line of lines) {
    if (NOT_TOTAL.test(line)) continue;
    for (const a of amountsIn(line)) if (!max || a.value > max.value) max = a;
  }
  return max ? { value: max.value, confidence: "low", raw: max.raw } : { value: null, confidence: "none", raw: null };
}

/**
 * Parse an OCR'd receipt.
 *
 * @param {string} raw
 * @param {{dayFirst?: boolean}} [opts]
 * @returns {{vendor: object, date: object, total: object, subtotal: object,
 *            tax: object, currency: object, needsReview: string[]}}
 */
function parse(raw, opts) {
  const text = String(raw == null ? "" : raw).replace(/\r\n?/g, "\n");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

  const vendor = findVendor(lines);
  const date = findDate(text, opts);
  const total = findTotal(lines);
  const currency = detectCurrency(text);

  const subRaw = findLabelled(lines, /\bsub\s*-?\s*total\b/i);
  const taxRaw = findLabelled(lines, /\b(tax|vat|gst|hst)\b/i, /\b(tax\s*id|tax\s*free|no\s*tax)\b/i);

  const out = {
    vendor,
    date: { value: date.value, confidence: date.confidence, raw: date.raw },
    total,
    subtotal: subRaw ? { value: subRaw.value, confidence: "medium", raw: subRaw.raw } : { value: null, confidence: "none", raw: null },
    tax: taxRaw ? { value: taxRaw.value, confidence: "medium", raw: taxRaw.raw } : { value: null, confidence: "none", raw: null },
    currency,
  };

  // Arithmetic cross-check: subtotal + tax == total promotes confidence.
  if (out.subtotal.value !== null && out.tax.value !== null && out.total.value !== null) {
    if (Math.abs(out.subtotal.value + out.tax.value - out.total.value) < 0.02) {
      out.total.confidence = "high";
      out.subtotal.confidence = "high";
      out.tax.confidence = "high";
    }
  }

  out.needsReview = ["vendor", "date", "total"].filter(
    (k) => out[k].value === null || out[k].confidence === "low" || out[k].confidence === "none"
  );
  return out;
}

/** Escape one CSV field per RFC 4180. */
function csvField(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Join values into one CSV line (no trailing newline). */
function csvRow(values) {
  return values.map(csvField).join(",");
}

/** Fixed column order for the expense log. */
const COLUMNS = ["date", "vendor", "total", "currency", "category", "note", "captured"];

/**
 * Turn a parsed (and possibly user-corrected) receipt into a CSV row.
 * @param {object} fields  flat values, not the confidence-wrapped parse output
 */
function toCsvRow(fields) {
  const f = fields || {};
  return csvRow(COLUMNS.map((c) => {
    const v = f[c];
    if (c === "total" && typeof v === "number") return v.toFixed(2);
    if (v instanceof Date) {
      return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
    }
    return v;
  }));
}

module.exports = {
  parse, parseAmount, amountsIn, findDate, findVendor, findTotal,
  detectCurrency, monthNumber, csvField, csvRow, toCsvRow, COLUMNS,
};
