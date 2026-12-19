#!/usr/bin/env bash
# scripts/backup-restore.sh — يرجّع أرشيف النسخة الليلية من أجزاء درايف.
# الأرشيف بيتقسم 20MB للأجزاء لأن سقف أداة الرفع 26,214,400 بايت.
# القاعدة: كل جزء بحجمه المتوقع، والمجموع = الحجم الكلي، والـsha256 بعد اللزق لازم يطابق.
#
# الاستخدام:
#   scripts/backup-restore.sh --out /tmp/dz.dzbk --bytes 46824176 --sizes 20000000,20000000,6824176 \
#       --sha256 60500a86ab3c5ca81cd4878ae1a7d2bd \
#       Diziel-backup-auto-2026-12-19-0503.dzbk.part-00 part-01 part-02
#   (الـsha256 اختياري — لو معاك، بيتحقق منه بعد اللزق)
set -euo pipefail
OUT=""; BYTES=""; SIZES=""; SHA=""; PARTS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --out) OUT="$2"; shift 2;;
    --bytes) BYTES="$2"; shift 2;;
    --sizes) SIZES="$2"; shift 2;;
    --sha256) SHA="$2"; shift 2;;
    -h|--help) sed -n '2,12p' "$0"; exit 0;;
    *) PARTS+=("$1"); shift;;
  esac
done
[ -n "$OUT" ] || { echo "✗ لازم --out" >&2; exit 1; }
[ -n "$BYTES" ] || { echo "✗ لازم --bytes (الحجم الكلي بالأصل)" >&2; exit 1; }
[ ${#PARTS[@]} -gt 0 ] || { echo "✗ مفيش أجزاء" >&2; exit 1; }

sum=0; i=0
IFS=',' read -r -a want <<< "$SIZES"
for p in "${PARTS[@]}"; do
  [ -f "$p" ] || { echo "✗ الجزء مش موجود: $p" >&2; exit 1; }
  s=$(stat -c%s "$p")
  if [ ${#want[@]} -gt 0 ] && [ -n "${want[$i]:-}" ] && [ "$s" != "${want[$i]}" ]; then
    echo "✗ حجم الجزء مش مطابق: $p = $s والمتوقع ${want[$i]}" >&2; exit 1
  fi
  sum=$((sum+s)); i=$((i+1))
done
if [ "$sum" != "$BYTES" ]; then echo "✗ مجموع الأجزاء $sum ≠ الحجم الكلي $BYTES" >&2; exit 1; fi
cat "${PARTS[@]}" > "$OUT"
got=$(stat -c%s "$OUT")
[ "$got" = "$BYTES" ] || { echo "✗ الملف الناتج $got ≠ $BYTES" >&2; exit 1; }
if [ -n "$SHA" ]; then
  h=$(sha256sum "$OUT" | cut -d' ' -f1)
  case "$h" in "$SHA"*) ;; *) echo "✗ sha256 مش مطابق: $h ≠ $SHA" >&2; exit 1;; esac
fi
echo "OK $OUT bytes=$got parts=${#PARTS[@]}"
