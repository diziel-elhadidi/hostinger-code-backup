#!/bin/bash
# ops/db-backup.sh — المسار الوحيد لنسخ قاعدة البيانات (DEF-180، أمر main عن محمد ٢ يناير ٢٠٢٧).
# السبب: ٨٬٦٠٤ ميجا في ٦٠ دقيقة — كلها نسخ app.db كاملة (٢٠٩ ميجا × ١٠+) بره سياسة الاحتفاظ.
# القاعدة: أي نسخة تعدّي من هنا. النسخة نفسها بتتعمل وتتفحص في ops/db-backup-preflight.sh
#   (.backup + quick_check + فحص الحجم والانكماش) — مش نسخة تانية، بنعيد استخدام اللي موجود.
# السياسة: آخر ٣ لكل نوع · حد أقصى ٦ إجمالًا · مش أكتر من نسخة كل ٣٠ دقيقة إلا deploy.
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
HERE=$(cd "$(dirname "$0")" && pwd)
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

# ٢) النسخة — من المسار المعتمد اللي فيه الفحص الكامل
OUTPF=$(bash "$HERE/db-backup-preflight.sh" "$DB" "$DEST" 2>&1 | tail -1)
case "$OUTPF" in
  DB_BACKUP_OK*) : ;;
  *) echo "DB_BACKUP_FAILED — $OUTPF" >&2; exit 6 ;;
esac
SRC=$(printf '%s' "$OUTPF" | sed -n 's/.*path=\([^ ]*\).*/\1/p')
if [ -z "$SRC" ] || [ ! -f "$SRC" ]; then echo "DB_BACKUP_FAILED — مفيش مسار من الفحص: $OUTPF" >&2; exit 7; fi

# ٣) الاسم بياخد النوع عشان الاحتفاظ يبقى لكل نوع
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT="$DEST/app-$REASON-$STAMP.db"
mv -f "$SRC" "$OUT" || { echo "DB_BACKUP_FAILED — مش قادر أسمّي $OUT" >&2; exit 8; }
SIZE=$(du -m "$OUT" | cut -f1)
echo "DB_BACKUP_OK $OUT ${SIZE}MB reason=$REASON $OUTPF"

# ٤) الاحتفاظ — آخر ٣ لكل نوع
for R in deploy test manual; do
  ls -1t "$DEST"/app-"$R"-*.db 2>/dev/null | tail -n +$((KEEP_PER_REASON + 1)) | while read -r f; do
    echo "DB_BACKUP_PRUNE (per-reason) $f"; rm -f "$f"
  done
done
# ٥) الحد الأقصى الكلي — ٦ نسخ
ls -1t "$DEST"/app-*.db 2>/dev/null | tail -n +$((KEEP_TOTAL + 1)) | while read -r f; do
  echo "DB_BACKUP_PRUNE (total) $f"; rm -f "$f"
done
echo "DB_BACKUP_DONE kept=$(ls -1 "$DEST"/app-*.db 2>/dev/null | wc -l)"
exit 0
