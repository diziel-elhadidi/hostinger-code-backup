#!/bin/bash
# scripts/sec-audit.sh — 2026-12-20 (أمر main): قياس ملفات الأمن/الفلوس بثلاث حالات، مش حالتين.
# التيست اللي بيتحجّب بحارس البيئة (ENV GUARD / DATA_DIR under /tmp) بيتعلّم BLOCKED — لا ناجح ولا فاشل.
# BLOCKED مش نجاح: الرقم الأخضر الكاذب ممنوع.
set -uo pipefail
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
cd "$(dirname "$0")/.." || exit 2
D="${1:-/home/u203575446/domains/test.diziel.app/restore-drill-price-data2}"
FILES=$(ls test/ | grep -iE "sec|money|fin|audit|auth|lock|perm|priv|guard|role|acl|token|deposit" | grep -E "\.(test|check)\.(js|cjs)$")
OK=0; FAIL=0; SKIP=0; BLOCKED=0; OUT=${OUT:-/tmp/sec-audit.txt}
: > "$OUT"
for f in $FILES; do
  O=$(DATA_DIR=$D timeout 60 node test/$f 2>&1); RC=$?
  # HARNESS-ENGLISH-OK-MARKERS (٢٥ ديسمبر ٢٠٢٦): العدّاد كان بيعد العربي بس، ف٥٤ ملف تيست
  # بيطبعوا `ok `/`x ` الإنجليزي كانوا بيتسجلوا ✓0 ✗0. والعلامة الإنجليزي بتتعدّ فشل حتى لو rc=0.
  P=$(printf '%s' "$O" | grep -cE "✓|^ok[[:space:]]"); F=$(printf '%s' "$O" | grep -cE "✗|^x[[:space:]]")
  if [ $RC -eq 0 ] && [ "$F" -gt 0 ]; then ST=FAIL; FAIL=$((FAIL+1));
  elif [ $RC -eq 0 ]; then ST=OK; OK=$((OK+1));
  elif [ $RC -eq 2 ]; then ST=SKIP; SKIP=$((SKIP+1));
  elif printf '%s' "$O" | grep -qiE "ENV GUARD|envguard|Cannot find module|EADDRINUSE|under /tmp"; then ST=BLOCKED; BLOCKED=$((BLOCKED+1));
  else ST=FAIL; FAIL=$((FAIL+1)); fi
  R=$(printf '%s' "$O" | grep -iE "^\s*SKIP|Error:|✗" | head -1 | cut -c1-110)
  printf '%-8s %-40s ✓%-3s ✗%-3s %s\n' "$ST" "$f" "$P" "$F" "$R" >> "$OUT"
done
echo "TOTAL=$(echo "$FILES"|wc -w) OK=$OK FAIL=$FAIL SKIP=$SKIP BLOCKED=$BLOCKED"
echo "التفصيل: $OUT"
[ $FAIL -eq 0 ] || exit 1
