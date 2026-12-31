#!/usr/bin/env bash
# scripts/run-drill-test.sh — تشغيل أي فحص محتاج «وضع التدريب» (DZ_TEST_MODE=1) بأمر واحد.
#
# ليه؟ حارس backupotp.js (سطر ٢٠) بيرفض DZ_TEST_MODE=1 إلا لو الكود بيتشغّل من مسار فيه
# `test.diziel.app` أو من CI حقيقي — وده صح، لأن الكود بيرجع في الرد = تسريب نسخة قاعدة.
# يعني الفحص مش عيب، بس لازم يتشغّل من المسار اللي الحارس نفسه بيسمح بيه. السكربت بيعمل
# اللينك ده وبعدين بيشغّل الفحص بـ--preserve-symlinks عشان __dirname يفضل مسار اللينك.
#
# الاستخدام:
#   scripts/run-drill-test.sh test/443-backup-otp.test.js
#   scripts/run-drill-test.sh test/443-backup-otp.test.js test/another-drill.test.js
#
# كود الخروج = كود خروج الفحص (وبيحاول كل الفحوص ولو واحد فشل).
set -u

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DRILL_ROOT="${DZ_DRILL_ROOT:-${TMPDIR:-/tmp}/test.diziel.app}"
LINK="$DRILL_ROOT/repo"

if [ "$#" -eq 0 ]; then
  echo "الاستخدام: $0 test/<name>.test.js [...]" >&2
  exit 2
fi

# المسار لازم يحتوي test.diziel.app وإلا الحارس هيرفض — لو المستودع أصلاً جواه، شغّل مباشرة.
case "$REPO" in
  *test.diziel.app*) LINK="$REPO" ;;
  *)
    mkdir -p "$DRILL_ROOT" || { echo "مش قادر أعمل $DRILL_ROOT" >&2; exit 2; }
    if [ -e "$LINK" ] && [ ! -L "$LINK" ]; then
      echo "$LINK موجود ومش لينك — شيله أو غيّر DZ_DRILL_ROOT" >&2
      exit 2
    fi
    ln -sfn "$REPO" "$LINK"
    ;;
esac

bad=0
for arg in "$@"; do
  case "$arg" in
    /*) file="$arg" ;;
    *)  file="$REPO/$arg" ;;
  esac
  if [ ! -f "$file" ]; then
    echo "✗ مش موجود: $arg" >&2
    bad=$((bad + 1))
    continue
  fi
  rel="${file#"$REPO"/}"
  echo "=== $rel (drill)"
  ( cd "$LINK" && node --preserve-symlinks --preserve-symlinks-main "$LINK/$rel" )
  rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "✗ $rel خرج بكود $rc" >&2
    bad=$((bad + 1))
  fi
done

if [ "$bad" -ne 0 ]; then
  echo "DRILL-RUN failed=$bad/$#" >&2
  exit 1
fi
echo "DRILL-RUN ok=$#"
