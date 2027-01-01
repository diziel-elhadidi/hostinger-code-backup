#!/usr/bin/env bash
# ops/deployed-sha.sh — يحدّد آخر commit مطابق لمحتوى الشجرة الحيّة ويكتبه في .deployed_sha
#
# ليه: سكربت النشر بيكتب العلامة، لكن الرفعات اللي بتتعمل بنسخ ملفات (cp) ما بتكتبهاش،
# فالعلامة بتفضل قديمة وتضلّل أي أداة بتسأل «إيه المنشور؟».
# الحل: العلامة تُشتق من المحتوى — نقارن الشجرة الحيّة بأصل الفرع، ولو المحتوى مطابق
# نكتب الـsha، ولو فيه فرق بنفشل ونطبع الفرق. مش معتمد على أي سكربت نشر.
#
# الاستخدام:  ops/deployed-sha.sh [ref]        (افتراضي origin/release)
# متغيّرات:   DZ_TREE (الشجرة الحيّة) · DZ_SRC_REPO (مستودع الفرع)
set -u

# 2026-12-22 (WEB-DEPLOY-MANUAL): الافتراضي كان origin/colloquial-v3 — فرع قديم مش اللي بينشر.
REF="${1:-origin/release}"
TREE="${DZ_TREE:-$(cd "$(dirname "$0")/.." && pwd)}"
SRC="${DZ_SRC_REPO:-/home/u203575446/work/src-publish}"
MARK="$TREE/.deployed_sha"
# 2026-12-22 (WEB-DEPLOY-MANUAL): مؤشر النشر بيتكتب في ملفين — .deployed_sha (اللي الأدوات بتقرا)
# و.deployed-commit (اللي حارس البصمات بيقرا). السكربت ده كان بيكتب الأول بس.
mark_both() {
  printf '%s\n' "$1" > "$2/.deployed_sha.tmp" && chmod 644 "$2/.deployed_sha.tmp" && mv -f "$2/.deployed_sha.tmp" "$2/.deployed_sha" || return 1
  printf '%s\n' "$1" > "$2/.deployed-commit.tmp" && chmod 644 "$2/.deployed-commit.tmp" && mv -f "$2/.deployed-commit.tmp" "$2/.deployed-commit" || return 1
  [ "$(cat "$2/.deployed_sha" 2>/dev/null)" = "$1" ] && [ "$(cat "$2/.deployed-commit" 2>/dev/null)" = "$1" ] || return 1
  return 0
}

[ -d "$TREE" ] || { echo "TREE_NOT_FOUND $TREE"; exit 2; }
[ -d "$SRC/.git" ] || [ -f "$SRC/.git" ] || { echo "SRC_REPO_NOT_FOUND $SRC"; exit 2; }

git -C "$SRC" fetch -q --all 2>/dev/null || true
SHA=$(git -C "$SRC" rev-parse "$REF" 2>/dev/null) || { echo "REF_NOT_FOUND $REF"; exit 2; }

TMP=$(mktemp -d) || exit 2
trap 'rm -rf "$TMP"' EXIT
git -C "$SRC" archive "$SHA" | tar -x -C "$TMP" || { echo "ARCHIVE_FAIL $SHA"; exit 3; }

# استثناءات (كل واحدة بسببها):
#   .git · node_modules · ops-data · data · tmp · hbuilds · *.log · *.bak-* · .env → مخرجات تشغيل/نسخ، مش جزء من الفرع
# مفيش استثناء لأي ملف من الفرع: أي فرق في المحتوى = فشل.
# --strip-trailing-cr: فروق نهايات السطور (CRLF من بناء Flutter) مش فرق محتوى.
DIFF=$(diff -rq --strip-trailing-cr \
  -x .git -x node_modules -x ops-data -x data -x patches -x tmp -x hbuilds \
  -x '*.log' -x '*.bak' -x '*.bak-*' -x .env -x .deployed_sha \
  "$TMP" "$TREE" 2>/dev/null)

DIFFERING=$(printf '%s\n' "$DIFF" | grep -c '^Files ')
MISSING=$(printf '%s\n' "$DIFF" | grep -c "^Only in $TMP")

if [ "$DIFFERING" -ne 0 ] || [ "$MISSING" -ne 0 ]; then
  echo "MISMATCH ref=$SHA differing=$DIFFERING missing_from_live=$MISSING"
  printf '%s\n' "$DIFF" | grep -E "^Files |^Only in $TMP" | head -20
  exit 1
fi

mark_both "$SHA" "$TREE" || { echo "MARK_WRITE_FAIL"; exit 4; }
echo "DEPLOYED_SHA_WRITTEN $SHA tree=$TREE commit_mark=written"
