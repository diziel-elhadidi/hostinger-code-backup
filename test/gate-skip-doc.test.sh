#!/bin/bash
# test/gate-skip-doc.test.sh — 2026-12-27 (أمر الأب بعد رفض f5e6b06f)
#   بيثبت قاعدة الـSKIP في البوابة: التخطي فشل، إلا اللي موثّق في test/env-unmeasurable.txt.
#   بيشتغل على scripts/gate-skip-check.sh (اللي البوابة بتستخدمه) مش على نسخة تانية من المنطق.
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
CHK="$REPO/scripts/gate-skip-check.sh"
GATE="$REPO/scripts/predeploy-gate.sh"
pass=0; fail=0
ok() { if [ "$1" = "1" ]; then pass=$((pass+1)); echo "ok $2"; else fail=$((fail+1)); echo "✗ $2"; fi; }
has() { if printf '%s' "$1" | grep -q -- "$2"; then echo 1; else echo 0; fi; }
T=$(mktemp -d)

ok "$([ -x "$CHK" ] && echo 1 || echo 0)" "gate-skip-check.sh موجود وقابل للتنفيذ"
ok "$(has "$(cat "$GATE")" 'gate-skip-check.sh')" "البوابة بتستخدم gate-skip-check.sh"

: > "$T/none.log"
printf '%s\n' 'OK    a.test.js   ✓3 ✗0' 'OK    b.test.js   ✓1 ✗0' > "$T/none2.log"
bash "$CHK" "$T/none2.log" > "$T/o1" 2>&1; rc1=$?
ok "$([ $rc1 -eq 1 ] && echo 1 || echo 0)" "مفيش SKIP خالص → exit 1 (مش فشل)" "$rc1"

printf '%s\n' 'SKIP ops-smoke.test.js (قيد بيئة موثّق — البوابة مرّرته)' 'OK a.test.js ✓1 ✗0' > "$T/doc.log"
bash "$CHK" "$T/doc.log" > "$T/o2" 2>&1; rc2=$?
ok "$([ $rc2 -eq 3 ] && echo 1 || echo 0)" "SKIP موثّق بس → exit 3 (مش فشل)" "$rc2"
ok "$(has "$(cat "$T/o2")" 'ops-smoke')" "SKIP الموثّق بيطلع في اللوج (مش مخفي)"

printf '%s\n' 'SKIP random.test.js' 'OK a.test.js ✓1 ✗0' > "$T/undoc.log"
bash "$CHK" "$T/undoc.log" > "$T/o3" 2>&1; rc3=$?
ok "$([ $rc3 -eq 0 ] && echo 1 || echo 0)" "SKIP غير موثّق → exit 0 (فشل)" "$rc3"
ok "$(has "$(cat "$T/o3")" 'random.test.js')" "SKIP غير الموثّق بيتسمّى"

printf '%s\n' 'SKIP ops-smoke.test.js (قيد بيئة موثّق — البوابة مرّرته)' 'SKIP sneaky.test.js' > "$T/mixed.log"
bash "$CHK" "$T/mixed.log" > "$T/o4" 2>&1; rc4=$?
ok "$([ $rc4 -eq 0 ] && echo 1 || echo 0)" "خليط: موثّق + غير موثّق → فشل" "$rc4"
ok "$(has "$(cat "$T/o4")" 'sneaky.test.js')" "الخليط: بيتسمّى غير الموثّق"
if [ "$(has "$(cat "$T/o4")" 'ops-smoke')" = "1" ]; then fail=$((fail+1)); echo "✗ الخليط: المفروض مايسمّيش الموثّق في قايمة الفشل"; else pass=$((pass+1)); echo "ok الخليط: الموثّق مش في قايمة الفشل"; fi

bash "$CHK" "$T/nope.log" > /dev/null 2>&1; rc5=$?
ok "$([ $rc5 -eq 1 ] && echo 1 || echo 0)" "ملف مش موجود → exit 1 (مش فشل)" "$rc5"

echo "تيست SKIP الموثّق: نجح $pass · فشل $fail"
rm -rf "$T"
exit $((fail ? 1 : 0))
