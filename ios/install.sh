#!/usr/bin/env bash
#
# Copy this repo's iOS automations into Scriptable's iCloud Drive folder, in
# the layout the scripts expect:
#
#   Scriptable/
#     Capture Text.js          <- entry scripts live at the top level, because
#     Capture Passage.js          that is where Scriptable's Run Script action
#     ...                         looks for them
#     capture-kit/
#       lib/                   <- shared modules, imported by the entry scripts
#       runtime/
#       config.js              <- yours; never overwritten once it exists
#
# Run on a Mac signed into the same iCloud account as the iPhone. Changes
# appear on the phone once iCloud syncs.
#
# Usage:
#   ./ios/install.sh              copy, keeping an existing config.js
#   ./ios/install.sh --dry-run    show what would be copied
#   ./ios/install.sh --dest DIR   copy somewhere else

set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="${HOME}/Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents"
DRY_RUN=0

while (($# > 0)); do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --dest) DEST="${2:?--dest needs a directory}"; shift 2 ;;
    -h|--help) sed -n '2,25p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; exit 2 ;;
  esac
done

run() {
  if ((DRY_RUN)); then
    printf '  would run:'; printf ' %q' "$@"; printf '\n'
  else
    "$@"
  fi
}

if [[ ! -d "$DEST" ]]; then
  cat >&2 <<MSG
Scriptable's iCloud folder is not at:
  $DEST

Open Scriptable on this Mac or on the iPhone at least once so the folder is
created, make sure iCloud Drive is on for Scriptable, then run this again.
Pass --dest DIR to install somewhere else.
MSG
  exit 1
fi

printf 'Installing to: %s\n' "$DEST"

printf '\nEntry scripts\n'
for script in "$SRC"/scriptable/*.js; do
  [[ -e "$script" ]] || continue
  printf '  %s\n' "$(basename "$script")"
  run cp "$script" "$DEST/$(basename "$script")"
done

printf '\nShared modules\n'
run mkdir -p "$DEST/capture-kit/lib" "$DEST/capture-kit/runtime"
for module in "$SRC"/lib/*.js "$SRC"/runtime/*.js; do
  [[ -e "$module" ]] || continue
  sub="$(basename "$(dirname "$module")")"
  printf '  capture-kit/%s/%s\n' "$sub" "$(basename "$module")"
  run cp "$module" "$DEST/capture-kit/$sub/$(basename "$module")"
done

printf '\nConfig\n'
if [[ -f "$DEST/capture-kit/config.js" ]]; then
  printf '  capture-kit/config.js already exists, left untouched\n'
else
  printf '  capture-kit/config.js created from config.example.js\n'
  run cp "$SRC/config.example.js" "$DEST/capture-kit/config.js"
fi

if ((DRY_RUN)); then
  printf '\nDry run: nothing was copied.\n'
else
  cat <<'MSG'

Done. Next:
  1. Edit capture-kit/config.js in Scriptable (or in Finder) to pick a
     destination. It ships set to Apple Notes, which needs no further setup.
  2. For the markdown or obsidian destinations, add a File Bookmark in
     Scriptable under Settings -> File Bookmarks, pointing at the folder you
     want, and put its name in config.js.
  3. Build the Shortcuts described in ios/shortcuts/RECIPES.md.
MSG
fi
