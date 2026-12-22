#!/bin/sh
# ============================================================================
# UJ-LEGAL-PATCH-DZCOM (2026-12-22)
# باتش صفحات diziel.com القانونية. بيتنفّذ على السيرفر جوه مجلد الموقع.
# صاحبه: وكيل النشر — بعد أمر في الشيت و«موافق» من محمد. مش بيتنفّذ من وكيل الكود.
#
#   sh apply.sh                       # المجلد الافتراضي ~/domains/diziel.com/public_html
#   sh apply.sh /path/to/public_html  # مجلد تاني (للتيست)
#   sh apply.sh "" --commit           # يكومت محليًا بعد نجاح التحقق
#
# اللي بيعمله:
#   ١) نسخة احتياطية للملفات الأربعة في backups/legal-<UTC stamp>/
#   ٢) يستبدل الملفات بالنسخة المصلّحة (files/ جوه نفس المجلد)
#   ٣) يتحقق: مفيش __ADDR__ · مفيش «معلق على قرار» · رابط حذف الحساب موجود ·
#      الاسم القانوني بالعربي والإنجليزي موجود في النسخة الإنجليزية
#   ٤) أي فشل = خروج بكود 2 من غير كوميت (الملفات تترجع بأمر واحد في آخر التقرير)
# ============================================================================
set -u
TARGET="${1:-$HOME/domains/diziel.com/public_html}"
HERE=$(cd "$(dirname "$0")" && pwd)
FILES="privacy.html privacy/index.html terms.html privacy/en/index.html en/terms/index.html account-deletion/index.html account-deletion/en/index.html"
VAR=""; for a in "$@"; do [ "$a" = "--variant-b" ] && VAR="-b"; done

cd "$TARGET" 2>/dev/null || { echo "FAIL: المجلد مش موجود: $TARGET"; exit 1; }
[ -d .git ] || { echo "FAIL: المجلد مش ريبو جيت — وقفت"; exit 1; }
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
BK="$TARGET/backups/legal-$STAMP"
echo "المجلد: $(pwd)"
echo "الفرع: $(git rev-parse --abbrev-ref HEAD) · HEAD قبل: $(git rev-parse --short HEAD)"

for f in $FILES; do
  [ -f "$f" ] || { echo "FAIL: مش موجود $f"; exit 1; }
  { [ -f "$HERE/files/$f" ] || [ -f "$HERE/files-b/$f" ]; } || { echo "FAIL: نسخة الباتش مش موجودة $f"; exit 1; }
  mkdir -p "$BK/$(dirname "$f")"
  cp -p "$f" "$BK/$f"
done
echo "نسخة احتياطية: $BK"

for f in $FILES; do
  if [ -n "$VAR" ] && [ -f "$HERE/files-b/$f" ]; then cp "$HERE/files-b/$f" "$f"; echo "نسخة ب: $f"; else cp "$HERE/files/$f" "$f"; fi
done

fail=0
if grep -q '__ADDR__' privacy.html terms.html; then echo "FAIL: __ADDR__ لسه موجود"; fail=1; fi
if grep -q 'معلق على قرار' terms.html; then echo "FAIL: الملاحظة الداخلية في §١٦ لسه موجودة"; fail=1; fi
if ! grep -q 'account-deletion' terms.html; then echo "FAIL: رابط حذف الحساب مش في الشروط"; fail=1; fi
for f in privacy/en/index.html en/terms/index.html; do
  if ! grep -q 'الشبكة العنكبوتية للنقل البري' "$f"; then echo "FAIL: الاسم القانوني العربي مش في $f"; fail=1; fi
  if ! grep -q 'Spider Network Transportian' "$f"; then echo "FAIL: الاسم الإنجليزي المسجل مش في $f"; fail=1; fi
done
if ! grep -q 'account-deletion' en/terms/index.html; then echo "FAIL: رابط حذف الحساب مش في الشروط الإنجليزية"; fail=1; fi
if [ -n "$VAR" ]; then
  for f in privacy.html privacy/index.html privacy/en/index.html; do
    if grep -q -E "100 019 2313|01000192313" "$f"; then echo "FAIL: الرقم الشخصي لسه في $f"; fail=1; fi
  done
  if ! grep -q 'info@diziel.com' privacy.html; then echo "FAIL: إيميل الشركة مش موجود"; fail=1; fi
fi

if grep -q "نقاط موقع الرحلة:</strong> بتتمسح تلقائيًا بعد ٣٠" account-deletion/index.html; then echo "FAIL: مدة نقاط التتبع لسه ٣٠"; fail=1; fi
if grep -q "Trip location points:</strong> deleted automatically 30" account-deletion/en/index.html; then echo "FAIL: tracking retention still 30"; fail=1; fi

if [ "$fail" != "0" ]; then
  echo "التحقق فشل — مفيش كوميت. الرجوع:"
  echo "  cd $(pwd) && cp -p $BK/privacy.html privacy.html && cp -p $BK/terms.html terms.html && cp -p $BK/privacy/en/index.html privacy/en/index.html && cp -p $BK/en/terms/index.html en/terms/index.html"
  exit 2
fi

echo "OK: الأربع صفحات اتحدثت والتحقق نجح"
if [ "${2:-}" = "--commit" ]; then
  git add privacy.html terms.html privacy/en/index.html en/terms/index.html
  git commit -m "UJ-LEGAL-PATCH-DZCOM: إزالة __ADDR__ وملاحظة §١٦ + بند ورابط حذف الحساب + الاسم القانوني في النسخة الإنجليزية"
  git log --oneline -1
fi
