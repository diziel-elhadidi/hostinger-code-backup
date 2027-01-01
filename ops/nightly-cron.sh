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
# BACKUP-NOT-OFF-SERVER (٢٢ ديسمبر): النسخة لازم تطلع من السيرفر — بس مين اللي بيرفع؟
# السيرفر مالوش اعتماد درايف ومفيش rclone (زي ما سطر ٧ فوق بيقول)، فالرفع من برّه السيرفر
# (action_log: instinct-agent · backup_upload · drive).
#   • السيرفر (run): بيتحقق من sha256 وبيكتب سطر PENDING_OFFSITE بالمسار والـsha والحجم.
#   • اللي برّه: بيرفع ويكتب uploaded:true + verified (نفس السطر اللي nightly-delivery بيقراه).
# لو حد حبّ يخلي السيرفر يرفع بنفسه: OFFSITE_VIA=command + OFFSITE_CMD (rclone/scp/curl)
# أو OFFSITE_VIA=telegram (حد ٤٥ ميجا)، ويتنادى بـ--offsite.
OFFSITE_VIA=${OFFSITE_VIA:-command}
export OFFSITE_VIA
cd "$P" || { echo "ERR: مفيش شجرة برود $P"; exit 1; }
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

case "$MODE" in
  run)
    echo "$(stamp) RUN start" >> "$RUNLOG"
    node nightly.js >> "$RUNLOG" 2>&1; rc=$?
if [ $rc -eq 0 ]; then echo "$(stamp) RUN ok" >> "$RUNLOG"; else echo "$(stamp) RUN FAILED rc=$rc" >> "$RUNLOG"; fi
    node ops/nightly-delivery.js 2>&1 | tee -a "$RUNLOG"
    node ops/offsite-push.js 2>&1 | tee -a "$RUNLOG"   # تحقق + سطر PENDING_OFFSITE — الرفع من برّه
    # INFRA-MIGRATE-NOTIF (٢٥ ديسمبر ٢٠٢٦): فحص ALTER TABLE بلا حماية pragma_table_info.
    # كان السكربت مبني ومذكور في ops/prove-ops-items.sh بس — يعني عمره ما اشتغل في مسار حقيقي.
    # تقريري: نتيجته تتسجل في اللوج ومابتوقفش النسخة (rc بيتكتب، مفيش exit).
    node ops/migrations-audit.js 2>&1 | tee -a "$RUNLOG"
    echo "$(stamp) MIGRATE-AUDIT rc=${PIPESTATUS[0]}" >> "$RUNLOG"
    ;;
  --check)
    node ops/nightly-delivery.js --check 2>&1 | tee -a "$RUNLOG"
    node ops/offsite-push.js --check 2>&1 | tee -a "$RUNLOG"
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
