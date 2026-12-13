#!/bin/bash
# deploy-patch.sh <env> <patch> <appdir> [db] ["note"]
# 2026-12-13: مسار الباتش. ملفات الهدف نفسها هي الأساس — مفيش نسخ بين البيئات.
# نسخة .before → تطبيق → node --check في المكان النهائي → رجوع تلقائي لو فشل → بوابة → صف سجل.
# الريستارت مش هنا: السكربت بيطلع DEPLOY_PATCH_OK بس لو كل حاجة عدّت.
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
ENV="${1:?env}"; PATCHFILE="${2:?patch}"; APP="${3:?appdir}"; DB="${4:-}"; NOTE="${5:-patch deploy}"
[ -f "$PATCHFILE" ] || { echo "PATCH_MISSING $PATCHFILE"; exit 1; }
GATE="$HOME/private-backups-diziel/tools/release-gate.js"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
BK="$HOME/private-backups-diziel/${ENV}-patch-$TS"
mkdir -p "$BK"
cd "$APP" || exit 1
FILES=$(grep '^+++ b/' "$PATCHFILE" | sed 's|^+++ b/||')
[ -z "$FILES" ] && { echo "PATCH_EMPTY"; exit 1; }
echo "files=$(echo "$FILES" | wc -l) backup=$BK"
for f in $FILES; do [ -f "$APP/$f" ] || { echo "TARGET_MISSING $f"; exit 1; }; mkdir -p "$BK/$(dirname "$f")"; cp -p "$APP/$f" "$BK/$f.before"; done
if ! patch -p1 --dry-run --batch --forward --fuzz=0 < "$PATCHFILE" > /tmp/patch-dry-$TS.log 2>&1; then
  echo "PATCH_DRY_FAIL"; grep -iE "fail|hunk" /tmp/patch-dry-$TS.log | head -5; echo "DEPLOY_PATCH_ABORTED reason=dry_run"; exit 1
fi
patch -p1 --batch --forward --fuzz=0 < "$PATCHFILE" > /tmp/patch-apply-$TS.log 2>&1 || { echo "PATCH_APPLY_FAIL"; echo "DEPLOY_PATCH_ABORTED reason=apply"; exit 1; }
# الفحص النحوي في المكان النهائي — ولو واحد فشل: رجوع كامل قبل أي ريستارت
bad=0
for f in $FILES; do case "$f" in *.js) node --check "$APP/$f" >/dev/null 2>&1 || { echo "CHECK_FAIL $f"; bad=$((bad+1)); };; esac; done
if [ "$bad" -gt 0 ]; then
  for f in $FILES; do cp -p "$BK/$f.before" "$APP/$f"; done
  echo "ROLLED_BACK reason=syntax files=$bad — الريستارت ممنوع، مفيش صف سجل"
  echo "DEPLOY_PATCH_ABORTED reason=syntax"
  exit 1
fi
if ! node "$GATE" "$APP" > /tmp/patch-gate-$TS.log 2>&1; then
  for f in $FILES; do cp -p "$BK/$f.before" "$APP/$f"; done
  tail -3 /tmp/patch-gate-$TS.log
  echo "ROLLED_BACK reason=manifest_gate"; echo "DEPLOY_PATCH_ABORTED reason=manifest"; exit 1
fi
tail -2 /tmp/patch-gate-$TS.log
if [ -n "$DB" ] && [ -f "$DB" ]; then
  sqlite3 "$DB" "INSERT INTO action_log(at,username,surface,action,entity,item_code,before_json,after_json,detail,ok) VALUES(datetime('now'),'instinct-agent','$ENV','deploy_patch','code','$NOTE','{\"backup\":\"$BK\"}','{\"files\":$(echo "$FILES" | wc -l)}','$NOTE',1);" 2>/dev/null || echo "LOG_ROW_FAILED"
fi
echo "DEPLOY_PATCH_OK env=$ENV files=$(echo "$FILES" | wc -l) ts=$TS"
