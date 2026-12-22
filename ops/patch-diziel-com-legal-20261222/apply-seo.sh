#!/bin/sh
# ============================================================================
# UJ-SEO-ROBOTS-SITEMAP-DZCOM (2026-12-22)
# robots.txt + sitemap.xml لـ diziel.com. بيتنفّذ على السيرفر بواسطة وكيل النشر.
#
#   sh apply-seo.sh                       # ~/domains/diziel.com/public_html
#   sh apply-seo.sh /path/to/public_html  # مجلد تاني (للتيست)
#
# اللي كان غلط قبل الباتش (مقيس بـcurl):
#   - sitemap.xml فيه ٤٦ رابط، منهم ٣٠ شاشة تطبيق داخلية (/ar/client/* · /ar/partner/* · /ar/staff/*)
#   - sitemap.xml مفيهوش أي صفحة تسويقية حقيقية (لا cargo ولا prices ولا routes ولا privacy ولا terms)
#   - robots.txt كان «Allow: /» وبس — يعني شاشات التطبيق مفتوحة للفهرسة
# ============================================================================
set -u
TARGET="${1:-$HOME/domains/diziel.com/public_html}"
HERE=$(cd "$(dirname "$0")" && pwd)
cd "$TARGET" 2>/dev/null || { echo "FAIL: المجلد مش موجود: $TARGET"; exit 1; }
[ -d .git ] || { echo "FAIL: المجلد مش ريبو جيت — وقفت"; exit 1; }
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
BK="$TARGET/backups/seo-$STAMP"
mkdir -p "$BK"
for f in robots.txt sitemap.xml; do
  [ -f "$f" ] || { echo "FAIL: مش موجود $f"; exit 1; }
  cp -p "$f" "$BK/$f"
done
echo "نسخة احتياطية: $BK"
cp "$HERE/files-seo/robots.txt" robots.txt
cp "$HERE/files-seo/sitemap.xml" sitemap.xml

fail=0
if grep -q -E '<loc>https://diziel\.com/(ar/|en/)?(client|partner|staff|hq|game|guide|map|apps-preview)/' sitemap.xml; then
  echo "FAIL: sitemap فيه شاشات داخلية"; fail=1
fi
if ! grep -q 'Disallow: /ar/staff/' robots.txt; then echo "FAIL: robots مش مانع /ar/staff/"; fail=1; fi
if ! grep -q 'Disallow: /ar/client/' robots.txt; then echo "FAIL: robots مش مانع /ar/client/"; fail=1; fi
if ! grep -q 'Sitemap: https://diziel.com/sitemap.xml' robots.txt; then echo "FAIL: سطر Sitemap مش موجود"; fail=1; fi
for p in /privacy/ /terms/ /account-deletion/ /ar/ /en/; do
  grep -q "<loc>https://diziel.com$p</loc>" sitemap.xml || { echo "FAIL: $p مش في sitemap"; fail=1; }
done
n=$(grep -c '<loc>' sitemap.xml)
echo "عدد روابط sitemap: $n"

if [ "$fail" != "0" ]; then
  echo "التحقق فشل — مفيش كوميت. الرجوع: cp -p $BK/robots.txt robots.txt && cp -p $BK/sitemap.xml sitemap.xml"
  exit 2
fi
echo "OK: robots.txt وsitemap.xml اتحدثوا والتحقق نجح"
if [ "${2:-}" = "--commit" ]; then
  git add robots.txt sitemap.xml
  git commit -m "UJ-SEO-ROBOTS-SITEMAP-DZCOM: sitemap للصفحات العامة بس (شيل ٣٠ شاشة تطبيق) + robots يمنع الشاشات الداخلية"
  git log --oneline -1
fi
