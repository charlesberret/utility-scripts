"use strict";
/**
 * Filesystem access and destination routing.
 *
 * This module touches Scriptable globals (FileManager, Notification, Safari)
 * and so is not covered by the Node test suite. Keep decision logic in
 * `lib/` and `runtime/defaults.js` where it can be tested; keep this file to
 * the thinnest possible wrapper over the APIs.
 */

/**
 * Resolve the folder a destination writes into.
 *
 * iCloud Drive locations come from a File Bookmark, which the user creates in
 * Scriptable under Settings -> File Bookmarks. Without one we fall back to
 * Scriptable's own iCloud folder, which always exists.
 *
 * @param {object} cfg resolved config
 * @returns {{fm: FileManager, dir: string, label: string}}
 */
function resolveBase(cfg) {
  const dest = cfg.destination;

  if (dest === "notes") {
    // Apple Notes is written by the Shortcut, not by us. Anything that still
    // needs a scratch file (a receipt CSV, say) lands in Scriptable's folder.
    const fm = FileManager.iCloud();
    return { fm, dir: fm.documentsDirectory(), label: "Scriptable" };
  }

  const section = dest === "obsidian" ? cfg.obsidian : cfg.markdown;
  const bookmark = (section.bookmark || "").trim();

  if (bookmark) {
    const fm = FileManager.iCloud();
    let root;
    try {
      root = fm.bookmarkedPath(bookmark);
    } catch (e) {
      throw new Error(
        `File Bookmark "${bookmark}" not found. Open Scriptable -> Settings -> ` +
        `File Bookmarks and add a bookmark with that exact name, pointing at your ` +
        `${dest === "obsidian" ? "Obsidian vault" : "notes"} folder.`
      );
    }
    if (!root) throw new Error(`File Bookmark "${bookmark}" resolved to nothing.`);
    const dir = section.subdir ? fm.joinPath(root, section.subdir) : root;
    return { fm, dir, label: bookmark + (section.subdir ? "/" + section.subdir : "") };
  }

  const fm = FileManager.iCloud();
  const dir = section.subdir
    ? fm.joinPath(fm.documentsDirectory(), section.subdir)
    : fm.documentsDirectory();
  return { fm, dir, label: "Scriptable/" + (section.subdir || "") };
}

/** Create `dir` and any missing parents. */
function ensureDir(fm, dir) {
  if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
  else if (!fm.isDirectory(dir)) throw new Error(`${dir} exists but is a file, not a folder.`);
  return dir;
}

/**
 * A path that does not already exist, by appending `-2`, `-3` and so on.
 * Two captures of the same page on the same day must not overwrite each other.
 */
function uniquePath(fm, dir, filename) {
  const dot = filename.lastIndexOf(".");
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  const ext = dot > 0 ? filename.slice(dot) : "";
  let candidate = fm.joinPath(dir, filename);
  let n = 2;
  while (fm.fileExists(candidate)) {
    candidate = fm.joinPath(dir, `${stem}-${n}${ext}`);
    n++;
    if (n > 999) throw new Error(`Could not find a free filename for ${filename}`);
  }
  return candidate;
}

/**
 * An iCloud file may exist only as a placeholder. Reading it without
 * downloading first returns empty content, which would silently truncate a CSV
 * we are about to append to.
 */
function ensureDownloaded(fm, path) {
  if (!fm.fileExists(path)) return;
  try {
    if (typeof fm.isFileDownloaded === "function" && !fm.isFileDownloaded(path)) {
      fm.downloadFileFromiCloud(path);
    }
  } catch (e) {
    // Local FileManager has no iCloud methods; nothing to do.
  }
}

/**
 * Write a note file.
 * @param {object} cfg
 * @param {string} filename
 * @param {string} content
 * @returns {{path: string, dir: string, label: string}}
 */
function writeNote(cfg, filename, content) {
  const { fm, dir, label } = resolveBase(cfg);
  ensureDir(fm, dir);
  const path = uniquePath(fm, dir, filename);
  fm.writeString(path, content);
  return { path, dir, label };
}

/**
 * Append a row to a CSV, writing the header first if the file is new.
 * @param {object} cfg
 * @param {string} relPath   relative to the destination folder
 * @param {string[]} columns header names
 * @param {string} row       one already-escaped CSV line
 * @returns {{path: string, created: boolean}}
 */
function appendCsvRow(cfg, relPath, columns, row) {
  const { fm, dir } = resolveBase(cfg);
  ensureDir(fm, dir);
  const path = fm.joinPath(dir, relPath);
  const parent = path.slice(0, path.lastIndexOf("/"));
  if (parent && parent !== dir) ensureDir(fm, parent);

  ensureDownloaded(fm, path);
  const exists = fm.fileExists(path);
  let existing = "";
  if (exists) {
    try {
      existing = fm.readString(path) || "";
    } catch (e) {
      throw new Error(`Could not read ${relPath}: ${e.message}. Refusing to overwrite it.`);
    }
  }

  let out;
  if (!existing.trim()) {
    out = columns.join(",") + "\n" + row + "\n";
  } else {
    out = existing.replace(/\n*$/, "\n") + row + "\n";
  }
  fm.writeString(path, out);
  return { path, created: !exists || !existing.trim() };
}

/** Read a small JSON state file from Scriptable's local storage. */
function readState(name, fallback) {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.libraryDirectory(), `capture-kit-${name}.json`);
  if (!fm.fileExists(path)) return fallback;
  try {
    return JSON.parse(fm.readString(path));
  } catch (e) {
    return fallback;
  }
}

/** Persist a small JSON state file (last-used citation fields, and so on). */
function writeState(name, value) {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.libraryDirectory(), `capture-kit-${name}.json`);
  try {
    fm.writeString(path, JSON.stringify(value));
  } catch (e) {
    // State is a convenience; never fail a capture because it could not be saved.
  }
}

/** Build an `obsidian://open` URL for a file inside a named vault. */
function obsidianOpenUrl(vaultName, relPath) {
  return `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(relPath.replace(/\.md$/i, ""))}`;
}

module.exports = {
  resolveBase, ensureDir, uniquePath, ensureDownloaded,
  writeNote, appendCsvRow, readState, writeState, obsidianOpenUrl,
};
