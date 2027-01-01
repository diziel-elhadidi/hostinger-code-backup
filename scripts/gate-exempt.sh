#!/bin/bash
# scripts/gate-exempt.sh — 2026-12-27 (أمر الأب 272979515)
# استثناء مكتوب لخطوة بوابة. الاستخدام: gate-exempt.sh <اسم-الخطوة> [ملف-الاستثناءات]
#   - بيطبع نص الاستثناء ويخرج 0 لو الخطوة مستثناة
#   - بيخرج 1 لو مفيش استثناء أو الملف مش موجود
# الشكل: <اسم-الخطوة> | <التاريخ> | <السبب> | <إمتى يتشال> | <الأمر>
name="$1"; file="${2:-ops/gate-exemptions.txt}"
[ -n "$name" ] || exit 1
[ -f "$file" ] || exit 1
line=$(grep -E "^[[:space:]]*${name}[[:space:]]*\\|" "$file" 2>/dev/null | grep -v "^[[:space:]]*#" | head -1)
[ -n "$line" ] || exit 1
printf "%s\n" "$line" | cut -d"|" -f2- | sed "s/^[[:space:]]*//; s/[[:space:]]*$//"
exit 0
