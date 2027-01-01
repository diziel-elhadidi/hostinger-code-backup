#!/bin/bash
# اختبار البوابة: دليل ناقص لازم يفشل، ودليل كامل لازم يعدي.
set -u
G="${1:-ops-tools/evidence-gate.sh}"   # 2026-12-20: الـCI كان بينادي السكربت من غير مسار البوابة فكان بيفشل قبل أي تيست
T=$(mktemp -d); pass=0; fail=0
ok() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS $1"; else fail=$((fail+1)); echo "FAIL $1 — متوقع $3 وطلع $2"; fi; }
run() { bash "$G" "$1" "$2" >/dev/null 2>&1; echo $?; }

printf 'SHA=abc1234\nTESTS=82/82/0\nFILES=3\nBY=agent\nAT=2026-12-18T09:00:00Z\n' > $T/good.txt
ok "دليل كامل = يعدي" "$(run abc1234 $T/good.txt)" "0"

printf 'SHA=abc1234\nFILES=3\nBY=agent\nAT=2026-12-18T09:00:00Z\n' > $T/notests.txt
ok "من غير TESTS = يفشل" "$(run abc1234 $T/notests.txt)" "1"

printf 'SHA=abc1234\nTESTS=80/82/2\nFILES=3\nBY=agent\nAT=2026-12-18T09:00:00Z\n' > $T/red.txt
ok "فيه فشل في المجموعة = يفشل" "$(run abc1234 $T/red.txt)" "1"

printf 'SHA=zzz9999\nTESTS=82/82/0\nFILES=3\nBY=agent\nAT=2026-12-18T09:00:00Z\n' > $T/wrongsha.txt
ok "SHA مش مطابق = يفشل" "$(run abc1234 $T/wrongsha.txt)" "1"

printf 'SHA=abc1234\nTESTS=82/82/0\nFILES=0\nBY=agent\nAT=2026-12-18T09:00:00Z\n' > $T/nofiles.txt
ok "ملفات صفر = يفشل" "$(run abc1234 $T/nofiles.txt)" "1"

printf 'SHA=abc1234\nTESTS=82/82/0\nFILES=3\nAT=2026-12-18T09:00:00Z\n' > $T/noby.txt
ok "من غير BY = يفشل" "$(run abc1234 $T/noby.txt)" "1"

ok "ملف مش موجود = يفشل" "$(run abc1234 $T/absent.txt)" "1"
rm -rf "$T"
echo "بوابة الدليل: $pass نجح، $fail فشل"
[ "$fail" = 0 ]
