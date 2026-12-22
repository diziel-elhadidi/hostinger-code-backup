#!/bin/bash
# ops/nightly-cron.sh — سطر cron للسيرفر: النسخة الليلية + التحقق من التسليم (أمر main 2026-12-20).
# الاستخدام:
#   bash ops/nightly-cron.sh            # يعمل النسخة ويتحقق
#   bash ops/nightly-cron.sh --check    # فحص بس: لو نسخة عدّت ٦ ساعات بلا رفع يكتب DELIVERY_FAILED
#   bash ops/nightly-cron.sh --verify   # تحقق من أحدث نسخة بدون عمل نسخة جديدة
# ملاحظة: رفع درايف مش من السيرفر — السيرفر مالوش اعتماد درايف. ده بيسجّل الحالة بس.
set -u
H=${HOME:-/home/u203575446}
P=$H/domains/dashboard.diziel.app/hbuilds/current/nodejs
RUNLOG=$H/private-backups-diziel/nightly-cron.log
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
# الحارس بيمنع التشغيل لو DATA_DIR مش متظبط (اتعلمت 2026-12-20: cron فشل بالحارس)
export DATA_DIR=$H/domains/dashboard.diziel.app/ops-data
export APP_ENV=dashboard
MODE=${1:-run}
# BACKUP-NOT-OFF-SERVER (٢٢ ديسمبر): النسخة لازم تطلع من السيرفر.
# الافتراضي: درايف بـrclone — نفس مسار نسخة القاعدة المشفّرة، مش وجهة جديدة.
#   الوجهة تتغير بمتغير واحد: OFFSITE_DEST (افتراضي gdrive:diziel-backups/)
#   طريقة تانية لو احتاجت: OFFSITE_VIA=telegram (+ MONITOR_TELEGRAM_TOKEN · MONITOR_CHAT_ID، حد ٤٥ ميجا)
#   أو أمر كامل: OFFSITE_CMD='scp {file} user@host:/backups/'
# لو الأمر فشل أو rclone مش متظبط = سطر OFFSITE_CMD_FAILED وكود خروج ١ — مش نجاح بالصمت.
OFFSITE_DEST=${OFFSITE_DEST:-gdrive:diziel-backups/}
OFFSITE_VIA=${OFFSITE_VIA:-command}
# ملاحظة: مينفعش ${OFFSITE_CMD:-...{file}...} — الأقواس في {file} بتقفل التعبير وتقطع الأمر
if [ -z "${OFFSITE_CMD:-}" ]; then OFFSITE_CMD="rclone copy {file} $OFFSITE_DEST"; fi
export OFFSITE_VIA OFFSITE_CMD
cd "$P" || { echo "ERR: مفيش شجرة برود $P"; exit 1; }
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

case "$MODE" in
  run)
    echo "$(stamp) RUN start" >> "$RUNLOG"
    node nightly.js >> "$RUNLOG" 2>&1; rc=$?
if [ $rc -eq 0 ]; then echo "$(stamp) RUN ok" >> "$RUNLOG"; else echo "$(stamp) RUN FAILED rc=$rc" >> "$RUNLOG"; fi
    node ops/nightly-delivery.js 2>&1 | tee -a "$RUNLOG"
    node ops/offsite-push.js --via "$OFFSITE_VIA" 2>&1 | tee -a "$RUNLOG"
    ;;
  --check)
    node ops/nightly-delivery.js --check 2>&1 | tee -a "$RUNLOG"
    node ops/offsite-push.js --check --via "$OFFSITE_VIA" 2>&1 | tee -a "$RUNLOG"
    ;;
  --verify)
    node ops/nightly-delivery.js 2>&1 | tee -a "$RUNLOG"
    ;;
  --offsite)
    node ops/offsite-push.js --via "$OFFSITE_VIA" 2>&1 | tee -a "$RUNLOG"
    ;;
  *)
    echo "الاستخدام: bash ops/nightly-cron.sh [--check|--verify]"; exit 2;;
esac
