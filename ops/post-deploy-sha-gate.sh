#!/bin/bash
# ops/post-deploy-sha-gate.sh — بوابة ما بعد النشر: الكوميت المنشور لازم يكون هو اللي السيرفر الشغال بيقوله.
# قرار محمد 2026-12-24 (قرارات محمد — صف ١٢١): «البوابة تاخد sha الكوميت اللي بيتنشر من الريبو نفسه،
# والتيست يقارنه باللي السيرفر بيقوله في /api/health بعد التشغيل … ولو مقدرش يقيس: يفشل، مايتخطاش.»
# الخروج: 0 = متطابق · 3 = مش متطابق أو مش قادر يقيس (واللي بينادي عليه يعمل رجوع فوري).
# الاستخدام: bash ops/post-deploy-sha-gate.sh [الكوميت المتوقع]
set -uo pipefail
BASE="${DZ_LIVE_BASE:-https://dashboard.diziel.app}"; BASE="${BASE%/}"
TREE="${DEPLOY_TREE:-$(cd "$(dirname "$0")/.." && pwd)}"
EXPECT="${1:-}"
if [ -z "$EXPECT" ]; then
  EXPECT=$(git -C "$TREE" rev-parse HEAD 2>/dev/null) || { echo "SHA_GATE_FAIL reason=no_repo_sha tree=$TREE"; exit 3; }
fi
EXPECT10=$(printf '%s' "$EXPECT" | cut -c1-10)
[ -n "$EXPECT10" ] || { echo "SHA_GATE_FAIL reason=empty_expected"; exit 3; }
BODY=$(curl -sS -m "${TIMEOUT:-10}" "$BASE/api/health?fresh=1" 2>&1) || { echo "SHA_GATE_FAIL reason=unreachable base=$BASE err=$(printf '%s' "$BODY" | head -c 160)"; exit 3; }
LIVE=$(printf '%s' "$BODY" | grep -o '"sha":"[^"]*"' | head -1 | cut -d'"' -f4)
[ -n "$LIVE" ] || { echo "SHA_GATE_FAIL reason=no_sha_in_health body=$(printf '%s' "$BODY" | head -c 200)"; exit 3; }
if [ "$LIVE" != "$EXPECT10" ]; then echo "SHA_GATE_FAIL expected=$EXPECT10 live=$LIVE base=$BASE"; exit 3; fi
echo "SHA_GATE_OK commit=$EXPECT10 live=$LIVE base=$BASE"
exit 0
