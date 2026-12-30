#!/bin/bash
# scripts/assert-syntax.sh — بوابة دمج: node --check على كل ملف .js/.cjs اتغيّر عن خط الأساس.
# الاستخدام: bash scripts/assert-syntax.sh [base]   (الافتراضي 3b405f61)
# ٠ = كله سليم · ١ = فيه ملف صياغته مكسورة (وقفة ورسالة)
cd "$(dirname "$0")/.." || exit 1
BASE="${1:-3b405f61}"
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
bad=0; n=0
for f in $(git diff --name-only "$BASE" HEAD | grep -E '\.(js|cjs)$'); do
  [ -f "$f" ] || continue
  n=$((n+1))
  if ! node --check "$f" >/dev/null 2>&1; then echo "SYNTAX_FAIL $f"; bad=$((bad+1)); fi
done
echo "SYNTAX_ASSERT base=$BASE checked=$n failures=$bad"
[ "$bad" -eq 0 ] && echo "SYNTAX_ASSERT ok" || echo "SYNTAX_ASSERT FAIL"
exit $([ "$bad" -eq 0 ] && echo 0 || echo 1)
