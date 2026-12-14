#!/usr/bin/env bash
# restore-diziel.sh — استرجاع نسخة ديزيل من الأرشيف الخارجي (أجزاء tar + التحقق + التركيب)
#
# الاستخدام:
#   ./restore-diziel.sh --archive <مجلد الأرشيف> --target <مجلد الموقع> [خيارات]
#
#   --archive DIR    المجلد اللي فيه الأجزاء (diziel-*.part-00..NN) و PARTS.sha256 و SHA256SUMS.txt
#   --target  DIR    مجلد الموقع الهدف (مثال: /home/u203575446/domains/test.diziel.app)
#   --check           فحص الأرشيف فقط بدون تركيب
#   --enc             الأرشيف مشفّر (openssl AES-256-CBC/PBKDF2). بيتعرف تلقائيًا من امتداد
#                     الأجزاء (.enc) أو من ترويسة openssl (Salted__) — الخيار للتوضيح بس
#   --pass-file FILE  ملف فيه كلمة السر (سطر واحد). بديل: متغير البيئة RESTORE_PASS
#   --keep-stage      سيب مجلد الفك المؤقت (للتشخيص)
#   --allow-partial   كمّل حتى لو فيه جزء ناقص/تالف (افتراضي: يقف)
#
# كلمة السر: **ممنوع تتحط كـargument على سطر الأوامر** (بتظهر في ps وفي تاريخ الشِل).
#             استخدم --pass-file أو متغير البيئة RESTORE_PASS.
#
# بيطلع سطر واحد في الآخر: "تم" أو "فشل: ..." — وكود الخروج 0/1.
# مفيش أي أسرار بتتطبع على الشاشة.

set -u -o pipefail

ARCHIVE=""; TARGET=""; CHECK_ONLY=0; KEEP_STAGE=0; ALLOW_PARTIAL=0
ENC_FLAG=0; PASS_FILE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --archive) ARCHIVE="${2:-}"; shift 2;;
    --target)  TARGET="${2:-}"; shift 2;;
    --check)   CHECK_ONLY=1; shift;;
    --enc)     ENC_FLAG=1; shift;;
    --pass-file) PASS_FILE="${2:-}"; shift 2;;
    --keep-stage) KEEP_STAGE=1; shift;;
    --allow-partial) ALLOW_PARTIAL=1; shift;;
    --pass|--password) echo "ممنوع تمرير كلمة السر كـargument (بتظهر في ps). استخدم --pass-file أو RESTORE_PASS" >&2; exit 2;;
    -h|--help) sed -n '2,24p' "$0"; exit 0;;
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

# ---------- 1ب) التشفير: مكتشف تلقائيًا أو بـ--enc ----------
ENCRYPTED=$ENC_FLAG
if [ "$ENCRYPTED" = 0 ]; then
  case "${present[0]}" in *.enc|*.enc.part-*|*.enc.*) ENCRYPTED=1;; esac
fi
if [ "$ENCRYPTED" = 0 ]; then
  if head -c 8 "${present[0]}" 2>/dev/null | grep -q '^Salted__'; then ENCRYPTED=1; fi
fi

PASS_SRC=""
if [ "$ENCRYPTED" = 1 ]; then
  if [ -n "$PASS_FILE" ]; then
    [ -f "$PASS_FILE" ] || die "ملف كلمة السر مش موجود: $PASS_FILE"
    PASS_SRC="file:$PASS_FILE"
  elif [ -n "${RESTORE_PASS:-}" ]; then
    PASS_SRC="env:RESTORE_PASS"
  else
    die "الأرشيف مشفّر: لازم --pass-file أو متغير البيئة RESTORE_PASS (ممنوع الباسورد كـargument)"
  fi
  say "الأرشيف مشفّر (openssl AES-256-CBC/PBKDF2) — هيتفك بمصدر كلمة السر المحدد"
fi

# ---------- 2) فك التشفير/الضغط + التحقق من كل ملف ----------
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/diziel-restore.XXXXXX")" || die "مش قادر أعمل مجلد مؤقت"
DEC="$(mktemp "${TMPDIR:-/tmp}/diziel-dec.XXXXXX")" || die "مش قادر أعمل ملف مؤقت"
cleanup() { rm -f "$DEC"; [ "$KEEP_STAGE" = 1 ] || rm -rf "$STAGE"; }
trap cleanup EXIT

if [ "$ENCRYPTED" = 1 ]; then
  say "بنفك التشفير في $STAGE ..."
  cat "${present[@]}" | openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "$PASS_SRC" -out "$DEC" 2>/dev/null \
    || die "فك التشفير فشل — كلمة سر غلط أو جزء ناقص/تالف"
else
  say "بنجمع الأجزاء في $STAGE ..."
  cat "${present[@]}" > "$DEC" || die "جمع الأجزاء فشل"
fi

# الأرشيف ممكن يكون tar أو tar.gz — بنعرف من أول بايتين (1f 8b = gzip)
if [ "$(head -c 2 "$DEC" | od -An -tx1 | tr -d ' \n')" = "1f8b" ]; then
  say "بنفك الضغط (gzip) ..."
  tar -xzf "$DEC" -C "$STAGE" || die "فك الضغط فشل (الأرشيف تالف أو مش tar سليم)"
else
  say "بنفك الضغط (tar) ..."
  tar -xf "$DEC" -C "$STAGE" || die "فك الضغط فشل (الأرشيف تالف أو مش tar سليم)"
fi
rm -f "$DEC"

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

# قاعدة البيانات بوضع WAL: التلات ملفات لازم يكونوا مع بعض
if [ -f "$STAGE/ops-data/app.db" ] && [ ! -f "$STAGE/ops-data/app.db-wal" ]; then
  say "تحذير: مفيش app.db-wal في النسخة — لو القاعدة اتاخدت من نظام شغال، كتابات الـWAL ممكن تكون ضايعة"
fi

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
  APP_ROOT="$TARGET_ABS/hbuilds/current/nodejs"
  [ -d "$APP_ROOT" ] || APP_ROOT="$TARGET_ABS/nodejs"
  [ -d "$APP_ROOT" ] || die "مجلد التطبيق مش موجود في الهدف (لا hbuilds/current/nodejs ولا nodejs)"
  if grep -q "^[[:space:]]*PassengerAppRoot" "$HT"; then
    sed -i -E "s#^[[:space:]]*PassengerAppRoot.*#PassengerAppRoot $APP_ROOT#" "$HT"
  else
    sed -i "1i PassengerAppRoot $APP_ROOT" "$HT"
  fi
  if grep -q "^[[:space:]]*PassengerRestartDir" "$HT"; then
    sed -i -E "s#^[[:space:]]*PassengerRestartDir.*#PassengerRestartDir $APP_ROOT/tmp#" "$HT"
  fi
  grep -q "^PassengerAppRoot $APP_ROOT$" "$HT" \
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
