#!/bin/bash
# ============================================================================
# 2026-12-21 (أمر main): بوابة الرفعة المحلية — بديل الـCI اللي واقف على الفواتير.
#   أمر واحد: يشغّل كل التيستات اللي الـworkflows بتشغلها، وأي فشل = ممنوع النشر.
#   الاستخدام:
#     scripts/predeploy-gate.sh            # فحص بس
#     scripts/predeploy-gate.sh --deploy   # فحص، ولو كله عدّى ينشر ويطبع الـsha
# ============================================================================
set -uo pipefail
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
REPO="${REPO:-/home/u203575446/work/src-publish}"
# 2026-12-22: البوابة أداة نشر مش جزء من التطبيق — منطق القرار والبيزلاين من شجرة البوابة،
# والكود اللي بيتفحص من $REPO. كده تفحص 74ceb19f من غير ما ملفاتها تدخل الشجرة المنشورة.
GATE_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ORDER_FILE="${ORDER_FILE:-/home/u203575446/private-backups-diziel/approved-orders.txt}"
TESTROOT="/home/u203575446/domains/test.diziel.app"
BACKUPS="/home/u203575446/private-backups-diziel"
DEPLOY=0
for a in "$@"; do [ "$a" = "--deploy" ] && DEPLOY=1; done

SHA=$(git -C "$REPO" rev-parse --short HEAD) || { echo "مش قادر أقرا الكوميت"; exit 2; }
export GATE_SHA=$(git -C "$REPO" rev-parse HEAD)   # 2026-12-21: النسخة بتتنسخ من غير .git — التيستات بتقرا الكوميت من هنا
RUN="$TESTROOT/gate-$(date -u +%Y%m%dT%H%M%S)"
mkdir -p "$RUN" || exit 2
echo "بوابة الرفعة — كوميت $SHA — $(date -u +%FT%TZ)"
echo "نسخة الفحص: $RUN"
rsync -a --exclude node_modules --exclude .git --exclude 'ops-data' "$REPO/" "$RUN/" || { echo "FAIL نسخ الكود"; exit 2; }
[ -d "$REPO/node_modules" ] && ln -sfn "$REPO/node_modules" "$RUN/node_modules"

FAILED=0
declare -a NAMES RESULTS TIMES
step() {
  local name="$1"; shift
  local t0=$(date +%s)
  # 2026-12-21 (عيب في البوابة): rc كان بياخد حالة آخر أمر في الأنبوب (sed/grep) مش حالة الخطوة نفسها.
  # مع pipefail، أي خطوة مخرجها مفيهوش سطر يبدأ بـOK/FAIL/SKIP كانت بتتحسب FAIL وهي ناجحة (زي i18n-logic-values).
  # دلوقتي: بنشغّل الخطوة، بناخد حالتها الحقيقية، وبعدها بنطبع السطور المهمة من اللوج.
  local rc=0
  ( cd "$RUN" && timeout "$1" "${@:2}" ) > "$RUN/step.log" 2>&1 || rc=$?
  grep -E "^(OK|FAIL|SKIP) |✗|✓" "$RUN/step.log" | sed "s/^/    /" || true
  local t1=$(date +%s); local dt=$((t1-t0))
  local res="PASS"
  if [ $rc -eq 124 ]; then res="FAIL(timeout)"; FAILED=1
  elif [ $rc -eq 2 ] && [ "${ALLOW_SKIP:-0}" = "1" ]; then res="SKIP"   # INFRA-GUARD-SKIP: rc=2 يعدّي بس للخطوة المعلّمة صريحًا
  elif [ $rc -eq 2 ]; then res="FAIL(rc2-بلا-إذن)"; FAILED=1
  elif [ $rc -ne 0 ]; then res="FAIL"; FAILED=1; fi
  NAMES+=("$name"); RESULTS+=("$res"); TIMES+=("${dt}s")
  printf '%-42s %-14s %ss\n' "$name" "$res" "${dt}"
  if [ "$res" != "PASS" ] && [ "$res" != "SKIP" ]; then tail -12 "$RUN/step.log" | sed 's/^/    /'; fi
}

# ١ب) سطر الأمر لازم يطابق الكود اللي بيتفحص
# 2026-12-22 (main): البوابة القديمة كانت بتقرا رقم الأمر بس ومش بتقرا الـsha، فممكن تنشر كوميت
# غير اللي اتوافق عليه والرقم يبان صح. الشيك ده fail closed وبيوقف قبل السويب (مش بعده).
CODE_HEAD=$(git -C "$REPO" rev-parse HEAD 2>/dev/null)
ORDER_RC=0
ORDER_OUT=$(node "$GATE_ROOT/scripts/gate-baseline.js" --order-check --order-file "$ORDER_FILE" --order "${DEPLOY_ORDER:-}" --code-sha "$CODE_HEAD" 2>&1) || ORDER_RC=$?
printf '%s\n' "$ORDER_OUT" | sed 's/^/    /'
if [ $ORDER_RC -ne 0 ]; then
  NAMES+=("أمر النشر"); RESULTS+=("FAIL"); TIMES+=("0s")
  printf '%-42s %-14s\n' "أمر النشر" "FAIL"
  echo
  echo "النتيجة: ممنوع النشر — سطر الأمر مش مطابق للكود اللي بيتفحص. الكوميت $SHA ما اتنشرش."
  exit 1
fi
NAMES+=("أمر النشر"); RESULTS+=("PASS"); TIMES+=("0s")
printf '%-42s %-14s\n' "أمر النشر" "PASS"

# ١) بوابة قيم المنطق (i18n-gate + خطوة regression)
step "i18n-logic-values" 600 node scripts/i18n-logic-values.js

# ٢) كل التيستات — القرار مقابل البيزلاين، مش صفر فشل مطلق
# 2026-12-22 (قرار محمد 221739224 عبر main): البوابة تمنع «الفشل الجديد» مقابل الكود اللي على برود،
# وتشترط كمان إن عدد الفاشل يقلّ. بيزلاين ناقص/فاضي/بتاع كوميت تاني = رفض (fail closed).
# البيزلاين: ops/baseline/prod-<sha>.txt — أول سطر # baseline_sha=<sha> وبعده اسم ملف فاشل في كل سطر.
t0=$(date +%s)
SWEEP_RC=0
( cd "$RUN" && timeout 5400 node test/run-all.js ) > "$RUN/step.log" 2>&1 || SWEEP_RC=$?
grep -E "^(OK|FAIL|SKIP) |✗|✓" "$RUN/step.log" | sed "s/^/    /" || true
PROD_SHA10=$(curl -s --max-time 8 https://dashboard.diziel.app/api/health 2>/dev/null | sed -n 's/.*"sha":"\([0-9a-fA-F]\{7,40\}\)".*/\1/p')
BASELINE_FILE="${BASELINE_FILE:-$GATE_ROOT/ops/baseline/prod-${PROD_SHA10}.txt}"
echo "    بوابة: $GATE_ROOT · كود بيتفحص: $REPO · بيزلاين: $BASELINE_FILE (كوميت برود: ${PROD_SHA10:-غير معروف})"
# 2026-12-21 (عيب سابق): حالة الأنبوب بتخفي حالة الأمر — بناخد rc من الأمر نفسه.
BASE_RC=0
BASE_OUT=$(node "$GATE_ROOT/scripts/gate-baseline.js" --baseline "$BASELINE_FILE" --log "$RUN/step.log" --expect-sha "$PROD_SHA10" 2>&1) || BASE_RC=$?
printf '%s\n' "$BASE_OUT" | sed 's/^/    /'
t1=$(date +%s); dt=$((t1-t0))
res="PASS"
if [ $SWEEP_RC -eq 124 ]; then res="FAIL(timeout)"; FAILED=1
elif [ $BASE_RC -ne 0 ]; then res="FAIL(بيزلاين)"; FAILED=1; fi
NAMES+=("regression-sweep (مقابل البيزلاين)"); RESULTS+=("$res"); TIMES+=("${dt}s")
printf '%-42s %-14s %ss\n' "regression-sweep (مقابل البيزلاين)" "$res" "${dt}"
if [ "$res" != "PASS" ] && [ "$res" != "SKIP" ]; then tail -12 "$RUN/step.log" | sed 's/^/    /'; fi

# ٣) حارس الشيت — محتاج أسرار الـCI (مش موجودة محليًا)
if [ -n "${SHEET_SYNC_KEY:-}" ] && [ -n "${SHEET_SYNC_URL:-}" ]; then
  ALLOW_SKIP=1 step "sheet-guard" 1800 node tools/sheet-guard/guard.mjs --strict --run-tests --budget 1500 --test-timeout 180 --url "$SHEET_SYNC_URL" --header "X-Sync-Key: $SHEET_SYNC_KEY"
else
  NAMES+=("sheet-guard"); RESULTS+=("SKIP(مفيش أسرار)"); TIMES+=("0s")
  printf '%-42s %-14s\n' "sheet-guard" "SKIP(مفيش أسرار)"
fi

# ٤) النسخة الاحتياطية: آخر نسخة موجودة وسليمة
t0=$(date +%s)
LAST=$(ls -t "$BACKUPS"/pre-seed-*.db "$BACKUPS"/*.db 2>/dev/null | head -1)
if [ -n "$LAST" ] && [ -s "$LAST" ]; then
  INT=$(sqlite3 "$LAST" "PRAGMA integrity_check;" 2>/dev/null | head -1)
  if [ "$INT" = "ok" ]; then
    NAMES+=("نسخة احتياطية"); RESULTS+=("PASS"); TIMES+=("$(( $(date +%s)-t0 ))s")
    printf '%-42s %-14s %s\n' "نسخة احتياطية" "PASS" "$(basename "$LAST")"
  else
    NAMES+=("نسخة احتياطية"); RESULTS+=("FAIL"); TIMES+=("$(( $(date +%s)-t0 ))s"); FAILED=1
    printf '%-42s %-14s %s\n' "نسخة احتياطية" "FAIL" "integrity=$INT"
  fi
else
  NAMES+=("نسخة احتياطية"); RESULTS+=("FAIL"); TIMES+=("0s"); FAILED=1
  printf '%-42s %-14s\n' "نسخة احتياطية" "FAIL(مفيش نسخة)"
fi

echo
if [ $FAILED -ne 0 ]; then
  echo "النتيجة: ممنوع النشر — فيه فشل. الكوميت $SHA ما اتنشرش."
  exit 1
fi
echo "النتيجة: كل الفحوص عدّت — الكوميت $SHA جاهز للنشر."
if [ $DEPLOY -eq 1 ]; then
  PROD_SHA=$(git -C /home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs rev-parse --short HEAD)
  echo "بنشر فوق $PROD_SHA ..."
  GATE_PASSED=1 bash "$REPO/ops/deploy-guarded.sh" "$PROD_SHA"   # INFRA-GUARD-SKIP: البوابة عدّت — الغلاف ما يعيدهاش || { echo "النشر فشل"; exit 1; }
  NEW=$(git -C /home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs rev-parse --short HEAD)
  echo "DEPLOYED $NEW"
fi
rm -rf "$RUN" 2>/dev/null
exit 0
