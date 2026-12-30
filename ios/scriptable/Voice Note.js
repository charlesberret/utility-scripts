// Variables used by Scriptable.
// icon-color: orange; icon-glyph: microphone;
"use strict";
/**
 * Voice Note
 *
 * Cleans up a dictated transcript: spoken punctuation becomes real
 * punctuation, the wall of text gets paragraph breaks, and anything phrased as
 * a reminder is pulled into a task list at the top.
 *
 * In:  transcript text from the Shortcut's Dictate Text action.
 * Out: note text for Apple Notes, or an empty string once a file is written.
 */

const kit = importModule("capture-kit/runtime/kit");

async function main() {
  const K = await kit.boot();
  const v = K.cfg.voice;

  const raw = K.inputText();
  if (!raw.trim()) {
    await K.fail("No transcript came through. Check that Dictate Text feeds the Run Script action.");
    return;
  }

  const cleaned = K.transcript.clean(raw, {
    spokenPunctuation: v.spokenPunctuation,
    removeFillers: v.removeFillers,
    paragraphs: true,
  });

  let body = cleaned;
  let tasks = [];
  if (v.extractActionItems) {
    tasks = K.transcript.actionItems(cleaned).items;
    if (tasks.length) {
      body = `## Tasks\n\n${tasks.map((t) => `- [ ] ${t}`).join("\n")}\n\n## Notes\n\n${cleaned}`;
    }
  }

  await K.deliver({
    title: K.transcript.titleFrom(cleaned) || "Voice note",
    body,
    tags: v.tags,
    quote: false,
    prefix: "voice",
    extra: { words: K.text.wordCount(cleaned), tasks: tasks.length || "" },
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
