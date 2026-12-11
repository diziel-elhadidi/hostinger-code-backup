#!/usr/bin/env bash
# تطبيق ديفات السيرفر على التيست. التشغيل:  bash apply-test.sh /path/to/node-server test
# بيجرب كل الديفات على نسخة مؤقتة الأول. لو أي واحد فشل ما بيلمسش السيرفر. ما بيلمسش القاعدة وما بيعملش ريستارت.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRV="${1:-}"; [ "${2:-}" = test ] || { echo "الاستخدام: bash apply-test.sh <فولدر node-server> test"; exit 2; }
[ -f "$SRV/server.js" ] || { echo "مش لاقي server.js في: $SRV"; exit 2; }
SRV="$(cd "$SRV" && pwd)"; NODE="${NODE:-node}"
command -v patch >/dev/null || { echo "برنامج patch مش متسطب"; exit 2; }
"$NODE" -v >/dev/null || { echo "node مش موجود. شغّل بـ NODE=/path/to/node"; exit 2; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
FILES="$(sed -n 's|^+++ b/\([^[:space:]]*\).*|\1|p' "$HERE"/diffs/*.diff | sort -u)"
for f in $FILES; do mkdir -p "$TMP/$(dirname "$f")"; [ -f "$SRV/$f" ] && cp "$SRV/$f" "$TMP/$f" || true; done
APPLIED=0
for d in "$HERE"/diffs/*.diff; do
  n="$(basename "$d")"
  if (cd "$TMP" && patch -p1 --binary -R -f -s --dry-run < "$d" >/dev/null 2>&1); then echo "متطبق قبل كده: $n"; continue; fi
  if ! (cd "$TMP" && patch -p1 --binary -N -f -s --dry-run < "$d" >/dev/null 2>&1); then echo "فشل: $n — ما اتغيرش أي حاجة على السيرفر. ابعتلي الملفات اللي بيعدلها."; exit 1; fi
  (cd "$TMP" && patch -p1 --binary -N -f -s --no-backup-if-mismatch < "$d"); echo "جاهز: $n"; APPLIED=$((APPLIED+1))
done
[ "$APPLIED" -gt 0 ] || { echo "مفيش حاجة جديدة."; exit 0; }
for f in $FILES; do case "$f" in *.js) "$NODE" --check "$TMP/$f" || { echo "خطأ صياغة في $f — ما اتغيرش أي حاجة."; exit 1; };; esac; done
BK="$SRV/../backup-before-batch2-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$BK"; BK="$(cd "$BK" && pwd)"
: > "$BK/new-files.txt"
for f in $FILES; do if [ -f "$SRV/$f" ]; then mkdir -p "$BK/$(dirname "$f")"; cp -p "$SRV/$f" "$BK/$f"; else echo "$f" >> "$BK/new-files.txt"; fi; done
restore() { for f in $FILES; do [ -f "$BK/$f" ] && cp -p "$BK/$f" "$SRV/$f"; done; while read -r f; do [ -n "$f" ] && rm -f "$SRV/$f"; done < "$BK/new-files.txt"; echo "حصل خطأ ورجعت الملفات من: $BK"; }
trap 'restore; rm -rf "$TMP"; exit 1' ERR
for f in $FILES; do [ -f "$TMP/$f" ] && { mkdir -p "$SRV/$(dirname "$f")"; cp "$TMP/$f" "$SRV/$f"; }; done
for f in $FILES; do [ -f "$TMP/$f" ] && cmp "$TMP/$f" "$SRV/$f"; done
trap 'rm -rf "$TMP"' EXIT; trap - ERR
cat > "$BK/restore.sh" <<R
cd "$SRV" && (cd "$BK" && find . -type f ! -name restore.sh ! -name new-files.txt -exec cp -p {} "$SRV/{}" \;) && while read -r f; do [ -n "\$f" ] && rm -f "$SRV/\$f"; done < "$BK/new-files.txt"
R
echo; echo "اتطبق $APPLIED. البصمات بعد:"; (cd "$SRV" && for f in $FILES; do [ -f "$f" ] && md5sum "$f"; done)
echo; echo "الباك أب: $BK"; echo "الرجوع: bash $BK/restore.sh"; echo "فاضل: ريستارت للسيرفر."
