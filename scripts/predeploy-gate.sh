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
# 2026-12-22 (عيب في البوابة — أمر main): البوابة كانت بتقرا الـsha من work/src-publish
# وبتنسخ الكود من نفس المكان، فأي تشغيل من شجرة تانية كان بيفحص كود غير اللي في الشجرة
# اللي انت فيها ويطبع sha مضلل. الافتراضي بقى شجرة السكربت نفسه: الكود والـsha من نفس المصدر.
REPO="${REPO:-$(cd "$(dirname "$0")/.." && pwd)}"
TESTROOT="/home/u203575446/domains/test.diziel.app"
BACKUPS="/home/u203575446/private-backups-diziel"
DEPLOY=0
for a in "$@"; do [ "$a" = "--deploy" ] && DEPLOY=1; done

SHA=$(git -C "$REPO" rev-parse --short HEAD) || { echo "مش قادر أقرا الكوميت"; exit 2; }
export GATE_SHA=$(git -C "$REPO" rev-parse HEAD)   # 2026-12-21: النسخة بتتنسخ من غير .git — التيستات بتقرا الكوميت من هنا
RUN="$TESTROOT/gate-$(date -u +%Y%m%dT%H%M%S)"
mkdir -p "$RUN" || exit 2
echo "بوابة الرفعة — كوميت $SHA — شجرة $REPO — $(date -u +%FT%TZ)"

# 2026-12-22 (قاعدة محمد — بوابة): تيست وبرود لازم يكونوا نفس كوميت main بالظبط.
#   ١. أي كوميت مش موجود على main → رفض.
#   ٢. الكوميت اللي بيترفع لازم يساوي main بالظبط → رفض.
MAINREPO="${MAINREPO:-/home/u203575446/work/src-publish}"
if [ -d "$MAINREPO/.git" ]; then
  MAIN_SHA=$(git -C "$MAINREPO" rev-parse main 2>/dev/null || true)
  HEAD_SHA=$(git -C "$REPO" rev-parse HEAD 2>/dev/null || true)
  if [ -z "$MAIN_SHA" ] || [ -z "$HEAD_SHA" ]; then
    echo "FAIL قاعدة الفروع: مش قادر أقرا main أو كوميت الشجرة"; exit 1
  fi
  if ! git -C "$MAINREPO" merge-base --is-ancestor "$HEAD_SHA" main 2>/dev/null; then
    echo "FAIL قاعدة الفروع: الكوميت $HEAD_SHA مش موجود على main — ممنوع النشر"; exit 1
  fi
  if [ "$HEAD_SHA" != "$MAIN_SHA" ]; then
    echo "FAIL قاعدة الفروع: الشجرة على $HEAD_SHA وmain على $MAIN_SHA — لازم يتطابقوا"; exit 1
  fi
  echo "قاعدة الفروع: الشجرة = main = $MAIN_SHA"
else
  echo "FAIL قاعدة الفروع: مفيش ريبو main على $MAINREPO"; exit 1
fi
echo "نسخة الفحص: $RUN"
rsync -a --exclude node_modules --exclude .git --exclude 'ops-data' "$REPO/" "$RUN/" || { echo "FAIL نسخ الكود"; exit 2; }
[ -d "$REPO/node_modules" ] && ln -sfn "$REPO/node_modules" "$RUN/node_modules"

# 2026-12-22 (أمر main): فحص الاعتماديات أول خطوة. حزمة ناقصة كانت بتخلّي السيرفر يرمي
# استثناء عند التحميل، فكل مسار API يرجّع 500 وتفشل 8 ملفات تيست بعشرات الفحوص —
# والبوابة كانت بتسجّلها «عيب كود». دلوقتي بتفشل بصوت عالي في أول خطوة وبتقول الحزمة الناقصة.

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
  elif [ $rc -eq 2 ]; then res="SKIP"
  elif [ $rc -ne 0 ]; then res="FAIL"; FAILED=1; fi
  NAMES+=("$name"); RESULTS+=("$res"); TIMES+=("${dt}s")
  printf '%-42s %-14s %ss\n' "$name" "$res" "${dt}"
  if [ "$res" != "PASS" ] && [ "$res" != "SKIP" ]; then tail -12 "$RUN/step.log" | sed 's/^/    /'; fi
}

# ١) بوابة قيم المنطق (i18n-gate + خطوة regression)
step "الاعتماديات" 120 npm ls --omit=dev --depth=0
step "i18n-logic-values" 600 node scripts/i18n-logic-values.js

# ٢) كل التيستات (نفس sweep الـregression: test/*.test.js)
step "regression-sweep (كل التيستات)" 5400 node test/run-all.js   # 2026-12-21: السقف ٤٠ دقيقة كان بيقطع السويب (٤٧١ تيست)

# ٣) حارس الشيت — محتاج أسرار الـCI (مش موجودة محليًا)
if [ -n "${SHEET_SYNC_KEY:-}" ] && [ -n "${SHEET_SYNC_URL:-}" ]; then
  step "sheet-guard" 1800 node tools/sheet-guard/guard.mjs --run-tests --budget 1500 --test-timeout 180 --url "$SHEET_SYNC_URL" --header "X-Sync-Key: $SHEET_SYNC_KEY"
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
  bash "$REPO/ops/deploy-guarded.sh" "$PROD_SHA" || { echo "النشر فشل"; exit 1; }
  NEW=$(git -C /home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs rev-parse --short HEAD)
  echo "DEPLOYED $NEW"
fi
rm -rf "$RUN" 2>/dev/null
exit 0
