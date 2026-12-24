#!/bin/bash
# ops/deploy-fail-gate.sh — بوابة النشر: «صفر فشل جديد بالاسم» (أمر-٢٩٣ / H283)
# بتقيس مش بتنشر. الأساس من ملف، مش من ذاكرة.
# الاستخدام:
#   ops/deploy-fail-gate.sh                 # بيشغّل run-all كامل وبيحكم
#   ops/deploy-fail-gate.sh --from FILE     # بيحكم على قايمة أسماء فاشلة جاهزة
#   ops/deploy-fail-gate.sh --baseline F    # أساس تاني
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
BASE=${DZ_FAIL_BASELINE:-$HERE/test-baseline-fails-47bd19cf.txt}
FROM=""
while [ $# -gt 0 ]; do
  case "$1" in
    --from) FROM="${2:-}"; shift 2 || shift;;
    --baseline) BASE="${2:-}"; shift 2 || shift;;
    *) echo "UNKNOWN_ARG $1"; exit 2;;
  esac
done
[ -f "$BASE" ] || { echo "GATE: NO — الأساس مش موجود: $BASE"; exit 1; }
WORK=$(mktemp -d) || exit 2
SKIPS=${DZ_SKIP_ALLOWLIST:-$HERE/skip-allowed.txt}
base_list() { grep -v '^[[:space:]]*#' "$BASE" | sed '/^[[:space:]]*$/d' | awk '{print $1}' | xargs -r -n1 basename | sort -u; }
skip_list() { [ -f "$SKIPS" ] || return 0; grep -v '^[[:space:]]*#' "$SKIPS" | sed '/^[[:space:]]*$/d' | awk '{print $1}' | xargs -r -n1 basename | sort -u; }
base_list > "$WORK/base.txt"
if [ -n "$FROM" ]; then
  [ -f "$FROM" ] || { echo "GATE: NO — ملف الفشل الحالي مش موجود: $FROM"; exit 1; }
  grep -E '^SKIP[[:space:]]' "$FROM" | awk '{print $2}' | xargs -r -n1 basename | sort -u > "$WORK/skip.txt"
  grep -E '^FAIL[[:space:]]' "$FROM" | awk '{print $2}' | xargs -r -n1 basename | sort -u > "$WORK/cur.txt"   # 2026-12-24: كان بياخد أي سطر مش SKIP
else
  RUNLOG="$HERE/../.testdata-gate/run-$(date -u +%Y%m%dT%H%M%SZ).log"
  mkdir -p "$(dirname "$RUNLOG")"
  ( cd "$HERE/.." && node test/run-all.js ) > "$RUNLOG" 2>&1
  echo "RUN_LOG: $RUNLOG"
  grep -E '^FAIL[[:space:]]' "$RUNLOG" | awk '{print $2}' | xargs -r -n1 basename | sort -u > "$WORK/cur.txt"
  grep -E '^SKIP[[:space:]]' "$RUNLOG" | awk '{print $2}' | xargs -r -n1 basename | sort -u > "$WORK/skip.txt"
fi
[ -f "$WORK/skip.txt" ] || : > "$WORK/skip.txt"
skip_list > "$WORK/skipok.txt"
UNDOC=$(comm -23 "$WORK/skip.txt" "$WORK/skipok.txt")
NEW=$(comm -23 "$WORK/cur.txt" "$WORK/base.txt")
if [ -n "$UNDOC" ]; then NEW=$(printf '%s\n%s\n' "$NEW" "$UNDOC" | sed '/^$/d' | sort -u); echo "--- SKIP غير موثّق (بيتحسب فشل):"; echo "$UNDOC"; fi
echo "SKIP موثّق: $(comm -12 "$WORK/skip.txt" "$WORK/skipok.txt" | wc -l) · SKIP غير موثّق: $(echo "$UNDOC" | sed '/^$/d' | wc -l)"
FIXED=$(comm -13 "$WORK/cur.txt" "$WORK/base.txt")
echo "BASELINE: $(wc -l < "$WORK/base.txt") اسم · $BASE"
echo "CURRENT : $(wc -l < "$WORK/cur.txt") اسم فاشل"
if [ -n "$FIXED" ]; then echo "--- اتصلحوا (مش فاشلين دلوقتي):"; echo "$FIXED"; fi
if [ -n "$NEW" ]; then
  echo "--- فشل جديد بالاسم:"
  echo "$NEW"
  # 2026-12-24 (أمر main): السكيب يتسمّى بحالته وسببه — تقرير بس، مابيتحسبش نجاح ومابيفتحش البوابة
  while IFS= read -r _s; do
    [ -n "$_s" ] || continue
    echo "SKIP_NAMED: $_s = unknown (سكيب غير موثّق — لا يُعدّ نجاحاً ولا يفتح البوابة؛ السبب في ops/postdeploy-group.txt)"
  done <<< "${UNDOC:-}"
  _SHA=$(git -C "$HERE/.." rev-parse HEAD 2>/dev/null || echo none)
  _PF="$HERE/../ops/proof/${_SHA}-sandbox.txt"
  if [ ! -f "$_PF" ]; then
    echo "SANDBOX_CHECK: all = UNKNOWN (مفيش ملف إثبات لـ $_SHA)"
  elif ! grep -q "^commit=$_SHA$" "$_PF"; then
    echo "SANDBOX_CHECK: all = UNKNOWN (ملف الإثبات مش لكوميت $_SHA)"
  elif grep -qE '^check=[^|]+\|(FAIL|UNKNOWN)\|' "$_PF"; then
    echo "SANDBOX_CHECK: FAIL/UNKNOWN في ملف الإثبات — راجع $_PF"
  else
    echo "SANDBOX_CHECK: PASS (إثبات $_PF — $(grep -c '^check=' "$_PF") فحص)"
  fi
  echo "GATE: NO"
  rm -rf "$WORK"; exit 1
fi
echo "GATE: YES"
rm -rf "$WORK"; exit 0
