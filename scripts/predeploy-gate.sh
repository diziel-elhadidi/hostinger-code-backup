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
GUARD_ONLY=0
for a in "$@"; do
  [ "$a" = "--deploy" ] && DEPLOY=1
  [ "$a" = "--guard-only" ] && GUARD_ONLY=1   # 2026-12-23 (أمر-٢٣٤): فحص الحاجز لوحده — للتيست
done

# 2026-12-23 (أمر-٢٣٤): حاجز — البوابة مش بتقيس أي حاجة غير الكوميت اللي هينشر.
# السبب: REPO الافتراضي كان /home/u203575446/work/src-publish (كان على 74ceb19f) بينما
# الشجرة اللي بتنشر كانت على 41a08fb4 — يعني كل بوابة "عدّت" كانت بتقيس مستودعًا آخر.
# الشرط: HEAD بتاع REPO لازم يساوي الـsha المطلوب، والشجرة نضيفة (?? node_modules مستثنى).
_WANT_SHA="${GATE_WANT_SHA:-}"
if [ -z "$_WANT_SHA" ]; then
  _WANT_SHA="$(git -C "$(cd "$(dirname "$0")/.." && pwd)" rev-parse HEAD 2>/dev/null || true)"
fi
if [ -z "$_WANT_SHA" ]; then
  echo "GATE_REFUSED_NO_TARGET_SHA — مفيش sha هدف (مرّر GATE_WANT_SHA أو شغّل من داخل الشجرة اللي هتنشر)"; exit 2
fi
_REPO_SHA="$(git -C "$REPO" rev-parse HEAD 2>/dev/null || true)"
if [ "$_REPO_SHA" != "$_WANT_SHA" ]; then
  echo "GATE_REFUSED_REPO_MISMATCH — REPO=$REPO"
  echo "  HEAD المقاس = ${_REPO_SHA:-<none>}"
  echo "  sha المطلوب = $_WANT_SHA"
  echo "  البوابة مش هتقيس حاجة غير اللي هتنشر. مرّر REPO=<الشجرة اللي هتنشر>."; exit 2
fi
_DIRTY="$(git -C "$REPO" status --porcelain 2>/dev/null | grep -v '^?? node_modules' || true)"
if [ -n "$_DIRTY" ]; then
  echo "GATE_REFUSED_DIRTY_TREE — الشجرة فيها تعديلات غير محفوظة:"
  printf '%s\n' "$_DIRTY" | head -5; exit 2
fi
export GATE_MEASURED_SHA="$_REPO_SHA"
echo "GATE_GUARD_OK sha=$_REPO_SHA repo=$REPO"
[ "$GUARD_ONLY" = "1" ] && exit 0
# 2026-12-24 (أمر محمد عبر تليجرام 245324016): قيود البيئة الموثّقة.
# البوابة تقرا test/env-unmeasurable.txt وتستثني الملفات اللي فيه **بس** — الصيغة إلزامية
# <الملف>|<كود السبب>|<الدليل>. أي سطر بلا سبب أو بلا دليل = FAIL_ENVU_NO_EVIDENCE والباب يقفل.
# كل استثناء بيتكتب سطر في deploy.log باسم الملف وسببه ودليله. الاستثناء مش نجاح: بيتطبع SKIP صريح.
ENVU_FILE="$REPO/test/env-unmeasurable.txt"
ENVU_SKIP=""
if [ -f "$ENVU_FILE" ]; then
  while IFS='|' read -r _f _c _e; do
    case "$_f" in ''|'#'*) continue;; esac
    _f="$(printf '%s' "$_f" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
    _c="$(printf '%s' "$_c" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
    _e="$(printf '%s' "$_e" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
    if [ -z "$_f" ]; then continue; fi
    if [ -z "$_c" ] || [ -z "$_e" ]; then
      echo "FAIL_ENVU_NO_EVIDENCE — $_f في test/env-unmeasurable.txt بلا كود سبب أو بلا دليل"; exit 1
    fi
    ENVU_SKIP="${ENVU_SKIP:+$ENVU_SKIP,}$_f"
    echo "ENVU_SKIP $_f | $_c"
    printf 'ENVU_EXEMPT | %s | file=%s | code=%s | sha=%s | evidence=%s\n' "$(date -u +%FT%TZ)" "$_f" "$_c" "${_REPO_SHA:0:10}" "$_e" >> "$BACKUPS/deploy.log"
  done < "$ENVU_FILE"
fi
export RUN_ALL_SKIP="$ENVU_SKIP"

SHA=$(git -C "$REPO" rev-parse --short HEAD) || { echo "مش قادر أقرا الكوميت"; exit 2; }
export GATE_SHA=$(git -C "$REPO" rev-parse HEAD)   # 2026-12-21: النسخة بتتنسخ من غير .git — التيستات بتقرا الكوميت من هنا
export GATE_REPO="$REPO"   # 2026-12-24: التيستات اللي بتقرا git log (cleanup-csrf) تقيس على .git بتاع الشجرة الأصلية
RUN="$TESTROOT/gate-$(date -u +%Y%m%dT%H%M%S)"
mkdir -p "$RUN" || exit 2
# نحذف نسخة الفحص بعد النجاح فقط، ونحتفظ بها وبالسجل عند الفشل.
finish_predeploy_run() {
  local rc="$1"
  if [ "$rc" -eq 0 ]; then
    rm -rf -- "$RUN" || echo "GATE_RUN_CLEANUP_WARN $RUN" >&2
  else
    printf 'GATE_RUN_KEPT %s rc=%s\n' "$RUN" "$rc" || :
    printf 'GATE_RUN_KEPT %s rc=%s\n' "$RUN" "$rc" >> "$BACKUPS/deploy.log" ||
      echo "GATE_RUN_LOG_WARN $RUN" >&2
  fi
  return "$rc"
}
trap 'finish_predeploy_run "$?"' EXIT
echo "بوابة الرفعة — كوميت $SHA — $(date -u +%FT%TZ)"
echo "نسخة الفحص: $RUN"
rsync -a --exclude node_modules --exclude .git --exclude 'ops-data' "$REPO/" "$RUN/" || { echo "FAIL نسخ الكود"; exit 2; }
[ -d "$REPO/node_modules" ] && ln -sfn "$REPO/node_modules" "$RUN/node_modules"

FAILED=0
declare -a NAMES RESULTS TIMES
# 2026-12-27 (أمر الأب 272979515): استثناءات مكتوبة، سطر لكل خطوة. الاستثناء بيطبع GATE_EXEMPT في اللوج
# وبيشيل الفشل — بس مبيتشالش الخطوة نفسها. مفيش استثناء مخفي: السطر لازم يكون في الملف ومطبوع في اللوج.
GATE_EXEMPTIONS="${GATE_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}/ops/gate-exemptions.txt"
step() {
  local name="$1"; shift
  local t0=$(date +%s)
  # 2026-12-21 (عيب في البوابة): rc كان بياخد حالة آخر أمر في الأنبوب (sed/grep) مش حالة الخطوة نفسها.
  # مع pipefail، أي خطوة مخرجها مفيهوش سطر يبدأ بـOK/FAIL/SKIP كانت بتتحسب FAIL وهي ناجحة (زي i18n-logic-values).
  # دلوقتي: بنشغّل الخطوة، بناخد حالتها الحقيقية، وبعدها بنطبع السطور المهمة من اللوج.
  local rc=0
  ( cd "$RUN" && timeout "$1" "${@:2}" ) > "$RUN/step.log" 2>&1 || rc=$?
  # 2026-12-27 (أمر main): step.log كان بيتكتب فوقه بكل خطوة، فلوج السويب (٤٤ دقيقة) كان بيضيع عند أي
  # خطوة بعده — وده اللي خلّى اسم الملف الـCRASH مش معروف في رفض 4a60b4a7. دلوقتي كل خطوة بتتحفظ.
  mkdir -p "$RUN/steps" 2>/dev/null || true
  { printf '### step=%s rc=%s at=%s\n' "$name" "$rc" "$(date -u +%FT%TZ)"; cat "$RUN/step.log" 2>/dev/null; } >> "$RUN/steps/$name.log" 2>/dev/null || true
  grep -E "^(OK|FAIL|SKIP) |✗|✓" "$RUN/step.log" | sed "s/^/    /" || true
  local t1=$(date +%s); local dt=$((t1-t0))
  local res="PASS"
  local prev_failed="$FAILED"
  if [ $rc -eq 124 ]; then res="FAIL(timeout)"; FAILED=1
  elif [ $rc -eq 2 ] && [ "${ALLOW_SKIP:-0}" = "1" ]; then res="FAIL(SKIP-غير-مُثبت)"; FAILED=1   # 2026-12-25 (أمر محمد): التخطي في البوابة = فشل، مش نجاح
  elif [ $rc -eq 2 ]; then res="FAIL(rc2-بلا-إذن)"; FAILED=1
  elif [ $rc -ne 0 ]; then res="FAIL"; FAILED=1; fi
  # 2026-12-25 (أمر main): علامة فشل في اللوج = FAIL حتى لو rc=0 — البوابة كانت بتاخد كود الخروج بس
  if [ "$res" = "PASS" ] && ! bash "$(dirname "$0")/gate-marks.sh" "$RUN/step.log" 0 >/dev/null 2>&1; then res="FAIL(علامة فشل)"; FAILED=1; fi
  # 2026-12-27 (أمر الأب 272979515): استثناء مكتوب وبيّن — بيطبع GATE_EXEMPT، مبيتخباش، والخطوة بتفضل في البوابة.
  if [ "$res" != "PASS" ] && [ "$res" != "SKIP" ]; then
    local _ex=""
    if _ex=$(bash "$(dirname "$0")/gate-exempt.sh" "$name" "$GATE_EXEMPTIONS" 2>/dev/null); then
      printf 'GATE_EXEMPT %s — %s\n' "$name" "$_ex"
      res="EXEMPT(مُستثنى)"; FAILED="$prev_failed"
    fi
  fi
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
# 2026-12-27 (أمر الأب): قالب الدريل كقاعدة مصدر لفحص السكيما (schema-parity) — الفحص التالت بيقارن
# جداول schema.sql بالقاعدة الحقيقية بدل ما يتخطى. القالب بيتبني في أول الران.
DZ_SRC_DB="${DZ_SRC_DB:-/home/u203575446/domains/test.diziel.app/restore-drill-seed-template.db}"
export DZ_SRC_DB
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
# 2026-12-25 (أمر محمد): تخطي = فشل. البوابة مايعدّيهاش حاجة مش متأكدة، حتى لو التيست نفسه
# بيسمح بـSKIP لما البيئة ناقصة. الـSKIP يفضل مسموح في ران التيست، مش هنا.
# 2026-12-27 (أمر الأب بعد رفض f5e6b06f): القاعدة القديمة كانت بتفشل كل سطر SKIP — بما فيهم
# اللي البوابة نفسها بتمرره من test/env-unmeasurable.txt، فالبوابة كانت بتفشل نفسها.
# دلوقتي: SKIP غير موثق = فشل · SKIP موثق = بيبان في اللوج ومش فشل. المنطق في gate-skip-check.sh.
if [ "$res" = "PASS" ]; then
  SKIP_OUT=$(bash "$(dirname "$0")/gate-skip-check.sh" "$RUN/step.log"); SKIP_RC=$?
  if [ $SKIP_RC -eq 0 ]; then
    res="FAIL(SKIP-غير_مثبت)"; FAILED=1
    echo "    SKIP في البوابة = فشل (مش موثق في test/env-unmeasurable.txt):"
    printf "%s\n" "$SKIP_OUT" | head -10 | sed "s/^/      /"
  elif [ $SKIP_RC -eq 3 ]; then
    echo "    SKIP موثق (مش فشل — test/env-unmeasurable.txt):"
    printf "%s\n" "$SKIP_OUT" | head -10 | sed "s/^/      /"
  fi
fi
NAMES+=("regression-sweep (مقابل البيزلاين)"); RESULTS+=("$res"); TIMES+=("${dt}s")
printf '%-42s %-14s %ss\n' "regression-sweep (مقابل البيزلاين)" "$res" "${dt}"
if [ "$res" != "PASS" ] && [ "$res" != "SKIP" ]; then tail -12 "$RUN/step.log" | sed 's/^/    /'; fi

# 2026-12-25 (أمر محمد 254491777): أسرار الحارس تتسجّل على السيرفر، مش في جيت.
# الملف ٠٦٠٠ بره الشجرة ($HOME/.sheet-guard.env) وبيتقرا هنا بس؛ القيم ماتطبعش ولا تتدوّن.
if [ -f "$HOME/.sheet-guard.env" ]; then
  set -a; . "$HOME/.sheet-guard.env"; set +a
  echo "    أسرار الحارس: اتقرأت من $HOME/.sheet-guard.env (SHEET_SYNC_KEY=${SHEET_SYNC_KEY:+مضبوط} SHEET_SYNC_URL=${SHEET_SYNC_URL:+مضبوط})"
fi

# ٣) حارس الشيت — محتاج أسرار الـCI (مش موجودة محليًا)
# 2026-12-27 (أمر الأب): الحارس بيقرا الشيت الحقيقي بمفتاح service account — قراءة بس، المفتاح 600 بره الشجرة.
# الأولوية للـservice account لأن /api/sheet-export بيرجّع بيانات أعمال مش شيت «بنود الكود».
SA_KEY="${SHEET_SA_KEY:-$HOME/private-backups-diziel/secrets/sheet-guard-sa.json}"
if [ -f "$SA_KEY" ]; then
  echo "    حارس الشيت: قراءة بمفتاح service account ($SA_KEY)"
  ALLOW_SKIP=1 step "sheet-guard" 1800 node tools/sheet-guard/guard.mjs --strict --run-tests --budget 1500 --test-timeout 180 --service-account "$SA_KEY" --prod-sha "$PROD_SHA10"
elif [ -n "${SHEET_SYNC_KEY:-}" ] && [ -n "${SHEET_SYNC_URL:-}" ]; then
  ALLOW_SKIP=1 step "sheet-guard" 1800 node tools/sheet-guard/guard.mjs --strict --run-tests --budget 1500 --test-timeout 180 --url "$SHEET_SYNC_URL" --header "X-Sync-Key: $SHEET_SYNC_KEY" --prod-sha "$PROD_SHA10"
else
  NAMES+=("sheet-guard"); RESULTS+=("FAIL(مفيش أسرار)"); TIMES+=("0s"); FAILED=1   # 2026-12-25: SKIP في البوابة = فشل
  printf '%-42s %-14s\n' "sheet-guard" "FAIL(مفيش أسرار)"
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
  bash "$(cd "$(dirname "$0")/.." && pwd)/ops/gate-proof.sh" write "$(git -C "$REPO" rev-parse HEAD)" fail "{\"run\":\"$RUN\",\"short\":\"$SHA\"}" >/dev/null 2>&1 || true
  exit 1
fi
# ٣١ ديسمبر ٢٠٢٦ (أمر main، DEF-122): فحص مفاتيح النسب في إعدادات البيئة **قبل** الفليب.
# الكود مابيرجعش لرقم افتراضي (RATES-NOT-CONFIGURED) — يعني إعداد ناقص على برود = التسعير كله يقف بعد النشر.
RATES_PREFLIGHT_DB="${RATES_PREFLIGHT_DB:-/home/u203575446/ops-data/app.db}"
if ! node "$GATE_ROOT/ops/rates-preflight.js" --db "$RATES_PREFLIGHT_DB"; then
  echo "النتيجة: ممنوع النشر — مفاتيح النسب ناقصة في الإعدادات ($RATES_PREFLIGHT_DB)."
  bash "$(cd "$(dirname "$0")/.." && pwd)/ops/gate-proof.sh" write "$(git -C "$REPO" rev-parse HEAD)" fail '{"step":"rates-preflight"}' >/dev/null 2>&1 || true
  exit 1
fi
echo "النتيجة: كل الفحوص عدّت — الكوميت $SHA جاهز للنشر."
# 2026-12-23 (أمر main): إثبات مكتوب — ops/deploy-guarded.sh بيقراه ويتحقق إن الـsha هو نفسه اللي اتنشر
bash "$(cd "$(dirname "$0")/.." && pwd)/ops/gate-proof.sh" write "$(git -C "$REPO" rev-parse HEAD)" pass "{\"run\":\"$RUN\",\"short\":\"$SHA\"}" >/dev/null 2>&1 || echo "WARN: فشل كتابة إثبات البوابة — النشر هيتقفل"
if [ $DEPLOY -eq 1 ]; then
  PROD_SHA=$(git -C /home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs rev-parse --short HEAD)
  echo "بنشر فوق $PROD_SHA ..."
  # ٢٥ ديسمبر ٢٠٢٦ (أمر محمد عبر main): نسخة قبل النشر. آخر مجلد predeploy على برود كان ٢٠٢٦-١٢-١٥،
  # والبند رقم ٤ فوق بيفحص آخر نسخة موجودة بس — مابيعملش نسخة. الفشل هنا = ممنوع النشر.
  SNAP_OUT=$(bash "$GATE_ROOT/ops/predeploy-snapshot.sh" "$(git -C "$REPO" rev-parse --short HEAD)" 2>&1) || { echo "ممنوع النشر — نسخة ما قبل النشر فشلت: $SNAP_OUT"; exit 1; }
  echo "$SNAP_OUT"
  GATE_PASSED=1 bash "$REPO/ops/deploy-guarded.sh" "$PROD_SHA"   # INFRA-GUARD-SKIP: البوابة عدّت — الغلاف ما يعيدهاش || { echo "النشر فشل"; exit 1; }
  NEW=$(git -C /home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs rev-parse --short HEAD)
  echo "DEPLOYED $NEW"
fi
exit 0
