#!/bin/bash
# 2026-12-21 (أمر main بعد وقفة الموقع): حارس الحصة — عند ٨٥٪ ينضّف مخلفات التيستات القديمة
#   المبدأ: مايمسحش أي حاجة حيّة ولا أي نسخة احتياطية. بس مجلدات دريل التيستات ونسخ البوابة القديمة.
set -uo pipefail
LOG=/home/u203575446/private-backups-diziel/quota-guard.log
QUOTA_GB=102
TRIGGER_PCT=85
HOME_DIR=/home/u203575446
used_gb=$(du -sB1 "$HOME_DIR" 2>/dev/null | awk '{printf "%.1f", $1/1073741824}')
[ -z "$used_gb" ] && { echo "$(date -u +%FT%TZ) SKIP قياس فشل" >> "$LOG"; exit 0; }
pct=$(awk -v u="$used_gb" -v q="$QUOTA_GB" 'BEGIN{printf "%.1f", u*100/q}')
if awk -v p="$pct" -v t="$TRIGGER_PCT" 'BEGIN{exit !(p>=t)}'; then
  before=$(du -sB1 "$HOME_DIR" 2>/dev/null | awk '{printf "%.1f", $1/1073741824}')
  # ١) دريلات التيست الأقدم من ساعة
  find "$HOME_DIR/domains/test.diziel.app" -maxdepth 1 -type d \( -name 'restore-drill-*' -o -name 'restore-drill*.drill' \) -mmin +60 -print0 2>/dev/null | xargs -0 -r rm -rf
  # ٢) نسخ بوابة الرفعة الأقدم من ٦ ساعات
  find "$HOME_DIR/domains/test.diziel.app" -maxdepth 1 -type d -name 'gate-*' -mmin +360 -print0 2>/dev/null | xargs -0 -r rm -rf
  after=$(du -sB1 "$HOME_DIR" 2>/dev/null | awk '{printf "%.1f", $1/1073741824}')
  echo "$(date -u +%FT%TZ) CLEANED pct=$pct used_before=${before}G used_after=${after}G" >> "$LOG"
else
  echo "$(date -u +%FT%TZ) OK pct=$pct used=${used_gb}G" >> "$LOG"
fi
exit 0
