#!/bin/bash
# scripts/gate-skip-check.sh — 2026-12-27 (أمر الأب بعد رفض f5e6b06f، وتصحيح 12:13)
#   قاعدة محمد 2026-12-25: التخطي في البوابة = فشل.
#   الاستثناء الوحيد: SKIP لملف **مكتوب بالاسم** في test/env-unmeasurable.txt بسطر فيه
#   كود سبب **ودليل** (الصيغة: <الملف>|<كود السبب>|<الدليل>). أي SKIP تاني = فشل:
#   ملف مش في الملف، أو سطر بلا سبب، أو سطر بلا دليل.
# الاستخدام: gate-skip-check.sh <step.log> [env-unmeasurable.txt]
#   exit 0 = فيه SKIP غير موثّق (فشل) · exit 3 = كله موثّق (مش فشل) · exit 1 = مفيش SKIP
log="$1"
envf="${2:-test/env-unmeasurable.txt}"
[ -n "$log" ] && [ -f "$log" ] || exit 1
all=$(grep -E '^SKIP ' "$log" 2>/dev/null)
[ -n "$all" ] || exit 1
undoc=""
doc=""
while IFS= read -r line; do
  [ -n "$line" ] || continue
  fname=$(printf '%s' "$line" | sed -E 's/^SKIP[[:space:]]+([^[:space:]]+).*/\1/')
  hit=""
  if [ -n "$fname" ] && [ -f "$envf" ]; then
    pat=$(printf '%s' "$fname" | sed 's/[.[\*^$/]/\\&/g')
    hit=$(grep -E "^${pat}\|" "$envf" 2>/dev/null | grep -v '^#' | head -1)
    if [ -n "$hit" ]; then
      code=$(printf '%s' "$hit" | cut -d'|' -f2 | tr -d ' \t')
      evid=$(printf '%s' "$hit" | cut -d'|' -f3- | tr -d ' \t')
      if [ -z "$code" ] || [ -z "$evid" ]; then hit=""; fi
    fi
  fi
  if [ -n "$hit" ]; then doc="${doc}${line}"$'\n'; else undoc="${undoc}${line}"$'\n'; fi
done <<< "$all"
if [ -n "$undoc" ]; then printf '%s' "$undoc"; exit 0; fi
printf '%s' "$doc"
exit 3
