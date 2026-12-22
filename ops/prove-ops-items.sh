#!/bin/bash
# ops/prove-ops-items.sh — إثبات بنود «محتاجة السيرفر» بأمر واحد (٢٢ ديسمبر ٢٠٢٦).
#
# كل بند بيطلع سطر: البند · النتيجة · الدليل. النتيجة: PASS / FAIL / SKIP / INFO.
# قراءة بس — مابيكتبش ولا بيحذف. بيتشغّل على السيرفر من نسخة الكود:
#   bash ops/prove-ops-items.sh [--with-tests]
#
# الإعداد (اختياري): DATA_DIR · DZ_TREE (مسار شجرة النشر) · DZ_REMOTE (origin)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA_DIR="${DATA_DIR:-$ROOT/data}"
TREE="${DZ_TREE:-$ROOT}"
DB="$DATA_DIR/app.db"
WITH_TESTS=0
[ "${1:-}" = "--with-tests" ] && WITH_TESTS=1

ROWS=()
row() { ROWS+=("$1|$2|$3"); }
sqlite_q() { sqlite3 "$DB" "$1" 2>/dev/null | head -1; }
have_db() { [ -f "$DB" ]; }

# ---- TG-08: وصول التنبيهات ----
if have_db; then
  SENT=$(sqlite_q "SELECT COUNT(*) FROM ops_alerts WHERE sent=1;")
  KINDS=$(sqlite_q "SELECT COUNT(DISTINCT key) FROM ops_alerts WHERE sent=1;")
  if [ -n "${SENT:-}" ] && [ "$SENT" -gt 0 ] 2>/dev/null; then row "TG-08 وصول التنبيهات" "PASS" "أُرسل $SENT تنبيه · $KINDS مفتاح مختلف · via=telegram في ops_alerts"
  else row "TG-08 وصول التنبيهات" "FAIL" "مفيش تنبيه واحد sent=1 في ops_alerts"; fi
else row "TG-08 وصول التنبيهات" "SKIP" "مفيش قاعدة في $DB"; fi

# ---- INFRA-GIT-TESTTREE: الشجرة نضيفة ----
if [ -d "$TREE/.git" ]; then
  DIRTY=$(git -C "$TREE" status --porcelain 2>/dev/null | wc -l | tr -d ' ')
  if [ "$DIRTY" = "0" ]; then row "INFRA-GIT-TESTTREE شجرة نضيفة" "PASS" "git status فاضي على $(git -C "$TREE" rev-parse --short HEAD 2>/dev/null)"
  else row "INFRA-GIT-TESTTREE شجرة نضيفة" "FAIL" "$DIRTY ملف متعدّل بره الريبو"; fi
else row "INFRA-GIT-TESTTREE شجرة نضيفة" "SKIP" "مفيش git في $TREE"; fi

# ---- INFRA-MAIN-DIVERGED ----
if [ -d "$TREE/.git" ] && git -C "$TREE" rev-parse --verify --quiet origin/main >/dev/null; then
  CNT=$(git -C "$TREE" rev-list --left-right --count origin/main...origin/release 2>/dev/null)
  L=$(echo "$CNT" | awk '{print $1}'); R=$(echo "$CNT" | awk '{print $2}')
  if [ "${L:-1}" = "0" ] && [ "${R:-1}" = "0" ]; then row "INFRA-MAIN-DIVERGED" "PASS" "main = release (0/0)"
  else row "INFRA-MAIN-DIVERGED" "INFO" "main متقدّم $L · release متقدّم $R — لازم يتوثّق"; fi
else row "INFRA-MAIN-DIVERGED" "SKIP" "مفيش origin/main في $TREE"; fi

# ---- INFRA-QA-LEFTOVER ----
if have_db; then
  T=$(sqlite_q "SELECT COUNT(*) FROM trucks WHERE is_test=1;"); P=$(sqlite_q "SELECT COUNT(*) FROM parties WHERE is_test=1;")
  D2=$(sqlite_q "SELECT COUNT(*) FROM drivers WHERE is_test=1;"); O=$(sqlite_q "SELECT COUNT(*) FROM operations WHERE is_test=1;")
  SUM=$(( ${T:-0} + ${P:-0} + ${D2:-0} + ${O:-0} ))
  if [ "$SUM" = "0" ]; then row "INFRA-QA-LEFTOVER صفوف QA" "PASS" "صفر صف اختبار في الأربعة"
  else row "INFRA-QA-LEFTOVER صفوف QA" "FAIL" "شاحنات ${T:-?} · أطراف ${P:-?} · سواقين ${D2:-?} · عمليات ${O:-?}"; fi
else row "INFRA-QA-LEFTOVER صفوف QA" "SKIP" "مفيش قاعدة"; fi

# ---- نزاهة البيانات (جديد ٢٢ ديسمبر) ----
if have_db && command -v node >/dev/null; then
  ORPH=$(node "$ROOT/ops/integrity-audit.js" --db "$DB" --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);console.log(j.orphans_total+' '+j.with_orphans.length)}catch(e){console.log('? ?')}})" 2>/dev/null)
  OT=$(echo "$ORPH" | awk '{print $1}'); OC=$(echo "$ORPH" | awk '{print $2}')
  if [ "${OT:-?}" = "0" ]; then row "نزاهة البيانات: صفوف يتيمة" "PASS" "صفر صف يتيم"
  else row "نزاهة البيانات: صفوف يتيمة" "FAIL" "${OT:-?} صف يتيم في ${OC:-?} عمود"; fi
else row "نزاهة البيانات: صفوف يتيمة" "SKIP" "مفيش قاعدة أو node"; fi

# ---- الترحيلات ----
if command -v node >/dev/null; then
  UNS=$(node "$ROOT/ops/migrations-audit.js" --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);console.log(j.unsafe.length+'/'+j.alters)}catch(e){console.log('?/?')}})")
  N=${UNS%%/*}
  if [ "${N:-?}" = "0" ]; then row "الترحيلات: ALTER بلا حماية" "PASS" "كل الـALTER محمي"
  else row "الترحيلات: ALTER بلا حماية" "FAIL" "${N} من ${UNS##*/} — node ops/migrations-audit.js"; fi
else row "الترحيلات: ALTER بلا حماية" "SKIP" "مفيش node"; fi

# ---- الإشعارات المحبوسة (المؤقّت شغال؟) ----
if have_db && command -v node >/dev/null; then
  HOLD=$(node "$ROOT/ops/hold-audit.js" "$DB" --json 2>/dev/null)
  HR=$(printf '%s' "$HOLD" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);if(j.error){console.log('ERR '+j.error)}else{console.log(j.holds.releasable_now+' '+j.holds.total_held)}}catch(e){console.log('? ?')}})")
  REL=$(echo "$HR" | awk '{print $1}'); TOT=$(echo "$HR" | awk '{print $2}')
  if [ "${REL:-?}" = "0" ]; then row "الإشعارات المحبوسة" "PASS" "مفيش حبس متراكم (إجمالي $TOT)"
  else row "الإشعارات المحبوسة" "FAIL" "$REL جاهز للتحرير من $TOT — مؤقّت الإطلاق مش شغال"; fi
else row "الإشعارات المحبوسة" "SKIP" "مفيش قاعدة أو node"; fi

# ---- المراقب ----
WST="$DATA_DIR/watchdog-state.json"
if [ -f "$WST" ]; then
  WD=$(node -e "try{const j=require('$WST');const age=Math.round((Date.now()-Date.parse(j.last_check||0))/60000);console.log((j.down?'down':'up')+' '+age+' '+(j.fails||0))}catch(e){console.log('? ? ?')}" 2>/dev/null)
  STATE=$(echo "$WD" | awk '{print $1}'); AGE=$(echo "$WD" | awk '{print $2}'); FAILS=$(echo "$WD" | awk '{print $3}')
  if [ "$STATE" = "up" ] && [ "${AGE:-999}" -lt 10 ] 2>/dev/null; then row "المراقب (watchdog)" "PASS" "سليم · آخر فحص قبل ${AGE} دقيقة"
  else row "المراقب (watchdog)" "FAIL" "الحالة ${STATE:-?} · آخر فحص قبل ${AGE:-?} دقيقة · فشل ورا بعض ${FAILS:-?}"; fi
else row "المراقب (watchdog)" "SKIP" "مفيش ملف حالة — الكرون مش متسطّب"; fi

# ---- آخر نسخة احتياطية ----
LJ="$DATA_DIR/backups-archive/latest.json"
if [ -f "$LJ" ]; then
  BK=$(node -e "try{const j=require('$LJ');const h=Math.round((Date.now()-Date.parse(j.at||j.built_at||0))/3600000);console.log((j.name||'?')+' '+h)}catch(e){console.log('? ?')}" 2>/dev/null)
  BNAME=$(echo "$BK" | awk '{print $1}'); BH=$(echo "$BK" | awk '{print $2}')
  if [ "${BH:-999}" -lt 30 ] 2>/dev/null; then row "آخر نسخة احتياطية" "PASS" "$BNAME · عمرها ${BH} ساعة"
  else row "آخر نسخة احتياطية" "FAIL" "$BNAME · عمرها ${BH:-?} ساعة (أقدم من ٣٠)"; fi
else row "آخر نسخة احتياطية" "SKIP" "مفيش latest.json"; fi

# ---- السويب (اختياري) ----
if [ "$WITH_TESTS" = "1" ] && command -v node >/dev/null; then
  OUT=$(cd "$TREE" && timeout 3600 node test/run-all.js 2>&1); RC=$?
  FAILED=$(printf '%s' "$OUT" | grep -c '^FAIL' || true)
  if [ "$RC" = "0" ]; then row "INFRA-SWEEP-20 السويب" "PASS" "كل التيستات عدّت"
  else row "INFRA-SWEEP-20 السويب" "FAIL" "$FAILED ملف فاشل — التفاصيل في اللوج"; fi
else row "INFRA-SWEEP-20 السويب" "SKIP" "شغّل بـ--with-tests"; fi

# ---- الجدول ----
printf '\n%-34s %-6s %s\n' "البند" "النتيجة" "الدليل"
printf '%s\n' "-------------------------------------------------------------------------------"
BAD=0
for r in "${ROWS[@]}"; do
  IFS='|' read -r a b c <<< "$r"
  printf '%-34s %-6s %s\n' "$a" "$b" "$c"
  [ "$b" = "FAIL" ] && BAD=$((BAD+1))
done
printf '%s\n' "-------------------------------------------------------------------------------"
echo "فاشل: $BAD من ${#ROWS[@]}"
exit $([ "$BAD" -gt 0 ] && echo 1 || echo 0)
