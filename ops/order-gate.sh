#!/usr/bin/env bash
# 2026-12-22 (أمر main · قاعدة 7:06): البوابة مش بتقبل نشر على برود من غير رقم أمر معتمد.
# الاستخدام: DEPLOY_ORDER=037 bash ops/order-gate.sh   → 0 مسموح · 1 مرفوض
# ORDER_FILE=... override للتجربة. LOG=... يسجّل سطر الرفض/القبول في سجل النشر.
# ٢٢ ديسمبر ٢٠٢٦ (أمر محمد 221133068 — عبر main): الافتراضي هو ملف الأوامر الحقيقي اللي قناة الشيت بتكتب فيه،
# مش النسخة اللي جوه الشجرة (اللي كانت واقفة عند أمر-٠٣٧). البوابة بتقرا الملف الصح أو ترفض.
set -u
ORDER="${DEPLOY_ORDER:-}"
FILE="${ORDER_FILE:-/home/u203575446/private-backups-diziel/approved-orders.txt}"
LOG="${LOG:-}"
STAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
logline() { [ -n "$LOG" ] && printf '%s\n' "$1" >> "$LOG"; return 0; }

if [ -z "$ORDER" ]; then
  echo "DEPLOY_REFUSED_NO_ORDER: لازم DEPLOY_ORDER=<رقم أمر معتمد>"
  logline "DEPLOY_RECORD | $STAMP | REFUSED_NO_ORDER | what=نشر من غير رقم أمر"
  exit 1
fi
case "$ORDER" in
  ''|*[!0-9]*) echo "DEPLOY_REFUSED_BAD_ORDER: رقم الأمر لازم يكون أرقام فقط (وصل: $ORDER)"
    logline "DEPLOY_RECORD | $STAMP | REFUSED_BAD_ORDER | order=$ORDER"; exit 1;;
esac
if [ ! -r "$FILE" ]; then
  echo "DEPLOY_REFUSED_ORDER_FILE: ملف الأوامر المعتمدة مش مقروء: $FILE"
  logline "DEPLOY_RECORD | $STAMP | REFUSED_ORDER_FILE | order=$ORDER"; exit 1
fi
if ! grep -qE "^0*${ORDER}\|" "$FILE"; then
  echo "DEPLOY_REFUSED_ORDER_NOT_APPROVED: أمر-$ORDER مش في قائمة الأوامر المعتمدة"
  logline "DEPLOY_RECORD | $STAMP | REFUSED_ORDER_NOT_APPROVED | order=$ORDER"; exit 1
fi
echo "ORDER_GATE_OK order=$ORDER"
exit 0
