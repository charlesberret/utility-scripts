"use strict";
/**
 * Clean up dictated text.
 *
 * iOS dictation returns one unbroken run of text with no paragraph breaks, and
 * it transcribes spoken punctuation commands literally often enough to matter
 * ("new paragraph" arriving as those two words rather than as a break).
 *
 * Pure CommonJS, no Scriptable globals.
 */

/** Spoken punctuation, longest phrases first so "new paragraph" wins over "new". */
const SPOKEN = [
  [/\bnew paragraph\b/gi, "\n\n"],
  [/\bnew line\b/gi, "\n"],
  [/\bopen quote\b/gi, ' "'],
  [/\bclose quote\b/gi, '" '],
  [/\bopen paren(?:thesis)?\b/gi, " ("],
  [/\bclose paren(?:thesis)?\b/gi, ") "],
  [/\bquestion mark\b/gi, "?"],
  [/\bexclamation (?:mark|point)\b/gi, "!"],
  [/\bsemi-?colon\b/gi, ";"],
  [/\bellipsis\b/gi, "..."],
  [/\bfull stop\b/gi, "."],
  [/\bcomma\b/gi, ","],
  [/\bcolon\b/gi, ":"],
  [/\bperiod\b/gi, "."],
  [/\bdash\b/gi, " -- "],
  [/\bhyphen\b/gi, "-"],
];

/** Filler words, removed only when `removeFillers` is set. */
const FILLERS = /\b(?:um+|uh+|erm+|ah+|like,|you know,|i mean,|sort of|kind of|basically|actually,)\s*/gi;

/** Phrases that introduce a task. */
const ACTION_CUES = [
  /^\s*(?:todo|to-do|to do)\b[:,\s-]*/i,
  /^\s*action item\b[:,\s-]*/i,
  /^\s*(?:remind me to|remember to|don'?t forget to|make sure to|need to|i need to|i should|we should|follow up(?: on| with)?)\b[:,\s-]*/i,
  /^\s*next step\b[:,\s-]*/i,
];

/**
 * Repair spoken punctuation and spacing.
 * @param {string} raw
 * @param {{spokenPunctuation?: boolean, removeFillers?: boolean, paragraphs?: boolean}} [opts]
 */
function clean(raw, opts) {
  const o = Object.assign({ spokenPunctuation: true, removeFillers: false, paragraphs: true }, opts);
  let s = String(raw == null ? "" : raw).replace(/\r\n?/g, "\n");

  if (o.spokenPunctuation) for (const [re, rep] of SPOKEN) s = s.replace(re, rep);
  if (o.removeFillers) s = s.replace(FILLERS, "");

  // Tighten punctuation spacing: no space before, exactly one after.
  s = s.replace(/\s+([,.;:!?])/g, "$1")
       .replace(/([,;:])(?=\S)/g, "$1 ")
       .replace(/([.!?])(?=[A-Za-z])/g, "$1 ")
       .replace(/\(\s+/g, "(")
       .replace(/\s+\)/g, ")")
       .replace(/[ \t]{2,}/g, " ")
       .replace(/ *\n */g, "\n")
       .replace(/\n{3,}/g, "\n\n");

  // Capitalise the first letter of each sentence.
  s = s.replace(/(^|[.!?]\s+|\n\s*)([a-z])/g, (m, pre, ch) => pre + ch.toUpperCase());
  s = s.replace(/\bi\b/g, "I");

  if (o.paragraphs && !/\n\n/.test(s)) s = paragraphize(s);
  return s.trim();
}

/**
 * Insert paragraph breaks into an unbroken run of dictation, every `per`
 * sentences. Crude, but a wall of text is worse.
 * @param {string} text
 * @param {number} [per=4]
 */
function paragraphize(text, per) {
  const n = per || 4;
  const sentences = String(text == null ? "" : text).match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g);
  if (!sentences || sentences.length <= n) return String(text == null ? "" : text).trim();
  const paras = [];
  for (let i = 0; i < sentences.length; i += n) {
    paras.push(sentences.slice(i, i + n).map((x) => x.trim()).join(" "));
  }
  return paras.join("\n\n");
}

/**
 * Pull task-shaped sentences out of a transcript.
 * @param {string} text
 * @returns {{items: string[], body: string}} items as written, body unchanged
 */
function actionItems(text) {
  const s = String(text == null ? "" : text);
  const units = s.split(/\n+/).flatMap((line) => {
    const m = line.match(/[^.!?]+(?:[.!?]+|$)/g);
    return m || [line];
  }).map((u) => u.trim()).filter(Boolean);

  const items = [];
  for (const u of units) {
    for (const cue of ACTION_CUES) {
      if (!cue.test(u)) continue;
      const stripped = u.replace(cue, "").replace(/\s*[.!?]+$/, "").trim();
      if (stripped.length > 2) items.push(stripped.charAt(0).toUpperCase() + stripped.slice(1));
      break;
    }
  }
  return { items, body: s };
}

/** First sentence, or first `max` characters, as a note title. */
function titleFrom(text, max) {
  const n = max || 60;
  const s = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  if (!s) return "";
  const first = (s.match(/^[^.!?]+/) || [s])[0].trim();
  const t = first.length <= n ? first : first.slice(0, n).replace(/\s+\S*$/, "");
  return t.replace(/[.,;:]+$/, "");
}

module.exports = { clean, paragraphize, actionItems, titleFrom, SPOKEN, ACTION_CUES };
