#!/usr/bin/env bash
# ops/mk-schema-template.sh — بيبني «القالب المنضّف»: مخطط قاعدة برود الحقيقي بدون أي صفوف.
# التيستات اللي محتاجة المخطط الحقيقي بتاخده من هنا (db.js بيكوبيه لما DATA_DIR تحت /tmp وفاضي).
# المصدر: أحدث نسخة .backup في private-backups-diziel/db — قراءة فقط.
# الاستخدام: bash ops/mk-schema-template.sh [مسار النسخة] [مسار القالب]
set -euo pipefail
SRC="${1:-$(ls -t /home/u203575446/private-backups-diziel/db/app-*.db 2>/dev/null | head -1)}"
OUT="${2:-/tmp/dz-schema-template.db}"
[ -f "$SRC" ] || { echo "مفيش نسخة مصدر: $SRC" >&2; exit 1; }
TMP="$(mktemp)"
sqlite3 "$SRC" '.schema' > "$TMP"
rm -f "$OUT"
sqlite3 "$OUT" < "$TMP" 2>/dev/null || true
T=$(sqlite3 "$OUT" "SELECT count(*) FROM sqlite_master WHERE type='table';")
echo "القالب: $OUT — $T جدول، من $(basename "$SRC")"
rm -f "$TMP"
