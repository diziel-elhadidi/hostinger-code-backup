#!/usr/bin/env bash
# restore-diziel.sh — استرجاع نسخة ديزيل من الأرشيف الخارجي (أجزاء tar + التحقق + التركيب)
#
# الاستخدام:
#   ./restore-diziel.sh --archive <مجلد الأرشيف> --target <مجلد الموقع> [خيارات]
#
#   --archive DIR    المجلد اللي فيه diziel-backup.tar.part-00..NN و PARTS.sha256 و SHA256SUMS.txt
#   --target  DIR    مجلد الموقع الهدف (مثال: /home/u203575446/domains/test.diziel.app)
#   --check           فحص الأرشيف فقط بدون تركيب
#   --keep-stage      سيب مجلد الفك المؤقت (للتشخيص)
#   --allow-partial   كمّل حتى لو فيه جزء ناقص/تالف (افتراضي: يقف)
#
# بيطلع سطر واحد في الآخر: "تم" أو "فشل: ..." — وكود الخروج 0/1.
# مفيش أي أسرار بتتطبع على الشاشة.

set -u -o pipefail

ARCHIVE=""; TARGET=""; CHECK_ONLY=0; KEEP_STAGE=0; ALLOW_PARTIAL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --archive) ARCHIVE="${2:-}"; shift 2;;
    --target)  TARGET="${2:-}"; shift 2;;
    --check)   CHECK_ONLY=1; shift;;
    --keep-stage) KEEP_STAGE=1; shift;;
    --allow-partial) ALLOW_PARTIAL=1; shift;;
    -h|--help) sed -n '2,20p' "$0"; exit 0;;
    *) echo "خيار غير معروف: $1" >&2; exit 2;;
  esac
done

die() { echo "فشل: $*" >&2; exit 1; }
say() { echo "[$(date -u +%H:%M:%SZ)] $*" >&2; }   # التقدم على stderr، سطر النتيجة بس على stdout

[ -n "$ARCHIVE" ] || die "لازم --archive"
[ -d "$ARCHIVE" ] || die "مجلد الأرشيف مش موجود: $ARCHIVE"
[ "$CHECK_ONLY" = 1 ] || [ -n "$TARGET" ] || die "لازم --target (أو --check)"

cd "$ARCHIVE" || die "مش قادر أفتح $ARCHIVE"

# ---------- 1) الأجزاء: موجودة؟ مكتملة؟ سليمة؟ ----------
[ -f PARTS.sha256 ] || die "ملف PARTS.sha256 مش موجود — مش ممكن نتأكد إن الأجزاء كاملة"
PARTS=()
while read -r _hash p; do [ -n "${p:-}" ] && PARTS+=("$p"); done < PARTS.sha256
[ "${#PARTS[@]}" -gt 0 ] || die "PARTS.sha256 فاضي"

missing=(); present=()
for p in "${PARTS[@]}"; do if [ -f "$p" ]; then present+=("$p"); else missing+=("$p"); fi; done
if [ "${#missing[@]}" -gt 0 ]; then
  say "أجزاء ناقصة (${#missing[@]}): ${missing[*]}"
  [ "$ALLOW_PARTIAL" = 1 ] || die "الأرشيف ناقص: ${#missing[@]} جزء مش موجود (${missing[*]})"
fi

say "بنفحص ${#present[@]} جزء من ${#PARTS[@]}..."
bad_parts="$(sha256sum -c PARTS.sha256 2>/dev/null | grep -v ': OK$' || true)"
if [ -n "$bad_parts" ]; then
  say "أجزاء تالفة: $bad_parts"
  [ "$ALLOW_PARTIAL" = 1 ] || die "جزء أو أكثر تالف (الملخص مش مطابق)"
fi
say "الأجزاء سليمة: ${#present[@]}/${#PARTS[@]}"

# ---------- 2) فك الضغط + التحقق من كل ملف ----------
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/diziel-restore.XXXXXX")" || die "مش قادر أعمل مجلد مؤقت"
cleanup() { [ "$KEEP_STAGE" = 1 ] || rm -rf "$STAGE"; }
trap cleanup EXIT

say "بنفك الأجزاء في $STAGE ..."
cat "${present[@]}" | tar -x -C "$STAGE" || die "فك الضغط فشل (الجزء الناقص أو التالف بيمنع الفك)"

if [ -f SHA256SUMS.txt ]; then
  say "بنفحص كل ملفات النسخة..."
  sum_out="$(cd "$STAGE" && sha256sum -c "$ARCHIVE/SHA256SUMS.txt" 2>&1)"
  sum_bad="$(printf '%s\n' "$sum_out" | grep -v ': OK$' || true)"
  if [ -n "$sum_bad" ]; then
    say "ملفات مش مطابقة:"; printf '%s\n' "$sum_bad" >&2
    [ "$ALLOW_PARTIAL" = 1 ] || die "النسخة مش مطابقة لـ SHA256SUMS.txt"
  fi
  say "كل الملفات مطابقة: $(printf '%s\n' "$sum_out" | grep -c ': OK$') ملف"
else
  say "تحذير: SHA256SUMS.txt مش موجود — تحقق الملفات اتحطله"
fi

# لازِمات التشغيل
for need in hbuilds/current/nodejs ops-data/app.db; do
  [ -e "$STAGE/$need" ] || die "النسخة ناقصة: $need مش موجود جوه الأرشيف"
done

if [ "$CHECK_ONLY" = 1 ]; then
  echo "تم (فحص فقط: الأرشيف كامل وسليم)"
  exit 0
fi

# ---------- 3) التركيب في مكانه ----------
mkdir -p "$TARGET" || die "مش قادر أعمل $TARGET"
TARGET_ABS="$(cd "$TARGET" && pwd)"

say "بنركّب الملفات في $TARGET_ABS ..."
for d in hbuilds ops-data public_html; do
  [ -e "$STAGE/$d" ] || continue
  mkdir -p "$TARGET_ABS/$d"
  # --delete مش مستخدمة عن قصد: مبنمسحش حاجة موجودة في الهدف من غير ما نقول
  cp -a "$STAGE/$d/." "$TARGET_ABS/$d/" || die "نسخ $d فشل"
done

# قاعدة البيانات: لازم app.db مع -wal و -shm مع بعض (النسخة اتاخدت من قاعدة شغالة بوضع WAL)
if [ -f "$STAGE/ops-data/app.db-wal" ]; then
  cp -a "$STAGE/ops-data/app.db-wal" "$TARGET_ABS/ops-data/app.db-wal" || die "نسخ app.db-wal فشل"
  [ -f "$STAGE/ops-data/app.db-shm" ] && cp -a "$STAGE/ops-data/app.db-shm" "$TARGET_ABS/ops-data/app.db-shm"
fi

# ---------- 4) تصحيح المسارات المطلقة للدومين الجديد ----------
rewrite() { # $1 = ملف
  [ -f "$1" ] || return 0
  sed -i -E "s#/home/[A-Za-z0-9_]+/domains/[A-Za-z0-9._-]+#$TARGET_ABS#g" "$1"
}
rewrite "$TARGET_ABS/public_html/.htaccess"
rewrite "$TARGET_ABS/hbuilds/current/public_html/.htaccess"
if [ -f "$TARGET_ABS/hbuilds/config/.env" ]; then
  sed -i -E "s#^DATA_DIR=.*#DATA_DIR='$TARGET_ABS/ops-data'#" "$TARGET_ABS/hbuilds/config/.env"
fi

# مجلد البيانات لازم يتحدد صريح في .htaccess: hostinger.js بيستنتجه من المسار، ولو الموقع
# جوه مجلد موقع تاني (سبدومين في مجلد فرعي) هيستنتج مجلد غلط — وده اللي بيخلي التطبيق
# يقرأ قاعدة بيانات تانية غير اللي استرجعناها.
HT="$TARGET_ABS/public_html/.htaccess"
if [ -f "$HT" ]; then
  grep -q "PassengerAppRoot $TARGET_ABS/hbuilds/current/nodejs" "$HT" \
    || die "تصحيح مسار PassengerAppRoot في .htaccess فشل"
  if grep -q '^[[:space:]]*SetEnv DATA_DIR' "$HT"; then
    sed -i -E "s#^[[:space:]]*SetEnv DATA_DIR.*#SetEnv DATA_DIR $TARGET_ABS/ops-data#" "$HT"
  else
    sed -i "1a SetEnv DATA_DIR $TARGET_ABS/ops-data" "$HT"
  fi
  grep -q "SetEnv DATA_DIR $TARGET_ABS/ops-data" "$HT" || die "كتابة SetEnv DATA_DIR في .htaccess فشلت"
fi

# ---------- 5) صلاحيات + فحص أخير ----------
chmod -R u+rwX,go-rwx "$TARGET_ABS/ops-data" 2>/dev/null || true
chmod u+rwX "$TARGET_ABS/hbuilds/config/.env" 2>/dev/null || true

[ -s "$TARGET_ABS/ops-data/app.db" ] || die "app.db مش موجود في الهدف بعد التركيب"
[ -f "$TARGET_ABS/hbuilds/current/nodejs/hostinger.js" ] || die "نقطة التشغيل hostinger.js مش موجودة"

echo "تم"
