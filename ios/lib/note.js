"use strict";
/**
 * Note assembly: filenames, YAML front matter, Markdown rendering.
 *
 * Pure CommonJS, no Scriptable globals.
 */

/** Pad to two digits. */
const p2 = (n) => String(n).padStart(2, "0");

/** Local-time `YYYY-MM-DD`. `Date#toISOString` would shift the day in any
 *  timezone behind UTC, which silently files evening captures under tomorrow. */
function isoDate(d) {
  const t = d || new Date();
  return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
}

/** Local-time `YYYY-MM-DD HH:MM`. */
function stamp(d) {
  const t = d || new Date();
  return `${isoDate(t)} ${p2(t.getHours())}:${p2(t.getMinutes())}`;
}

/** Local-time ISO 8601 with offset, e.g. `2026-12-30T14:05:00-05:00`. */
function isoStamp(d) {
  const t = d || new Date();
  const off = -t.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  return `${isoDate(t)}T${p2(t.getHours())}:${p2(t.getMinutes())}:${p2(t.getSeconds())}` +
         `${sign}${p2(Math.floor(a / 60))}:${p2(a % 60)}`;
}

/** Filesystem- and URL-safe slug. Keeps unicode letters out; iCloud and
 *  Obsidian both cope, but cross-device sync and `obsidian://` links do not. */
function slugify(s, max) {
  const n = max || 60;
  let t = String(s == null ? "" : s)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (t.length > n) {
    t = t.slice(0, n);
    const i = t.lastIndexOf("-");
    if (i > n * 0.5) t = t.slice(0, i);
  }
  return t.replace(/^-+|-+$/g, "") || "untitled";
}

/**
 * `2026-12-30-a-slugged-title.md`.
 * @param {{date?: Date, title?: string, prefix?: string, ext?: string}} o
 */
function filename(o) {
  const opts = o || {};
  const ext = (opts.ext || "md").replace(/^\./, "");
  const parts = [];
  if (opts.date !== null) parts.push(isoDate(opts.date));
  if (opts.prefix) parts.push(slugify(opts.prefix, 24));
  parts.push(slugify(opts.title || "untitled"));
  return `${parts.join("-")}.${ext}`;
}

/** Quote a YAML scalar only when it would otherwise be misread. */
function yamlScalar(v) {
  if (v === null || v === undefined) return '""';
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  const s = String(v);
  if (s === "") return '""';
  // Anything that could parse as another type, or that breaks the line, gets quoted.
  const risky = /^[-?:,\[\]{}#&*!|>'"%@`]/.test(s) ||
    /:\s|\s#|\n|^\s|\s$/.test(s) ||
    /^(?:true|false|null|yes|no|on|off|~)$/i.test(s) ||
    /^[-+]?[\d._]+(?:[eE][-+]?\d+)?$/.test(s) ||
    /^\d{4}-\d{2}-\d{2}/.test(s);
  return risky ? `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : s;
}

/**
 * Render a YAML front-matter block. Keys whose value is null, undefined or an
 * empty string are dropped, so callers can pass a sparse object.
 * @param {Record<string, unknown>} fields
 * @returns {string} including the `---` fences and a trailing newline, or ""
 */
function frontMatter(fields) {
  const lines = [];
  for (const k of Object.keys(fields || {})) {
    const v = fields[k];
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v)) {
      const items = v.filter((x) => x !== null && x !== undefined && x !== "");
      if (!items.length) continue;
      lines.push(`${k}:`);
      for (const it of items) lines.push(`  - ${yamlScalar(it)}`);
    } else {
      lines.push(`${k}: ${yamlScalar(v)}`);
    }
  }
  return lines.length ? `---\n${lines.join("\n")}\n---\n` : "";
}

/** Prefix every line with `> `, preserving blank lines as `>`. */
function blockquote(text) {
  return String(text == null ? "" : text)
    .split("\n")
    .map((l) => (l.trim() ? `> ${l}` : ">"))
    .join("\n");
}

/** Markdown heading, level clamped to 1-6. */
function heading(text, level) {
  const n = Math.min(6, Math.max(1, level || 1));
  return `${"#".repeat(n)} ${String(text == null ? "" : text).trim()}`;
}

/**
 * Assemble a note.
 *
 * @param {object} o
 * @param {string}   [o.title]
 * @param {string}   o.body              already-formatted Markdown body
 * @param {boolean}  [o.quote=false]     wrap the body in a blockquote
 * @param {string}   [o.source]          URL or citation line
 * @param {string[]} [o.tags]
 * @param {Date}     [o.date]
 * @param {boolean}  [o.frontMatter=true]  emit YAML (Obsidian/Markdown) or not (Apple Notes)
 * @param {Record<string, unknown>} [o.extra]  additional front-matter fields
 * @returns {string}
 */
function render(o) {
  const opts = o || {};
  const date = opts.date || new Date();
  const body = opts.quote ? blockquote(opts.body || "") : String(opts.body == null ? "" : opts.body);
  const out = [];

  if (opts.frontMatter !== false) {
    out.push(frontMatter(Object.assign({
      title: opts.title,
      source: opts.source,
      captured: isoStamp(date),
      tags: opts.tags,
    }, opts.extra || {})));
  }

  if (opts.title) out.push(heading(opts.title, 1) + "\n");

  // Apple Notes gets no YAML, so the provenance line has to live in the body.
  if (opts.frontMatter === false) {
    const meta = [];
    if (opts.source) meta.push(opts.source);
    meta.push(`Captured ${stamp(date)}`);
    if (opts.tags && opts.tags.length) meta.push(opts.tags.map((t) => `#${t}`).join(" "));
    out.push(meta.join("\n") + "\n");
  }

  out.push(body.trim());
  return out.filter((s) => s !== "").join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

module.exports = {
  isoDate, stamp, isoStamp, slugify, filename,
  frontMatter, yamlScalar, blockquote, heading, render,
};
