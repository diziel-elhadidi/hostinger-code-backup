#!/bin/bash
# ops/post-deploy-regression.sh — سويب انحدار بعد كل نشر (بند ١٣٢)
# بيشتغل على كود بيئة التيست بقاعدة تدريب (restore-drill) — مفيش أي لمس لبرود ولا لقاعدة التيست نفسها.
# النتيجة بتتكتب في سجل النشر. REGRESSION_BLOCK=1 = الفشل يرجّع النشر (بيتنادى من deploy-guarded.sh).
#   bash ops/post-deploy-regression.sh
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
ROOT=$(pwd)
LOG=${REGRESSION_LOG:-/home/u203575446/private-backups-diziel/regression.log}
BLOCK=${REGRESSION_BLOCK:-0}
DRILL_PARENT=/home/u203575446/domains/test.diziel.app

case "$ROOT" in
  "$DRILL_PARENT"/*) ;;
  *) echo "SKIP: سويب الانحدار بيشتغل على كود التيست بس — الكود الحالي: $ROOT"; exit 0 ;;
esac

# 2026-12-18 (أمر main): علامة النشر تُشتق من المحتوى — أي رفعة، حتى لو بالنسخ، تتختم بالـsha الصح
bash "$(dirname "$0")/deployed-sha.sh" || echo "DEPLOYED_SHA_STAMP_FAILED (النشر مكمّل، العلامة محتاجة مراجعة)"

DD="$DRILL_PARENT/restore-drill-regression-$(date -u +%Y%m%dt%H%m%sz)"   # حروف صغيرة: envguard بيرفض أي حرف كبير في اسم مجلد التدريب
mkdir -p "$DD" || exit 2
: > "$DD/.drill" || exit 2

OUT=$(DATA_DIR="$DD" node test/regression/sweep.js 2>&1); RC=$?
rm -rf "$DD"

COMMIT=$(git rev-parse --short HEAD 2>/dev/null || echo '?')
printf '%s\n' "REGRESSION | $(date -u +%FT%TZ) | commit=$COMMIT | rc=$RC | block=$BLOCK" >> "$LOG" 2>/dev/null
printf '%s\n' "$OUT" | tail -14 >> "$LOG" 2>/dev/null
printf '%s\n' "$OUT" | tail -14

if [ "$RC" != "0" ]; then
  if [ "$BLOCK" = "1" ]; then echo "REGRESSION_BLOCKED commit=$COMMIT rc=$RC"; exit 3; fi
  echo "REGRESSION_FAILED commit=$COMMIT rc=$RC (block=0: النشر مكمّل، والنتيجة مسجلة)"
fi
exit 0
