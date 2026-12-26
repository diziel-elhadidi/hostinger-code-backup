#!/bin/bash
# ============================================================================
# ops/predeploy-snapshot.sh — نسخة قبل النشر (٢٥ ديسمبر ٢٠٢٦، أمر محمد عبر main).
#   ليه: آخر مجلد predeploy على برود كان ٢٠٢٦-١٢-١٥، وسكربت البوابة مابيعملش نسخة — بيفحص آخر
#   نسخة موجودة بس. يعني من ١٥ ديسمبر مفيش نسخة قبل أي نشر.
#   الاستخدام: ops/predeploy-snapshot.sh <sha>
#   الخرج: PREDEPLOY_BACKUP_OK <path> bytes=N   (exit 0)
#          PREDEPLOY_BACKUP_FAIL <سبب>         (exit 1) — والفشل بيمنع النشر في البوابة
#   متغيرات للتيست: SRC_DB · OUT_ROOT · MIN_BYTES · CRITICAL_FILES
# ============================================================================
set -uo pipefail
SHA="${1:-}"
[ -n "$SHA" ] || { echo "PREDEPLOY_BACKUP_FAIL no-sha"; exit 1; }
SRC_DB="${SRC_DB:-/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db}"
OUT_ROOT="${OUT_ROOT:-/home/u203575446/domains/dashboard.diziel.app/backups}"
MIN_BYTES="${MIN_BYTES:-1048576}"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
DIR="$OUT_ROOT/predeploy-$SHA-$TS"

[ -f "$SRC_DB" ] || { echo "PREDEPLOY_BACKUP_FAIL source-missing $SRC_DB"; exit 1; }
mkdir -p "$DIR" || { echo "PREDEPLOY_BACKUP_FAIL mkdir $DIR"; exit 1; }

DST="$DIR/app.db"
# ٢٦ ديسمبر ٢٠٢٦ (أمر main بعد مراجعة كلود — البند ٥): مفيش cp fallback خالص.
#   السبب: cp على قاعدة شغالة ممكن يطلع نسخة مقطوعة، والسكربت كان بيرجّع نجاح عليها.
#   دلوقتي: مفيش sqlite3، أو .backup فشل ⇒ فشل معلن وخرج غير صفر، والبوابة بتمنع النشر.
command -v sqlite3 >/dev/null 2>&1 || { echo "PREDEPLOY_BACKUP_FAIL no-sqlite3 (no cp fallback: a copy of a live db can be torn)"; exit 1; }
sqlite3 "$SRC_DB" ".backup '$DST'" >/dev/null 2>&1 || { echo "PREDEPLOY_BACKUP_FAIL backup-failed (no cp fallback: a copy of a live db can be torn)"; exit 1; }
[ -s "$DST" ] || { echo "PREDEPLOY_BACKUP_FAIL empty $DST"; exit 1; }

SZ=$(stat -c %s "$DST" 2>/dev/null || echo 0)
[ "${SZ:-0}" -ge "$MIN_BYTES" ] || { echo "PREDEPLOY_BACKUP_FAIL small=$SZ < $MIN_BYTES"; exit 1; }

if command -v sqlite3 >/dev/null 2>&1; then
  INT=$(sqlite3 "$DST" "PRAGMA integrity_check;" 2>/dev/null | head -1)
  [ "$INT" = "ok" ] || { echo "PREDEPLOY_BACKUP_FAIL integrity=${INT:-none}"; exit 1; }
fi

for f in ${CRITICAL_FILES:-}; do
  [ -f "$f" ] && cp -p "$f" "$DIR/" 2>/dev/null
done

echo "PREDEPLOY_BACKUP_OK $DST bytes=$SZ"
exit 0
