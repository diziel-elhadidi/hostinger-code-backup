#!/bin/bash
# test/gate-skip-doc.test.sh — 2026-12-27 (أمر الأب)
#   قاعدة الـSKIP في البوابة: التخطي فشل، إلا SKIP لملف مكتوب بالاسم في test/env-unmeasurable.txt
#   بسطر فيه كود سبب **ودليل**. ملف مش في الملف · سطر بلا سبب · سطر بلا دليل = فشل.
#   بيشتغل على scripts/gate-skip-check.sh (اللي البوابة بتستخدمه).
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
CHK="$REPO/scripts/gate-skip-check.sh"
GATE="$REPO/scripts/predeploy-gate.sh"
ENVF="$REPO/test/env-unmeasurable.txt"
pass=0; fail=0
ok() { if [ "$1" = "1" ]; then pass=$((pass+1)); echo "ok $2"; else fail=$((fail+1)); echo "✗ $2"; fi; }
has() { if printf '%s' "$1" | grep -q -- "$2"; then echo 1; else echo 0; fi; }
T=$(mktemp -d)

ok "$([ -x "$CHK" ] && echo 1 || echo 0)" "gate-skip-check.sh موجود وقابل للتنفيذ"
ok "$(has "$(cat "$GATE")" 'gate-skip-check.sh')" "البوابة بتستخدم gate-skip-check.sh"

printf '%s\n' 'OK    a.test.js   ✓3 ✗0' 'OK    b.test.js   ✓1 ✗0' > "$T/none.log"
bash "$CHK" "$T/none.log" > "$T/o1" 2>&1; rc=$?
ok "$([ $rc -eq 1 ] && echo 1 || echo 0)" "مفيش SKIP خالص → exit 1 (مش فشل)" "$rc"

# موثّق فعلاً: ملف موجود في الملف الحقيقي بسبب ودليل
first=$(grep -v '^#' "$ENVF" | grep '|' | head -1 | cut -d'|' -f1)
ok "$([ -n "$first" ] && echo 1 || echo 0)" "في ملف قيود بيئة سطر موثّق نستخدمه ($first)"
printf 'SKIP %s (قيد بيئة موثّق — البوابة مرّرته)\n' "$first" > "$T/doc.log"
bash "$CHK" "$T/doc.log" "$ENVF" > "$T/o2" 2>&1; rc=$?
ok "$([ $rc -eq 3 ] && echo 1 || echo 0)" "SKIP لملف موثّق بسبب ودليل → exit 3 (مش فشل)" "$rc"
ok "$(has "$(cat "$T/o2")" "$first")" "الـSKIP الموثّق بيطلع في اللوج (مش مخفي)"

printf '%s\n' 'SKIP random.test.js' > "$T/undoc.log"
bash "$CHK" "$T/undoc.log" "$ENVF" > "$T/o3" 2>&1; rc=$?
ok "$([ $rc -eq 0 ] && echo 1 || echo 0)" "SKIP لملف مش في قايمة القيود → فشل" "$rc"
ok "$(has "$(cat "$T/o3")" 'random.test.js')" "الملف غير الموثّق بيتسمّى"

# ملف في القايمة بس بلا دليل
printf '%s\n' 'noevidence.test.js|ENV_NO_LIVE_SERVER|' > "$T/env-nodoc.txt"
printf '%s\n' 'SKIP noevidence.test.js' > "$T/nodoc.log"
bash "$CHK" "$T/nodoc.log" "$T/env-nodoc.txt" > "$T/o4" 2>&1; rc=$?
ok "$([ $rc -eq 0 ] && echo 1 || echo 0)" "سطر في القايمة بلا دليل → فشل" "$rc"

# ملف في القايمة بس بلا كود سبب
printf '%s\n' 'nocode.test.js||دليل موجود' > "$T/env-nocode.txt"
printf '%s\n' 'SKIP nocode.test.js' > "$T/nocode.log"
bash "$CHK" "$T/nocode.log" "$T/env-nocode.txt" > "$T/o5" 2>&1; rc=$?
ok "$([ $rc -eq 0 ] && echo 1 || echo 0)" "سطر في القايمة بلا كود سبب → فشل" "$rc"

# خليط: موثّق + غير موثّق → فشل، وبيسمّي غير الموثّق بس
printf '%s\n' "SKIP $first" 'SKIP sneaky.test.js' > "$T/mixed.log"
bash "$CHK" "$T/mixed.log" "$ENVF" > "$T/o6" 2>&1; rc=$?
ok "$([ $rc -eq 0 ] && echo 1 || echo 0)" "خليط → فشل" "$rc"
ok "$(has "$(cat "$T/o6")" 'sneaky.test.js')" "الخليط: بيتسمّى غير الموثّق"
if [ "$(has "$(cat "$T/o6")" "$first")" = "1" ]; then fail=$((fail+1)); echo "✗ الخليط: المفروض مايسمّيش الموثّق"; else pass=$((pass+1)); echo "ok الخليط: الموثّق مش في قايمة الفشل"; fi

bash "$CHK" "$T/nope.log" > /dev/null 2>&1; rc=$?
ok "$([ $rc -eq 1 ] && echo 1 || echo 0)" "ملف مش موجود → exit 1 (مش فشل)" "$rc"

echo "تيست SKIP الموثّق: نجح $pass · فشل $fail"
rm -rf "$T"
exit $((fail ? 1 : 0))
