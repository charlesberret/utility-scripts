// Variables used by Scriptable.
// icon-color: teal; icon-glyph: bookmark;
"use strict";
/**
 * URL to Note
 *
 * Fetches a page, strips it to the article, converts it to Markdown and files
 * it. The modern replacement for the repo's old scrape-md.sh.
 *
 * In:  a URL from the share sheet, the Shortcut parameter, or the clipboard.
 * Out: note text for Apple Notes, or an empty string once a file is written.
 */

const kit = importModule("capture-kit/runtime/kit");

/** A desktop-ish UA: some sites serve a stub to unknown clients. */
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

async function main() {
  const K = await kit.boot();
  const u = K.cfg.url;

  const url = K.inputUrl();
  if (!url) {
    await K.fail("No URL found in the Shortcut input or on the clipboard.");
    return;
  }

  let html;
  try {
    const req = new Request(url);
    req.headers = { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml" };
    req.timeoutInterval = 30;
    html = await req.loadString();
  } catch (e) {
    await K.fail(`Could not fetch ${url}`, e);
    return;
  }

  const page = K.readability.parse(html, { url, links: u.links, images: u.images });
  if (!page.markdown.trim()) {
    await K.fail(`Fetched ${url} but found no article text in it.`);
    return;
  }

  const title = page.title || K.text.label(page.text, 60) || url;

  let body;
  if (u.fullText) {
    body = page.markdown;
  } else {
    // Link-only mode: keep the description as a stub and nothing else.
    body = page.description || "";
  }

  // Offer a chance to add a line of your own before filing.
  const own = await K.ui.askFields("Add a note?", [
    { key: "comment", label: "Your note (optional)", value: "" },
  ], { message: `${title}\n${page.wordCount} words, about ${page.minutes} min` });
  if (own === null) {
    Script.setShortcutOutput("");
    await K.ui.notify("Nothing saved", "Cancelled.");
    K.done();
    return;
  }
  if (own.comment && own.comment.trim()) {
    body = `**Note:** ${own.comment.trim()}\n\n---\n\n${body}`;
  }

  await K.deliver({
    title,
    body,
    source: page.canonical || url,
    tags: u.tags,
    quote: false,
    prefix: "read",
    extra: {
      author: page.byline || "",
      site: page.siteName || "",
      published: page.published || "",
      words: page.wordCount,
      minutes: page.minutes,
    },
  });
  K.done();
}

// A thrown error would otherwise surface in Shortcuts as a raw stack trace and
// leave the Shortcut's own output unset. Route it through the kit's reporter.
try {
  await main();
} catch (e) {
  console.error(e);
  try {
    const K = await kit.boot();
    await K.fail("Unexpected error", e);
  } catch (_) {
    // The kit itself failed to load; at least leave Shortcuts a clean output.
    Script.setShortcutOutput("");
    Script.complete();
  }
}
