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
base_list() { grep -v '^[[:space:]]*#' "$BASE" | sed '/^[[:space:]]*$/d' | awk '{print $1}' | xargs -r -n1 basename | sort -u; }
base_list > "$WORK/base.txt"
if [ -n "$FROM" ]; then
  [ -f "$FROM" ] || { echo "GATE: NO — ملف الفشل الحالي مش موجود: $FROM"; exit 1; }
  awk '{print $1}' "$FROM" | xargs -r -n1 basename | sort -u > "$WORK/cur.txt"
else
  RUNLOG="$HERE/../.testdata-gate/run-$(date -u +%Y%m%dT%H%M%SZ).log"
  mkdir -p "$(dirname "$RUNLOG")"
  ( cd "$HERE/.." && node test/run-all.js ) > "$RUNLOG" 2>&1
  echo "RUN_LOG: $RUNLOG"
  grep -E '^FAIL[[:space:]]' "$RUNLOG" | awk '{print $2}' | xargs -r -n1 basename | sort -u > "$WORK/cur.txt"
fi
NEW=$(comm -23 "$WORK/cur.txt" "$WORK/base.txt")
FIXED=$(comm -13 "$WORK/cur.txt" "$WORK/base.txt")
echo "BASELINE: $(wc -l < "$WORK/base.txt") اسم · $BASE"
echo "CURRENT : $(wc -l < "$WORK/cur.txt") اسم فاشل"
if [ -n "$FIXED" ]; then echo "--- اتصلحوا (مش فاشلين دلوقتي):"; echo "$FIXED"; fi
if [ -n "$NEW" ]; then
  echo "--- فشل جديد بالاسم:"
  echo "$NEW"
  echo "GATE: NO"
  rm -rf "$WORK"; exit 1
fi
echo "GATE: YES"
rm -rf "$WORK"; exit 0
