"use strict";
/**
 * A stub of the Scriptable runtime, enough to run the entry scripts in Node.
 *
 * This exists to catch wiring bugs that unit tests cannot see: a wrong
 * importModule path, a renamed config key, a field the UI returns under a
 * different name than the script reads. It is not a Scriptable emulator and
 * makes no claim to match its behaviour exactly - the API surface here is only
 * what the entry scripts actually call.
 *
 * Every presented view is auto-answered from the `answers` option, so a script
 * runs to completion without a human.
 */
const fs = require("node:fs");
const path = require("node:path");

const IOS = path.join(__dirname, "..", "..", "ios");

/** Map the on-device layout (capture-kit/...) onto this repo's layout. */
function resolveModule(name, userConfig) {
  const rel = String(name).replace(/^capture-kit\//, "");
  if (rel === "config") {
    if (!userConfig) throw new Error("no config.js");  // mirrors a missing file
    return userConfig;
  }
  const file = path.join(IOS, `${rel}.js`);
  if (!fs.existsSync(file)) throw new Error(`importModule: no such module ${name} (looked in ${file})`);
  return require(file);
}

/** In-memory FileManager. */
function makeFileManager(store, kind) {
  const DOCS = `/${kind}/Documents`;
  const LIB = `/${kind}/Library`;
  const fm = {
    documentsDirectory: () => DOCS,
    libraryDirectory: () => LIB,
    joinPath: (a, b) => `${String(a).replace(/\/$/, "")}/${String(b).replace(/^\//, "")}`,
    fileExists: (p) => store.files.has(p) || store.dirs.has(p),
    isDirectory: (p) => store.dirs.has(p),
    createDirectory: (p, intermediates) => {
      if (intermediates) {
        const parts = String(p).split("/").filter(Boolean);
        let acc = "";
        for (const part of parts) { acc += `/${part}`; store.dirs.add(acc); }
      } else {
        store.dirs.add(p);
      }
    },
    readString: (p) => {
      if (!store.files.has(p)) throw new Error(`no such file ${p}`);
      return store.files.get(p);
    },
    writeString: (p, s) => {
      store.files.set(p, s);
      store.writes.push({ path: p, content: s });
    },
    isFileDownloaded: (p) => !store.notDownloaded.has(p),
    downloadFileFromiCloud: (p) => { store.notDownloaded.delete(p); },
    bookmarkedPath: (name) => {
      if (!store.bookmarks.has(name)) throw new Error(`no bookmark ${name}`);
      return store.bookmarks.get(name);
    },
    allFileBookmarks: () => [...store.bookmarks.keys()].map((name) => ({ name })),
    remove: (p) => { store.files.delete(p); store.dirs.delete(p); },
  };
  return fm;
}

/**
 * Run one entry script against the stub.
 *
 * @param {string} scriptName  file name under ios/scriptable
 * @param {object} o
 * @param {object} [o.userConfig]   the module config.js would export
 * @param {object} [o.args]         Scriptable's `args`
 * @param {object} [o.answers]      scripted UI replies, see below
 * @param {Map}    [o.bookmarks]    bookmark name -> path
 * @param {object} [o.files]        pre-existing path -> content
 * @param {string} [o.fetch]        body returned by Request#loadString
 * @param {boolean}[o.runsInApp]    default true
 */
async function run(scriptName, o) {
  const opts = o || {};
  const answers = opts.answers || {};
  const store = {
    files: new Map(Object.entries(opts.files || {})),
    dirs: new Set(["/iCloud/Documents", "/local/Library"]),
    writes: [],
    notDownloaded: new Set(opts.notDownloaded || []),
    bookmarks: opts.bookmarks || new Map(),
  };

  const log = { notifications: [], shortcutOutput: undefined, completed: false, errors: [], warnings: [], opened: [], presented: [] };

  const sandbox = {
    importModule: (name) => resolveModule(name, opts.userConfig),
    args: Object.assign({ plainTexts: [], urls: [], images: [], shortcutParameter: null }, opts.args || {}),
    config: { runsInApp: opts.runsInApp !== false, runsInWidget: false, runsWithSiri: false },
    console: {
      log: (...a) => log.presented.push(a.join(" ")),
      warn: (...a) => log.warnings.push(a.join(" ")),
      error: (...a) => log.errors.push(a.join(" ")),
    },
    Script: {
      setShortcutOutput: (v) => { log.shortcutOutput = v; },
      complete: () => { log.completed = true; },
      name: () => scriptName,
    },
    FileManager: {
      iCloud: () => makeFileManager(store, "iCloud"),
      local: () => makeFileManager(store, "local"),
    },
    Notification: class {
      constructor() { this.title = ""; this.body = ""; this.openURL = null; }
      schedule() { log.notifications.push({ title: this.title, body: this.body, openURL: this.openURL }); return Promise.resolve(); }
    },
    Alert: class {
      constructor() { this.title = ""; this.message = ""; this._actions = []; this._fields = []; this._cancel = null; }
      addAction(t) { this._actions.push(t); }
      addCancelAction(t) { this._cancel = t; }
      addTextField(label, value) { this._fields.push({ label, value }); return { setNumberPadKeyboard() {} }; }
      textFieldValue(i) {
        const key = this.title;
        const scripted = answers[key];
        if (scripted && Array.isArray(scripted.fields)) {
          const f = scripted.fields[i];
          return f === undefined ? (this._fields[i] ? this._fields[i].value : "") : f;
        }
        return this._fields[i] ? this._fields[i].value : "";
      }
      presentAlert() { return Promise.resolve(this._decide()); }
      presentSheet() { return Promise.resolve(this._decide()); }
      _decide() {
        log.presented.push(`alert:${this.title}`);
        const scripted = answers[this.title];
        if (scripted === undefined) return this._actions.length ? 0 : -1;
        if (scripted.cancel) return -1;
        if (typeof scripted.choose === "string") {
          const i = this._actions.indexOf(scripted.choose);
          return i === -1 ? 0 : i;
        }
        return 0;
      }
    },
    UITableRow: class {
      constructor() { this.cells = []; this.isHeader = false; this.dismissOnSelect = true; this.height = 44; this.onSelect = null; }
      addText(t, s) { const c = { type: "text", title: t, subtitle: s, centerAligned() {}, leftAligned() {} }; this.cells.push(c); return c; }
      addButton(t) { const c = { type: "button", title: t, onTap: null, centerAligned() {}, leftAligned() {} }; this.cells.push(c); return c; }
    },
    UITable: class {
      constructor() { this.rows = []; this.showSeparators = false; }
      addRow(r) { this.rows.push(r); }
      removeAllRows() { this.rows = []; }
      reload() {}
      present() {
        log.presented.push("table");
        if (answers.__tapButton) {
          for (const r of this.rows) {
            for (const c of r.cells) {
              if (c.type === "button" && c.title === answers.__tapButton && c.onTap) c.onTap();
            }
          }
        }
        // Apply the scripted taps, then let the script read its own closure state.
        const picks = answers.__tableSelect;
        if (Array.isArray(picks)) {
          const bodyRows = this.rows.filter((r) => !r.isHeader && r.onSelect);
          for (const i of picks) if (bodyRows[i]) bodyRows[i].onSelect();
        }
        return Promise.resolve();
      }
    },
    WebView: class {
      loadHTML(h) { this._html = h; return Promise.resolve(); }
      present() { log.presented.push("webview"); return Promise.resolve(); }
      evaluateJavaScript() { return Promise.resolve(answers.__webview === undefined ? "" : answers.__webview); }
    },
    Request: class {
      constructor(url) { this.url = url; this.headers = {}; this.timeoutInterval = 60; }
      loadString() {
        if (opts.fetch === undefined) return Promise.reject(new Error("network disabled in harness"));
        return Promise.resolve(opts.fetch);
      }
    },
    Pasteboard: { pasteString: () => opts.clipboard || "", copy: (v) => { log.copied = v; } },
    Safari: { open: (u) => { log.opened.push(u); }, openInApp: (u) => { log.opened.push(u); } },
    Color: { gray: () => ({}), blue: () => ({}), red: () => ({}) },
    Device: { isPhone: () => true },
  };

  const file = path.join(IOS, "scriptable", scriptName);
  const source = fs.readFileSync(file, "utf8");

  // The modules under ios/ are loaded with require() here, so they resolve
  // Scriptable's globals in their own scope rather than from this function's
  // parameters. They therefore have to be real globals for the duration of the
  // run, and removed afterwards so one test cannot leak into the next.
  const installed = [];
  for (const k of Object.keys(sandbox)) {
    installed.push([k, Object.prototype.hasOwnProperty.call(globalThis, k), globalThis[k]]);
    globalThis[k] = sandbox[k];
  }

  try {
    // Top-level await is legal inside an async IIFE, so the script body is used
    // verbatim rather than being rewritten.
    const fn = new Function(`return (async () => {\n${source}\n})();`);
    await fn();
  } finally {
    for (const [k, had, prev] of installed) {
      if (had) globalThis[k] = prev;
      else delete globalThis[k];
    }
  }

  return { log, store, writes: store.writes };
}

module.exports = { run };
