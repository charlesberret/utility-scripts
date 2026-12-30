"use strict";
/**
 * HTML to Markdown, with a readability pass first.
 *
 * This is the replacement for the old `scrape-md.sh` (Pandoc + sed). It has to
 * run inside Scriptable, which has no DOM for arbitrary strings and no npm, so
 * it is a string-level converter rather than a tree-based one. That trades
 * perfect fidelity for zero dependencies, which is the right trade for turning
 * an article into readable notes.
 *
 * Pure CommonJS, no Scriptable globals.
 */

/** Elements whose entire contents are discarded. */
const DROP = [
  "script", "style", "noscript", "template", "svg", "canvas", "iframe",
  "form", "button", "select", "textarea", "nav", "aside", "footer", "header",
  "video", "audio", "picture", "object", "embed", "map",
];

/** Attribute values that mark page furniture rather than article text. */
const JUNK_HINT = /(?:^|[\s_-])(?:nav|menu|sidebar|side-bar|footer|header|masthead|banner|advert|ads?|promo|popup|modal|cookie|consent|newsletter|subscribe|signup|paywall|social|share|sharing|comment|comments|disqus|related|recommend|recirc|trending|breadcrumb|pagination|skip-link|screen-reader|visually-hidden|sr-only|author-bio|tags?-list)(?:[\s_-]|$)/i;

/**
 * Named entities, decoded faithfully to the real character so that `&mdash;`
 * and `&#8212;` cannot disagree. The only deliberate substitutions are
 * whitespace ones: invisible characters that break word-splitting and are
 * never wanted in a note. Callers who want ASCII prose run the output through
 * `text.unsmarten`.
 */
const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
  mdash: "\u2014", ndash: "\u2013", hellip: "\u2026",
  laquo: "\u00AB", raquo: "\u00BB",
  ldquo: "\u201C", rdquo: "\u201D", lsquo: "\u2018", rsquo: "\u2019",
  sbquo: "\u201A", bdquo: "\u201E",
  trade: "\u2122", copy: "\u00A9", reg: "\u00AE", deg: "\u00B0",
  middot: "\u00B7", bull: "\u2022",
  times: "\u00D7", divide: "\u00F7",
  frac12: "\u00BD", frac14: "\u00BC", frac34: "\u00BE",
  prime: "\u2032", Prime: "\u2033",
  // Whitespace normalizations, not character substitutions.
  nbsp: " ", ensp: " ", emsp: " ", thinsp: " ", shy: "",
};


/** Decode the named and numeric entities that matter for prose. */
function decodeEntities(s) {
  return String(s == null ? "" : s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => cp(parseInt(d, 10)))
    .replace(/&([a-z][a-z0-9]*);/gi, (m, name) => {
      const k = name.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(ENTITIES, name)) return ENTITIES[name];
      if (Object.prototype.hasOwnProperty.call(ENTITIES, k)) return ENTITIES[k];
      return m;
    });
}

function cp(n) {
  if (!Number.isFinite(n) || n < 0 || n > 0x10ffff) return "";
  try { return String.fromCodePoint(n); } catch (_) { return ""; }
}

/** Strip every tag, leaving decoded text. */
function stripTags(html) {
  return decodeEntities(String(html == null ? "" : html).replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

/** Remove the elements in DROP, contents and all. */
function removeDropped(html) {
  let s = html;
  for (const tag of DROP) {
    // Non-greedy, case-insensitive, tolerant of attributes and newlines.
    s = s.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, "gi"), " ");
    s = s.replace(new RegExp(`<${tag}\\b[^>]*/?>`, "gi"), " ");
  }
  return s.replace(/<!--[\s\S]*?-->/g, " ");
}

/** The page title, preferring og:title, then <h1>, then <title>. */
function extractTitle(html) {
  const s = String(html == null ? "" : html);
  const og = s.match(/<meta[^>]+(?:property|name)\s*=\s*["'](?:og:title|twitter:title)["'][^>]*>/i);
  if (og) {
    const c = og[0].match(/content\s*=\s*["']([^"']*)["']/i);
    if (c && c[1].trim()) return decodeEntities(c[1]).trim();
  }
  const h1 = s.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i);
  if (h1) {
    const t = stripTags(h1[1]);
    if (t) return t;
  }
  const t = s.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  if (t) {
    // Trim the trailing " | Site Name" that most CMSes append.
    return stripTags(t[1]).replace(/\s*[|\u2013\u2014\u00BB-]\s*[^|\u2013\u2014\u00BB-]{2,40}$/, "").trim() || stripTags(t[1]);
  }
  return "";
}

/** A `<meta name="...">` or `property="..."` content value. */
function metaContent(html, names) {
  const s = String(html == null ? "" : html);
  for (const n of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`, "i");
    const tag = s.match(re);
    if (!tag) continue;
    const c = tag[0].match(/content\s*=\s*["']([^"']*)["']/i);
    if (c && c[1].trim()) return decodeEntities(c[1]).trim();
  }
  return "";
}

const extractByline = (html) => metaContent(html, ["author", "article:author", "og:article:author", "twitter:creator", "parsely-author"]);
const extractSiteName = (html) => metaContent(html, ["og:site_name", "application-name"]);
const extractDescription = (html) => metaContent(html, ["description", "og:description", "twitter:description"]);
const extractPublished = (html) => metaContent(html, ["article:published_time", "datePublished", "parsely-pub-date", "date"]);

/** The canonical URL, if the page declares one. */
function extractCanonical(html) {
  const s = String(html == null ? "" : html);
  const link = s.match(/<link[^>]+rel\s*=\s*["']canonical["'][^>]*>/i);
  if (link) {
    const h = link[0].match(/href\s*=\s*["']([^"']*)["']/i);
    if (h && h[1].trim()) return h[1].trim();
  }
  return metaContent(html, ["og:url"]);
}

/**
 * Pick the element most likely to hold the article.
 *
 * Tries the semantic containers in order of trustworthiness, then falls back to
 * scoring every `<div>` by the amount of paragraph text it holds — a cheap
 * version of what Readability does with its tree.
 */
function extractArticle(html) {
  const s = removeDropped(String(html == null ? "" : html));

  const semantic = [
    /<article\b[^>]*>([\s\S]*?)<\/article\s*>/i,
    /<main\b[^>]*>([\s\S]*?)<\/main\s*>/i,
    /<div\b[^>]*\brole\s*=\s*["']main["'][^>]*>([\s\S]*?)<\/div\s*>/i,
    /<[^>]+\bitemprop\s*=\s*["']articleBody["'][^>]*>([\s\S]*?)<\/[a-z]+\s*>/i,
  ];
  for (const re of semantic) {
    const m = s.match(re);
    if (m && textLength(m[1]) > 400) return m[1];
  }

  // Score candidate containers by paragraph content.
  let best = { score: 0, html: null };
  const re = /<(div|section)\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(s)) !== null) {
    const attrs = m[2] || "";
    if (JUNK_HINT.test(attrs)) continue;
    const body = sliceElement(s, m.index, m[1]);
    if (!body) continue;
    const paras = (body.match(/<p\b/gi) || []).length;
    const len = textLength(body);
    if (len < 400 || paras < 2) continue;
    const bonus = /(?:article|content|story|post|entry|body|prose|markdown)/i.test(attrs) ? 1.4 : 1;
    const score = len * bonus * Math.min(paras, 40);
    if (score > best.score) best = { score, html: body };
  }
  if (best.html) return best.html;

  const body = s.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i);
  return body ? body[1] : s;
}

/** Visible-text length of an HTML fragment. */
function textLength(fragment) {
  return stripTags(fragment).length;
}

/**
 * Return the inner HTML of the element whose opening tag starts at `start`,
 * matching nested tags of the same name.
 */
function sliceElement(s, start, tag) {
  const open = new RegExp(`<${tag}\\b[^>]*>`, "gi");
  const close = new RegExp(`</${tag}\\s*>`, "gi");
  const afterOpen = s.indexOf(">", start);
  if (afterOpen === -1) return null;
  let depth = 1;
  let i = afterOpen + 1;
  // Where the matching close tag begins. Measuring back from `i` by the length
  // of a canonical "</tag>" would be wrong for "</tag >", which the close
  // pattern accepts, so the position is recorded rather than recomputed.
  let closeStart = -1;
  while (i < s.length && depth > 0) {
    open.lastIndex = i; close.lastIndex = i;
    const o = open.exec(s);
    const c = close.exec(s);
    if (!c) return null;
    if (o && o.index < c.index) { depth++; i = o.index + o[0].length; }
    else { depth--; closeStart = c.index; i = c.index + c[0].length; }
    if (i - afterOpen > 500000) return null; // runaway guard
  }
  return depth === 0 && closeStart !== -1 ? s.slice(afterOpen + 1, closeStart) : null;
}

/** Resolve a possibly-relative URL against the page URL. */
function absolutize(href, base) {
  const h = String(href == null ? "" : href).trim();
  if (!h || !base) return h;
  if (/^[a-z][a-z0-9+.-]*:/i.test(h) || h.startsWith("#")) return h;
  try {
    const b = String(base);
    const scheme = b.match(/^([a-z][a-z0-9+.-]*:\/\/)([^/]+)(.*)$/i);
    if (!scheme) return h;
    const origin = scheme[1] + scheme[2];
    if (h.startsWith("//")) return scheme[1].replace("//", "") + h;
    if (h.startsWith("/")) return origin + h;
    const path = scheme[3] || "/";
    const dir = path.slice(0, path.lastIndexOf("/") + 1) || "/";
    return origin + dir + h;
  } catch (_) { return h; }
}

/** Escape the Markdown control characters that appear in ordinary prose. */
function escapeMd(s) {
  return String(s == null ? "" : s)
    .replace(/([\\`*_[\]])/g, "\\$1")
    .replace(/^(\s*)(#{1,6}\s)/gm, "$1\\$2")
    .replace(/^(\s*)([-+*])(\s)/gm, "$1\\$2$3")
    .replace(/^(\s*)(\d+)\.(\s)/gm, "$1$2\\.$3");
}

/**
 * Convert an HTML fragment to Markdown.
 * @param {string} fragment
 * @param {{baseUrl?: string, links?: boolean, images?: boolean}} [opts]
 */
function toMarkdown(fragment, opts) {
  const o = Object.assign({ links: true, images: false, baseUrl: "" }, opts);
  let s = removeDropped(String(fragment == null ? "" : fragment));

  // Protect preformatted blocks from the whitespace collapsing below.
  const pre = [];
  s = s.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre\s*>/gi, (_, inner) => {
    const code = decodeEntities(inner.replace(/<\/?code\b[^>]*>/gi, "").replace(/<[^>]*>/g, ""));
    pre.push("```\n" + code.replace(/^\n+|\n+$/g, "") + "\n```");
    return `\u0000PRE${pre.length - 1}\u0000`;
  });

  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<hr\s*\/?>/gi, "\n\n---\n\n");

  // Inline marks, innermost first.
  s = s.replace(/<code\b[^>]*>([\s\S]*?)<\/code\s*>/gi, (_, i) => "`" + stripTags(i).replace(/`/g, "") + "`");
  s = s.replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)\s*>/gi, (_, i) => {
    const t = i.trim(); return t ? "**" + t + "**" : "";
  });
  s = s.replace(/<(?:em|i|cite)\b[^>]*>([\s\S]*?)<\/(?:em|i|cite)\s*>/gi, (_, i) => {
    const t = i.trim(); return t ? "*" + t + "*" : "";
  });
  s = s.replace(/<(?:del|s|strike)\b[^>]*>([\s\S]*?)<\/(?:del|s|strike)\s*>/gi, (_, i) => {
    const t = i.trim(); return t ? "~~" + t + "~~" : "";
  });

  // Images before links, so a linked image is not eaten by the anchor rule.
  s = s.replace(/<img\b([^>]*)>/gi, (m, attrs) => {
    if (!o.images) return " ";
    const src = (attrs.match(/\bsrc\s*=\s*["']([^"']*)["']/i) || [])[1];
    const alt = (attrs.match(/\balt\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
    return src ? `![${decodeEntities(alt)}](${absolutize(src, o.baseUrl)})` : " ";
  });

  s = s.replace(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi, (m, attrs, inner) => {
    const text = inner.replace(/<[^>]*>/g, "").trim();
    if (!text) return " ";
    if (!o.links) return text;
    const href = (attrs.match(/\bhref\s*=\s*["']([^"']*)["']/i) || [])[1];
    if (!href || href.startsWith("#") || /^javascript:/i.test(href)) return text;
    return `[${text}](${absolutize(href, o.baseUrl)})`;
  });

  // Blocks.
  for (let n = 6; n >= 1; n--) {
    s = s.replace(new RegExp(`<h${n}\\b[^>]*>([\\s\\S]*?)</h${n}\\s*>`, "gi"), (_, i) => {
      const t = stripTags(i); return t ? `\n\n${"#".repeat(n)} ${t}\n\n` : "\n\n";
    });
  }
  s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote\s*>/gi, (_, i) => {
    const t = stripTags(i); return t ? `\n\n> ${t}\n\n` : "\n\n";
  });
  s = s.replace(/<li\b[^>]*>([\s\S]*?)<\/li\s*>/gi, (_, i) => {
    const t = stripTags(i); return t ? `\n- ${t}` : "";
  });
  s = s.replace(/<\/(?:ul|ol|dl)\s*>/gi, "\n\n");
  s = s.replace(/<(?:p|div|section|tr|dt|dd|figcaption)\b[^>]*>/gi, "\n\n");
  s = s.replace(/<\/(?:p|div|section|tr|dt|dd|figcaption|h[1-6])\s*>/gi, "\n\n");
  s = s.replace(/<t[dh]\b[^>]*>/gi, " | ");

  s = s.replace(/<[^>]*>/g, "");
  s = decodeEntities(s);

  // Normalize whitespace without touching the preformatted placeholders.
  s = s.replace(/[ \t\u00A0]+/g, " ")
       .replace(/ ?\n ?/g, "\n")
       .replace(/\n{3,}/g, "\n\n")
       .replace(/^\s+|\s+$/g, "");

  s = s.replace(/\u0000PRE(\d+)\u0000/g, (_, i) => "\n\n" + pre[Number(i)] + "\n\n");
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Full pipeline: HTML page to article metadata plus Markdown body.
 *
 * @param {string} html
 * @param {{url?: string, links?: boolean, images?: boolean}} [opts]
 * @returns {{title, byline, siteName, description, published, canonical,
 *            markdown, text, wordCount, minutes}}
 */
function parse(html, opts) {
  const o = opts || {};
  const src = String(html == null ? "" : html);
  const canonical = extractCanonical(src) || o.url || "";
  const body = extractArticle(src);
  const markdown = toMarkdown(body, { baseUrl: canonical || o.url || "", links: o.links !== false, images: !!o.images });
  const text = markdown.replace(/[#>*_`\[\]()]/g, " ").replace(/\s+/g, " ").trim();
  const words = text ? text.split(/\s+/).length : 0;
  return {
    title: extractTitle(src),
    byline: extractByline(src),
    siteName: extractSiteName(src),
    description: extractDescription(src),
    published: extractPublished(src),
    canonical,
    markdown,
    text,
    wordCount: words,
    minutes: Math.max(1, Math.round(words / 230)),
  };
}

module.exports = {
  parse, toMarkdown, extractArticle, extractTitle, extractByline,
  extractSiteName, extractDescription, extractPublished, extractCanonical,
  decodeEntities, stripTags, removeDropped, absolutize, escapeMd, metaContent,
};
