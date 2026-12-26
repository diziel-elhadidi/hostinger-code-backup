#!/bin/bash
# فحص ما-قبل-النشر على السطور الجديدة بس (قرار محمد 2026-12-15).
# بيستخدم ~/work/preflight.sh كتعريف وحيد لـ«إيه المخالفة» — كل سطر جديد بيتفحص لوحده.
# الاستخدام: preflight-newlines.sh <PREV_SHA> <TARGET_SHA>
# يطبع PREFLIGHT_HIT file:line: text لكل مخالفة، و PREFLIGHT_OK لو نضيف. exit 1 عند وجود مخالفة.
set -u
CHECK="$HOME/work/preflight.sh"
LIVE=$(readlink -f "$HOME/domains/dashboard.diziel.app/hbuilds/current")/nodejs
if [ ! -f "$CHECK" ]; then echo "PREFLIGHT_MISSING $CHECK"; exit 2; fi
PREV="$1"; TARGET="$2"
TMP=$(mktemp -d /tmp/pfnew-XXXXXX) || exit 2
trap 'rm -rf "$TMP"' EXIT
git -C "$LIVE" diff -U0 "$PREV" "$TARGET" -- '*.js' | awk '
  /^\+\+\+ b\// { file=substr($0,7); next }
  /^@@/ { if (match($0, /\+[0-9]+/)) ln=substr($0,RSTART+1,RLENGTH-1)+0; next }
  /^\+/ { print file "\t" ln "\t" substr($0,2); ln++; next }
' > "$TMP/added.tsv"
: > "$TMP/hits"
while IFS=$'\t' read -r file line text; do
  [ -n "${file:-}" ] || continue
  case "$text" in *"//"*) ;; *) continue;; esac
  printf '%s\n' "$text" > "$TMP/one.js"
  if ! bash "$CHECK" "$TMP/one.js" >/dev/null 2>&1; then
    printf 'PREFLIGHT_HIT %s:%s: %s\n' "$file" "$line" "$(printf '%s' "$text" | cut -c1-160)" >> "$TMP/hits"
  fi
done < "$TMP/added.tsv"
if [ -s "$TMP/hits" ]; then
  cat "$TMP/hits"
  exit 1
fi
echo "PREFLIGHT_OK"
exit 0
