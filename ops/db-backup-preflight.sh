#!/bin/bash
# ops/db-backup-preflight.sh — نسخة قاعدة بيانات طازة قبل أي restart.
# الاستخدام: db-backup-preflight.sh <app.db> [مجلد النسخ]
# يخرج 0 لو النسخة اتكتبت واتأكد حجمها وسلامتها، وغير صفر لو فشلت (الرفع لازم يتوقف).
set -uo pipefail
DB="${1:?path to app.db}"
DEST_DIR="${2:-/home/u203575446/private-backups-diziel/db}"
MIN_BYTES=$((1024 * 1024))          # أقل من 1MB = مش نسخة قاعدة حقيقية
SQLITE=$(command -v sqlite3 || echo /usr/bin/sqlite3)

[ -f "$DB" ] || { echo "DB_BACKUP_FAIL db_missing=$DB"; exit 2; }
[ -x "$SQLITE" ] || { echo "DB_BACKUP_FAIL sqlite3_missing=$SQLITE"; exit 3; }
mkdir -p "$DEST_DIR" || { echo "DB_BACKUP_FAIL mkdir=$DEST_DIR"; exit 4; }

BEFORE=$(stat -c %s "$DB" 2>/dev/null || echo 0)
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT="$DEST_DIR/app-$STAMP.db"

# .backup بيكتب نسخة متسقة حتى لو القاعدة مفتوحة وبتتكتب (عكس cp)
if ! "$SQLITE" "$DB" ".backup '$OUT'" >/dev/null 2>&1; then
  rm -f "$OUT"
  echo "DB_BACKUP_FAIL backup_cmd db=$DB before=$BEFORE"
  exit 5
fi

AFTER=$(stat -c %s "$OUT" 2>/dev/null || echo 0)
if [ ! -f "$OUT" ] || [ "$AFTER" -lt "$MIN_BYTES" ]; then
  rm -f "$OUT"
  echo "DB_BACKUP_FAIL size after=$AFTER min=$MIN_BYTES"
  exit 6
fi
if [ "$BEFORE" -gt 0 ] && [ "$AFTER" -lt $((BEFORE / 2)) ]; then
  rm -f "$OUT"
  echo "DB_BACKUP_FAIL shrunk before=$BEFORE after=$AFTER"
  exit 7
fi

INTEG=$("$SQLITE" "$OUT" "PRAGMA quick_check;" 2>&1 | head -1)
if [ "$INTEG" != "ok" ]; then
  rm -f "$OUT"
  echo "DB_BACKUP_FAIL integrity=$INTEG"
  exit 8
fi

echo "DB_BACKUP_OK path=$OUT before=$BEFORE after=$AFTER integrity=ok"
exit 0
