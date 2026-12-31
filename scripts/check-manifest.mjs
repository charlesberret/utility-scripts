/**
 * Keeps the installers honest.
 *
 * `ios/bootstrap.js` carries a hand-maintained fallback manifest used when the
 * GitHub tree API cannot be reached. It is the one place that silently goes
 * stale when a script is added, and a stale fallback means a partial install
 * that only shows up on someone's phone. This fails the build instead.
 */
import { readFileSync, readdirSync } from "node:fs";

const problems = [];

const entries = readdirSync("ios/scriptable").filter((f) => f.endsWith(".js")).sort();
const libs = readdirSync("ios/lib").filter((f) => f.endsWith(".js")).sort();
const runtime = readdirSync("ios/runtime").filter((f) => f.endsWith(".js")).sort();

if (!entries.length) problems.push("ios/scriptable holds no entry scripts");

// 1. bootstrap.js fallback manifest
const bootstrap = readFileSync("ios/bootstrap.js", "utf8");
const block = bootstrap.match(/const FALLBACK = \[([\s\S]*?)\];/);
if (!block) {
  problems.push("ios/bootstrap.js: could not find the FALLBACK manifest");
} else {
  const listed = [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const expected = [
    "ios/config.example.js",
    ...libs.map((f) => `ios/lib/${f}`),
    ...runtime.map((f) => `ios/runtime/${f}`),
    ...entries.map((f) => `ios/scriptable/${f}`),
  ];
  for (const want of expected) {
    if (!listed.includes(want)) problems.push(`ios/bootstrap.js FALLBACK is missing ${want}`);
  }
  for (const got of listed) {
    if (!expected.includes(got)) problems.push(`ios/bootstrap.js FALLBACK lists ${got}, which no longer exists`);
  }
}

// 2. Every entry script must be documented, so none ships unexplained.
const recipes = readFileSync("ios/shortcuts/RECIPES.md", "utf8");
const iosReadme = readFileSync("ios/README.md", "utf8");
for (const f of entries) {
  const name = f.replace(/\.js$/, "");
  if (!recipes.includes(name) && !iosReadme.includes(name)) {
    problems.push(`${f} is documented in neither RECIPES.md nor ios/README.md`);
  }
}

// 3. Every entry script must declare its Scriptable icon header, or it installs
//    without an icon and is hard to find in the app.
for (const f of entries) {
  const src = readFileSync(`ios/scriptable/${f}`, "utf8");
  if (!/^\/\/ Variables used by Scriptable\./m.test(src) || !/icon-glyph:/.test(src)) {
    problems.push(`ios/scriptable/${f} is missing its Scriptable icon header`);
  }
}

// 4. The entry scripts import by a fixed on-device path; a typo there is only
//    visible on the device.
for (const f of entries) {
  const src = readFileSync(`ios/scriptable/${f}`, "utf8");
  for (const m of src.matchAll(/importModule\("([^"]+)"\)/g)) {
    const spec = m[1];
    if (!spec.startsWith("capture-kit/")) {
      problems.push(`ios/scriptable/${f} imports "${spec}", which is not under capture-kit/`);
      continue;
    }
    const rel = spec.replace(/^capture-kit\//, "");
    if (rel === "config") continue;            // created at install time
    const [dir, base] = rel.split("/");
    const pool = dir === "lib" ? libs : dir === "runtime" ? runtime : null;
    if (!pool) problems.push(`ios/scriptable/${f} imports "${spec}" from an unknown folder`);
    else if (!pool.includes(`${base}.js`)) problems.push(`ios/scriptable/${f} imports "${spec}", which does not exist`);
  }
}

if (problems.length) {
  console.error("Installer manifest is out of step:\n" + problems.map((p) => `  - ${p}`).join("\n"));
  process.exit(1);
}
console.log(`Manifest OK: ${entries.length} entry scripts, ${libs.length} lib modules, ${runtime.length} runtime modules.`);
