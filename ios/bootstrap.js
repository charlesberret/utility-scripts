// Variables used by Scriptable.
// icon-color: gray; icon-glyph: cloud-download-alt;
"use strict";
/**
 * Install Capture Kit
 *
 * Installs every Capture Kit file straight from GitHub into this copy of
 * Scriptable, in the layout the entry scripts expect. No Mac required.
 *
 * To use it: open Scriptable, tap +, paste this whole file in, name it
 * "Install Capture Kit", and run it. Run it again later to update.
 *
 * It only ever writes inside Scriptable's own iCloud folder, and it never
 * overwrites capture-kit/config.js once that exists.
 */

const REPO = "charlesberret/utility-scripts";
/** Change to "master" once this work is merged. */
const BRANCH = "claude/ios-text-ocr-automation-hktkj8";

/** Files to install if the GitHub tree cannot be read. Keep in step with ios/. */
const FALLBACK = [
  "ios/config.example.js",
  "ios/lib/citation.js", "ios/lib/note.js", "ios/lib/readability.js",
  "ios/lib/receipt.js", "ios/lib/text.js", "ios/lib/transcript.js",
  "ios/runtime/defaults.js", "ios/runtime/io.js", "ios/runtime/kit.js", "ios/runtime/ui.js",
  "ios/scriptable/Capture Passage.js", "ios/scriptable/Capture Text.js",
  "ios/scriptable/Check Install.js", "ios/scriptable/Receipt Log.js",
  "ios/scriptable/URL to Note.js", "ios/scriptable/Voice Note.js",
];

/** Percent-encode each path segment but keep the separators. */
function encodePath(p) {
  return p.split("/").map(encodeURIComponent).join("/");
}

function rawUrl(path) {
  return `https://raw.githubusercontent.com/${REPO}/${encodePath(BRANCH)}/${encodePath(path)}`;
}

/**
 * Where a repo path lands inside Scriptable.
 *   ios/scriptable/X.js  -> X.js                  (entry scripts at the top level)
 *   ios/lib/x.js         -> capture-kit/lib/x.js
 *   ios/runtime/x.js     -> capture-kit/runtime/x.js
 *   ios/config.example.js-> capture-kit/config.js (only when absent)
 * Anything else is skipped.
 */
function destinationFor(path) {
  if (path === "ios/config.example.js") return { rel: "capture-kit/config.js", keepExisting: true };
  const m = path.match(/^ios\/(scriptable|lib|runtime)\/(.+\.js)$/);
  if (!m) return null;
  if (m[1] === "scriptable") return { rel: m[2], keepExisting: false };
  return { rel: `capture-kit/${m[1]}/${m[2]}`, keepExisting: false };
}

/** Ask GitHub for the file list; fall back to the built-in one. */
async function listFiles() {
  try {
    const req = new Request(`https://api.github.com/repos/${REPO}/git/trees/${encodePath(BRANCH)}?recursive=1`);
    req.headers = { "Accept": "application/vnd.github+json" };
    req.timeoutInterval = 30;
    const tree = await req.loadJSON();
    if (tree && Array.isArray(tree.tree)) {
      const paths = tree.tree
        .filter((n) => n.type === "blob" && typeof n.path === "string" && n.path.indexOf("ios/") === 0)
        .map((n) => n.path);
      if (paths.length) return { paths, source: "GitHub" };
    }
  } catch (e) {
    console.warn(`Could not read the file list from GitHub (${e.message}); using the built-in list.`);
  }
  return { paths: FALLBACK, source: "built-in list" };
}

async function main() {
  const fm = FileManager.iCloud();
  const root = fm.documentsDirectory();

  const { paths, source } = await listFiles();
  const jobs = [];
  for (const p of paths) {
    const dest = destinationFor(p);
    if (dest) jobs.push({ path: p, dest });
  }
  if (!jobs.length) throw new Error("Nothing to install: the file list held no Capture Kit files.");

  const installed = [];
  const skipped = [];
  const failed = [];

  for (const job of jobs) {
    const target = fm.joinPath(root, job.dest.rel);
    const parent = target.slice(0, target.lastIndexOf("/"));
    if (parent && !fm.fileExists(parent)) fm.createDirectory(parent, true);

    if (job.dest.keepExisting && fm.fileExists(target)) {
      skipped.push(job.dest.rel);
      continue;
    }

    try {
      const req = new Request(rawUrl(job.path));
      req.timeoutInterval = 30;
      const body = await req.loadString();
      if (!body || !body.trim()) throw new Error("empty response");
      fm.writeString(target, body);
      installed.push(job.dest.rel);
    } catch (e) {
      failed.push(`${job.dest.rel} (${e.message})`);
    }
  }

  const lines = [
    `Installed ${installed.length} file${installed.length === 1 ? "" : "s"} from ${source}.`,
    "",
  ];
  if (skipped.length) lines.push(`Kept your existing: ${skipped.join(", ")}`, "");
  if (failed.length) lines.push(`Failed: ${failed.join("; ")}`, "");
  lines.push(
    "Next:",
    "1. Open capture-kit/config.js and pick a destination. It ships set to",
    "   Apple Notes, which needs no further setup.",
    "2. Build the Shortcuts from ios/shortcuts/RECIPES.md in the repo.",
    "",
    "Run this script again any time to update."
  );
  const summary = lines.join("\n");
  console.log(summary);

  if (config.runsInApp) {
    const a = new Alert();
    a.title = failed.length ? "Installed with problems" : "Capture Kit installed";
    a.message = summary;
    a.addAction("Done");
    await a.presentAlert();
  } else {
    const n = new Notification();
    n.title = failed.length ? "Capture Kit: some files failed" : "Capture Kit installed";
    n.body = `${installed.length} files written${failed.length ? `, ${failed.length} failed` : ""}.`;
    await n.schedule();
  }

  Script.setShortcutOutput(summary);
  Script.complete();
}

try {
  await main();
} catch (e) {
  console.error(e);
  const msg = `Install failed: ${e.message}`;
  if (typeof config !== "undefined" && config.runsInApp) {
    const a = new Alert();
    a.title = "Capture Kit";
    a.message = msg;
    a.addAction("OK");
    await a.presentAlert();
  } else {
    const n = new Notification();
    n.title = "Capture Kit";
    n.body = msg;
    await n.schedule();
  }
  Script.setShortcutOutput("");
  Script.complete();
}
