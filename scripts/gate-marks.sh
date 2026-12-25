#!/usr/bin/env bash
# 2026-12-25 (أمر main): عدّاد علامات موحّد لبوابة النشر — نفس منطق test/_marks.js.
# العيب: البوابة كانت بتاخد كود الخروج بس، فتيست بيطبع علامة فشل ويخرج 0 كان بيعدّي PASS.
# القاعدة: أي علامة فشل = FAIL حتى لو rc=0.
#   علامة الفشل: ✗ متبوعة برقم أكبر من صفر (✗1 / ✗ 3) أو سطر يبدأ بـx ومسافة.
#   ✗0 مش علامة فشل — دي خانة العدد في ملخص التيست.
# وعدّ ok/x الإنجليزي كمان زي ✓/✗.
L="${1:?usage: gate-marks.sh <logfile> [rc]}"
RC="${2:-0}"
fails=$(grep -cE '(✗[ \t]*[1-9]|^x[ \t])' "$L" 2>/dev/null || true); [ -z "$fails" ] && fails=0
pass=$(grep -cE '(✓|^ok[ \t])' "$L" 2>/dev/null || true); [ -z "$pass" ] && pass=0
echo "MARKS pass=$pass fail=$fails rc=$RC"
if [ "$fails" -gt 0 ]; then echo "FAIL_MARKS"; exit 1; fi
if [ "$RC" -ne 0 ]; then echo "FAIL_RC"; exit 1; fi
echo "PASS"; exit 0
