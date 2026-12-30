#!/bin/bash
# ops/prod-branch-check.sh — PROD-NOT-DEPLOYED-FROM-RELEASE / PROD-BRANCH-UNDOCUMENTED (2026-12-25)
#
# الهدف: يقول بصوت عالي هل الشجرة اللي برود بيخدم منها هي نفسها `release` ولا لأ.
# **فحص وتبليغ بس** (قرار main: الحُرّاس مايمنعوش شغل تاني في الأول). المنع بمفتاح --strict لما يتقرر.
#
#   ops/prod-branch-check.sh            # فحص + طباعة النتيجة، خروج 0 دايمًا
#   ops/prod-branch-check.sh --strict   # خروج 1 لو فيه انحراف (لما محمد/main يقرروا المنع)
set -uo pipefail
TREE="${PROD_TREE:-/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs}"
BRANCH="${PROD_BRANCH:-release}"
STRICT=0; [ "${1:-}" = "--strict" ] && STRICT=1

if [ ! -d "$TREE/.git" ]; then echo "PROD_BRANCH_UNKNOWN tree=$TREE (مفيش git هنا)"; exit 0; fi
HEAD=$(git -C "$TREE" rev-parse HEAD 2>/dev/null) || { echo "PROD_BRANCH_UNKNOWN (rev-parse فشل)"; exit 0; }
REL=$(git -C "$TREE" rev-parse "$BRANCH" 2>/dev/null) || { echo "PROD_BRANCH_UNKNOWN branch=$BRANCH (الفرع مش موجود في الشجرة)"; exit 0; }
DIRTY=$(git -C "$TREE" status --porcelain 2>/dev/null | grep -c . )

if [ "$HEAD" = "$REL" ]; then
  echo "PROD_BRANCH_OK head=${HEAD:0:9} branch=$BRANCH dirty=$DIRTY"
  exit 0
fi
AHEAD=$(git -C "$TREE" rev-list --count "$REL..$HEAD" 2>/dev/null || echo '?')
echo "PROD_BRANCH_DRIFT head=${HEAD:0:9} branch=$BRANCH release=${REL:0:9} commits_on_prod_not_release=$AHEAD dirty=$DIRTY"
echo "PROD_BRANCH_DRIFT: برود مش من $BRANCH — التفاصيل في docs/PROD-BRANCH.md"
[ "$STRICT" = "1" ] && exit 1
exit 0
