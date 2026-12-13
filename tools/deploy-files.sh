#!/bin/bash
# deploy-files.sh <env> <srcdir> <destdir> <db> "<note>" <file...>
# المسار الوحيد لدفعات الملفات: نسخة .before → نسخ → node --check → تجديد المانيفست + بوابة → صف سجل
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
ENV="${1:?env}"; SRC="${2:?srcdir}"; DST="${3:?destdir}"; DB="${4:?db}"; NOTE="${5:?note}"; shift 5
GATE="$HOME/private-backups-diziel/tools/release-gate.js"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
BK="$HOME/private-backups-diziel/${ENV}-files-$TS"
mkdir -p "$BK"
# 2026-12-13: بوابة الأساس — قبل أي نسخ، اتأكد إن الهدف لسه على نفس الأساس اللي الباتش اتبنى عليه، وإن المصدر بقى بالقيمة المتوقعة.
# الملف: DZ_EXPECT=/path/map.tsv — كل سطر: path<TAB>base_md5(اختياري)<TAB>after_md5(اختياري)
if [ -n "${DZ_EXPECT:-}" ] && [ -f "${DZ_EXPECT:-}" ]; then
  fail=0
  for f in "$@"; do
    base=$(awk -F'\t' -v k="$f" '$1==k{print $2}' "$DZ_EXPECT")
    after=$(awk -F'\t' -v k="$f" '$1==k{print $3}' "$DZ_EXPECT")
    dm=$(md5sum "$DST/$f" 2>/dev/null | cut -d' ' -f1); sm=$(md5sum "$SRC/$f" 2>/dev/null | cut -d' ' -f1)
    if [ -n "$base" ] && [ "${dm:0:${#base}}" != "$base" ]; then echo "BASE_MISMATCH $f dst=$dm expected_base=$base"; fail=1; fi
    if [ -n "$after" ] && [ "${sm:0:${#after}}" != "$after" ]; then echo "AFTER_MISMATCH $f src=$sm expected_after=$after"; fail=1; fi
  done
  if [ "$fail" -ne 0 ]; then echo "DEPLOY_FILES_ABORTED reason=base_mismatch — مفيش نسخ ومفيش صف سجل"; exit 1; fi
  echo "base_gate=ok files=$(echo "$@" | wc -w)"
fi
n=0
for f in "$@"; do
  if [ ! -f "$SRC/$f" ]; then echo "SRC_MISSING $f"; exit 1; fi
  if [ ! -f "$DST/$f" ]; then echo "DST_MISSING $f"; exit 1; fi
  mkdir -p "$BK/$(dirname "$f")"
  cp -p "$DST/$f" "$BK/$f.before"
  a=$(md5sum "$DST/$f" | cut -d' ' -f1); cp "$SRC/$f" "$DST/$f"; chmod 644 "$DST/$f"
  b=$(md5sum "$DST/$f" | cut -d' ' -f1)
  if [ "$a" = "$b" ]; then echo "NO_CHANGE $f"; fi
  n=$((n+1))
done
echo "copied=$n backup=$BK"
# بوابة المطابقة: كل ملف لازم يكون بنفس بصمة المصدر بعد النسخ — وإلا الدفعة تتوقف وما تتسجلش خالص
mism=0
for f in "$@"; do a=$(md5sum "$SRC/$f" | cut -d' ' -f1); b=$(md5sum "$DST/$f" | cut -d' ' -f1); if [ "$a" != "$b" ]; then echo "MD5_MISMATCH $f src=$a dst=$b"; mism=$((mism+1)); fi; done
if [ "$mism" -gt 0 ]; then echo "DEPLOY_FILES_ABORTED reason=md5_mismatch files=$mism — مفيش صف سجل ومفيش إعلان نجاح"; exit 1; fi
echo "md5_match=all files=$n"
bad=0
for f in "$@"; do case "$f" in *.js) node --check "$DST/$f" >/dev/null 2>&1 || { echo "CHECK_FAIL $f"; bad=$((bad+1)); };; esac; done
echo "js_bad=$bad"
if [ "$bad" -gt 0 ]; then
  for f in "$@"; do [ -f "$BK/$f.before" ] && cp -p "$BK/$f.before" "$DST/$f"; done
  echo "ROLLED_BACK reason=syntax files=$bad — الريستارت ممنوع، مفيش صف سجل"
  echo "DEPLOY_FILES_ABORTED reason=syntax"
  exit 1
fi
# خطوة أخيرة إجبارية: تجديد + بوابة. البوابة بتجدّد وبعدين تتأكد إن مفيش ملف أحدث من المانيفست
if ! node "$GATE" "$DST" > "/tmp/relgate-files-$TS.log" 2>&1; then
  tail -3 "/tmp/relgate-files-$TS.log"
  echo "MANIFEST_STALE env=$ENV — النشر ما اتمّش"
  exit 1
fi
tail -2 "/tmp/relgate-files-$TS.log"
sqlite3 "$DB" "INSERT INTO action_log(at,username,surface,action,entity,item_code,before_json,after_json,detail,ok) VALUES(datetime('now'),'instinct-agent','$ENV','deploy_files','code','$NOTE','{\"backup\":\"$BK\"}','{\"copied\":$n}','$NOTE',1);" 2>/dev/null || echo "LOG_ROW_FAILED"
echo "DEPLOY_FILES_OK env=$ENV files=$n ts=$TS"
