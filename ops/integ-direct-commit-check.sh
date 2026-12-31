#!/bin/bash
# ops/integ-direct-commit-check.sh — INTEG-HEAD-MOVES-DIRECT (2026-12-25)
#
# الهدف: يكشف الكوميتات اللي دخلت على فرع التجميع (`integ/*`) من غير ما تعدي على فرع شغل
# (deploy/* · claude/* · instinct/*) — اللي بيخلّي رأس integ يتحرك بعد رأس التيستات.
# **فحص وتبليغ بس.** المنع بمفتاح --strict لما يتقرر.
#
#   ops/integ-direct-commit-check.sh [--days N] [--strict]
set -uo pipefail
REPO="${REPO:-$(cd "$(dirname "$0")/.." && pwd)}"
DAYS=7; STRICT=0
while [ $# -gt 0 ]; do case "$1" in --days) DAYS="${2:-7}"; shift 2;; --strict) STRICT=1; shift;; *) shift;; esac; done

INTEG=$(git -C "$REPO" for-each-ref --sort=-committerdate --format='%(refname:short)' 'refs/heads/integ/*' 'refs/remotes/origin/integ/*' 2>/dev/null | head -1)
[ -z "$INTEG" ] && { echo "INTEG_UNKNOWN (مفيش فرع integ/*)"; exit 0; }

# فروع الشغل المسموح إنها تغذّي integ
WORK=$(git -C "$REPO" for-each-ref --format='%(refname:short)' 'refs/heads/deploy/*' 'refs/remotes/origin/deploy/*' 'refs/remotes/origin/claude/*' 'refs/remotes/origin/instinct/*' 2>/dev/null | tr '\n' ' ')
DIRECT=0; LIST=""
while read -r sha; do
  [ -z "$sha" ] && continue
  merged=0
  for w in $WORK; do if git -C "$REPO" merge-base --is-ancestor "$sha" "$w" 2>/dev/null; then merged=1; break; fi; done
  [ "$merged" = "0" ] && { DIRECT=$((DIRECT+1)); LIST="$LIST ${sha:0:9}"; }
done <<< "$(git -C "$REPO" log --since="$DAYS days ago" --no-merges --format=%H "$INTEG" 2>/dev/null | head -200)"

if [ "$DIRECT" = "0" ]; then echo "INTEG_OK branch=$INTEG days=$DAYS direct_commits=0"; exit 0; fi
echo "INTEG_DIRECT_COMMITS branch=$INTEG days=$DAYS count=$DIRECT first:$LIST"
echo "INTEG_DIRECT_COMMITS: كوميتات على $INTEG مش جاية من فرع شغل — شوف docs/PROD-BRANCH.md"
[ "$STRICT" = "1" ] && exit 1
exit 0
