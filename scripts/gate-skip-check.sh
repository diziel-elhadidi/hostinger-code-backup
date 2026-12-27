#!/bin/bash
# scripts/gate-skip-check.sh — 2026-12-27 (أمر الأب، بعد رفض f5e6b06f)
#   قاعدة محمد 2026-12-25: التخطي في البوابة = فشل.
#   لكن البوابة نفسها بتمرّر test/env-unmeasurable.txt لـrun-all، وrun-all بيطبع
#   «SKIP <ملف> (قيد بيئة موثّق — البوابة مرّرته)». القاعدة القديمة كانت بتفشّل السطر ده كمان،
#   فالبوابة كانت بتفشّل نفسها على قيود بيئة وثّقتها بنفسها.
#   الفرق هنا: SKIP **موثّق** يبان في اللوج ومش فشل · SKIP **غير موثّق** = فشل.
# الاستخدام: gate-skip-check.sh <step.log>
#   exit 0 = فيه SKIP غير موثّق (فشل)   · exit 3 = فيه SKIP موثّق بس (مش فشل) · exit 1 = مفيش SKIP
log="$1"
[ -n "$log" ] && [ -f "$log" ] || exit 1
all=$(grep -E '^SKIP ' "$log" 2>/dev/null)
[ -n "$all" ] || exit 1
undoc=$(printf '%s\n' "$all" | grep -v 'قيد بيئة موثّق')
if [ -n "$undoc" ]; then
  printf '%s\n' "$undoc"
  exit 0
fi
printf '%s\n' "$all"
exit 3
