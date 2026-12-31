#!/bin/bash
# scripts/precommit-syntax.sh — بوابة pre-commit: node --check على الملفات الـ.js/.cjs المرحّلة بس.
# الملفات التانية (.sh/.json/.md ...) بتعدّي من غير تعطيل.
# ٠ = سليم · ١ = فيه ملف صياغته مكسورة (الكوميت بيقف ويطبع الملف والسطر)
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
bad=0; n=0
tmp="$(mktemp -t precommit-check.XXXXXX.js)"
for f in $(git diff --cached --name-only --diff-filter=ACM); do
  case "$f" in
    *.js|*.cjs) ;;
    *) continue ;;
  esac
  git show ":$f" > "$tmp" 2>/dev/null || continue
  n=$((n+1))
  out="$(node --check "$tmp" 2>&1)"
  if [ $? -ne 0 ]; then
    bad=$((bad+1))
    echo "PRECOMMIT_SYNTAX_FAIL $f"
    echo "$out" | sed "s#$tmp#$f#g" | sed -n '1,6p'
  fi
done
rm -f "$tmp"
echo "PRECOMMIT_SYNTAX checked=$n failures=$bad"
if [ "$bad" -ne 0 ]; then
  echo "PRECOMMIT_SYNTAX BLOCKED — الكوميت مرفوض. صلّح الملفات اللي فوق."
  exit 1
fi
exit 0
