#!/bin/bash
# ops/db-backup.sh — المسار الوحيد لنسخ قاعدة البيانات (DEF-180، أمر main عن محمد ٢ يناير ٢٠٢٧).
# السبب: ٨٬٦٠٤ ميجا في ٦٠ دقيقة — كلها نسخ app.db كاملة (٢٠٩ ميجا × ١٠+) بره سياسة الاحتفاظ.
# القاعدة: أي نسخة تعدّي من هنا. سياسة واحدة: آخر ٣ لكل نوع · حد أقصى ٦ إجمالًا · مش أكتر من نسخة كل ٣٠ دقيقة إلا deploy.
# الاستخدام:
#   bash ops/db-backup.sh --reason deploy [--db /path/app.db]
#   bash ops/db-backup.sh --reason test   [--db /path/app.db]
#   bash ops/db-backup.sh --reason manual [--db /path/app.db]
set -u
REASON=manual
DB=""
DEST=${DZ_BACKUP_DIR:-$HOME/private-backups-diziel/db}
THROTTLE_MIN=${DZ_BACKUP_THROTTLE_MIN:-30}
KEEP_PER_REASON=3
KEEP_TOTAL=6
while [ $# -gt 0 ]; do
  case "$1" in
    --reason) REASON="${2:-manual}"; shift 2;;
    --db) DB="${2:-}"; shift 2;;
    --dest) DEST="${2:-}"; shift 2;;
    -h|--help) sed -n '2,12p' "$0"; exit 0;;
    *) echo "DB_BACKUP_USAGE — معامل غير معروف: $1" >&2; exit 2;;
  esac
done
case "$REASON" in deploy|test|manual) ;; *) echo "DB_BACKUP_REFUSED — --reason لازم يكون deploy أو test أو manual (جالك: $REASON)" >&2; exit 2;; esac
[ -n "$DB" ] || DB=$HOME/domains/dashboard.diziel.app/ops-data/app.db
if [ ! -f "$DB" ]; then echo "DB_BACKUP_REFUSED — قاعدة البيانات مش موجودة: $DB" >&2; exit 3; fi
SQLITE=$(command -v sqlite3 || echo /usr/bin/sqlite3)
[ -x "$SQLITE" ] || { echo "DB_BACKUP_REFUSED — مفيش sqlite3" >&2; exit 4; }
mkdir -p "$DEST" || { echo "DB_BACKUP_REFUSED — مش قادر أعمل $DEST" >&2; exit 5; }

# ١) الخنق الزمني — test/manual مش أكتر من نسخة كل ٣٠ دقيقة. deploy مستثنى (قرار main).
if [ "$REASON" != "deploy" ] && [ "${DZ_BACKUP_FORCE:-0}" != "1" ]; then
  NEWEST=$(ls -1t "$DEST"/app-"$REASON"-*.db 2>/dev/null | head -1)
  if [ -n "$NEWEST" ]; then
    AGE=$(( ( $(date +%s) - $(stat -c %Y "$NEWEST") ) / 60 ))
    if [ "$AGE" -lt "$THROTTLE_MIN" ]; then
      echo "DB_BACKUP_SKIP — آخر نسخة $REASON عمرها $AGE دقيقة (< $THROTTLE_MIN). مش بعمل نسخة جديدة."
      exit 0
    fi
  fi
fi

# ٢) النسخة — sqlite .backup (متسقة، مش cp على ملف شغال)
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT="$DEST/app-$REASON-$STAMP.db"
if ! "$SQLITE" "$DB" ".backup '$OUT'" 2>/dev/null; then
  rm -f "$OUT"
  echo "DB_BACKUP_FAILED — .backup فشل على $DB" >&2; exit 6
fi
SIZE=$(du -m "$OUT" | cut -f1)
echo "DB_BACKUP_OK $OUT ${SIZE}MB reason=$REASON"

# ٣) الاحتفاظ — آخر ٣ لكل نوع
for R in deploy test manual; do
  ls -1t "$DEST"/app-"$R"-*.db 2>/dev/null | tail -n +$((KEEP_PER_REASON + 1)) | while read -r f; do
    echo "DB_BACKUP_PRUNE (per-reason) $f"; rm -f "$f"
  done
done
# ٤) الحد الأقصى الكلي — ٦ نسخ
ls -1t "$DEST"/app-*.db 2>/dev/null | tail -n +$((KEEP_TOTAL + 1)) | while read -r f; do
  echo "DB_BACKUP_PRUNE (total) $f"; rm -f "$f"
done
echo "DB_BACKUP_DONE kept=$(ls -1 "$DEST"/app-*.db 2>/dev/null | wc -l)"
exit 0
