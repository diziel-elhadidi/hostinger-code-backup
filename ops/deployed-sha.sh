#!/usr/bin/env bash
# ops/deployed-sha.sh — يحدّد آخر commit مطابق لمحتوى الشجرة الحيّة ويكتبه في .deployed_sha
#
# ليه: سكربت النشر بيكتب العلامة، لكن الرفعات اللي بتتعمل بنسخ ملفات (cp) ما بتكتبهاش،
# فالعلامة بتفضل قديمة وتضلّل أي أداة بتسأل «إيه المنشور؟».
# الحل: العلامة تُشتق من المحتوى — نقارن الشجرة الحيّة بأصل الفرع، ولو المحتوى مطابق
# نكتب الـsha، ولو فيه فرق بنفشل ونطبع الفرق. مش معتمد على أي سكربت نشر.
#
# الاستخدام:  ops/deployed-sha.sh [ref]        (افتراضي origin/colloquial-v3)
# متغيّرات:   DZ_TREE (الشجرة الحيّة) · DZ_SRC_REPO (مستودع الفرع)
set -u

REF="${1:-origin/colloquial-v3}"
TREE="${DZ_TREE:-$(cd "$(dirname "$0")/.." && pwd)}"
SRC="${DZ_SRC_REPO:-/home/u203575446/work/src-publish}"
MARK="$TREE/.deployed_sha"

[ -d "$TREE" ] || { echo "TREE_NOT_FOUND $TREE"; exit 2; }
[ -d "$SRC/.git" ] || [ -f "$SRC/.git" ] || { echo "SRC_REPO_NOT_FOUND $SRC"; exit 2; }

git -C "$SRC" fetch -q --all 2>/dev/null || true
SHA=$(git -C "$SRC" rev-parse "$REF" 2>/dev/null) || { echo "REF_NOT_FOUND $REF"; exit 2; }

TMP=$(mktemp -d) || exit 2
trap 'rm -rf "$TMP"' EXIT
git -C "$SRC" archive "$SHA" | tar -x -C "$TMP" || { echo "ARCHIVE_FAIL $SHA"; exit 3; }

# استثناءات (كل واحدة بسببها):
#   .git · node_modules · ops-data · data · tmp · hbuilds · *.log · *.bak-* · .env → مخرجات تشغيل/نسخ، مش جزء من الفرع
#   .github                    → إعداد CI، مابيتنشرش على السيرفر
#   app/client/assets/NOTICES  → ملف رخص مولّد من بناء Flutter؛ نسخة الشجرة أحدث من نسخة الفرع (مش كود)
DIFF=$(diff -rq \
  -x .git -x .github -x node_modules -x ops-data -x data -x patches -x tmp -x hbuilds \
  -x '*.log' -x '*.bak' -x '*.bak-*' -x .env -x .deployed_sha \
  "$TMP" "$TREE" 2>/dev/null | grep -v '/app/client/assets/NOTICES')

DIFFERING=$(printf '%s\n' "$DIFF" | grep -c '^Files ')
MISSING=$(printf '%s\n' "$DIFF" | grep -c "^Only in $TMP")

if [ "$DIFFERING" -ne 0 ] || [ "$MISSING" -ne 0 ]; then
  echo "MISMATCH ref=$SHA differing=$DIFFERING missing_from_live=$MISSING"
  printf '%s\n' "$DIFF" | grep -E "^Files |^Only in $TMP" | head -20
  exit 1
fi

printf '%s\n' "$SHA" > "$MARK.tmp" && chmod 644 "$MARK.tmp" && mv -f "$MARK.tmp" "$MARK" || { echo "MARK_WRITE_FAIL"; exit 4; }
[ "$(cat "$MARK" 2>/dev/null)" = "$SHA" ] || { echo "MARK_VERIFY_FAIL"; exit 4; }
echo "DEPLOYED_SHA_WRITTEN $SHA tree=$TREE"
