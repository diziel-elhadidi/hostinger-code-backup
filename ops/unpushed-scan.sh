#!/bin/bash
# ops/unpushed-scan.sh — 2026-01-01 (أمر main): فحص «شغل مش مرفوع» على السيرفر.
# السبب: ١٠٥ تعديل قعدوا على السيرفر في نسخ clones محدش شافهم، والمساحة اتملّت بنسخ فيها شغل حي.
# الحكم: أي مجلد فيه .git وعنده تعديل غير كوميت أو كوميت مش على أي ريموت = مخالفة.
# الاستخدام: bash ops/unpushed-scan.sh          → تقرير + exit 1 لو فيه مخالفة
#            bash ops/unpushed-scan.sh --quiet   → سطر ملخص بس
set -u
ROOT="${SCAN_ROOT:-$HOME}"
QUIET=0; [ "${1:-}" = "--quiet" ] && QUIET=1
SKIP_RE='/(\.cagefs|node_modules|\.pub-cache|\.npm|\.cache|private-backups-diziel|site-stage-|site-bak-|removed-files)'
LIST=$(mktemp /tmp/unpushed-scan.XXXXXX)
find "$ROOT" -maxdepth 4 -type d -name .git 2>/dev/null | head -80 > "$LIST"
found=0; viol=0
echo "UNPUSHED-SCAN root=$ROOT at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
while IFS= read -r g; do
  d=$(dirname "$g")
  echo "$d" | grep -qE "$SKIP_RE" && continue
  case "$d" in */hbuilds/*|*/versions/*) continue;; esac
  found=$((found+1))
  dirty=$(git -C "$d" status --porcelain 2>/dev/null | grep -vc '^?? node_modules')
  head=$(git -C "$d" rev-parse --short HEAD 2>/dev/null)
  br=$(git -C "$d" rev-parse --abbrev-ref HEAD 2>/dev/null)
  unpushed=$(git -C "$d" log --oneline @{u}.. 2>/dev/null | wc -l)
  if [ "${unpushed:-0}" = "0" ]; then
    unpushed=$(git -C "$d" log --oneline --branches --not --remotes 2>/dev/null | wc -l)
  fi
  onrem=$(git -C "$d" branch -r --contains HEAD 2>/dev/null | head -1 | tr -d ' ')
  bad=""
  [ "${dirty:-0}" -gt 0 ] 2>/dev/null && bad="$bad dirty=$dirty"
  [ "${unpushed:-0}" -gt 0 ] 2>/dev/null && bad="$bad unpushed=$unpushed"
  [ -z "$onrem" ] && bad="$bad HEAD_NOT_ON_REMOTE"
  if [ -n "$bad" ]; then
    viol=$((viol+1))
    [ "$QUIET" = "1" ] || echo "VIOLATION | $d | branch=$br | head=$head |$bad"
  else
    [ "$QUIET" = "1" ] || echo "OK        | $d | branch=$br | head=$head | on=$onrem"
  fi
done < "$LIST"
rm -f "$LIST"
echo "UNPUSHED-SCAN RESULT repos=$found violations=$viol"
[ "$viol" = "0" ] || exit 1
exit 0
