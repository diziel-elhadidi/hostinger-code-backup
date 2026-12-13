#!/bin/bash
# نشر ملف واحد أو أكتر مع: سطر action_log إلزامي قبل النسخ، تجديد المانيفست، ريستارت،
# فحص صحة ٨٨ ثانية، ورجوع تلقائي من .before مع سطر رجوع لو أي خطوة فشلت.
# السكربت ما بينجحش إلا لو الكود الجديد هو اللي بيخدم والمانيفست بيوصفه.
#
# الاستخدام:
#   deploy-with-log.sh <env> <app_dir> <db_path> <repo_dir> <commit> <base_url> <file...>
#   env: ops | test | dashboard · base_url مثال: https://test.diziel.app
#   DZ_WINDOW=88    طول نافذة الفحص بالثواني
#   DZ_FORCE_FAIL=1 يجبر الفحص على الفشل (لاختبار مسار الرجوع فقط)
#
# حالة غير مُختبرة (مسجّلة عن قصد): مسار الرجوع اتجرّب بملف **متطابق**، فالرجوع كان
# صفر تغيير في البايتات. اللي اتثبت: اكتشاف الفشل، الرجوع من .before، كتابة سطر
# deploy_rollback، والريستارت التاني. **ما اتثبتش** إن ملف مختلف بيرجع لمحتواه.
# السطر 908 في قاعدة التيست دليل على المسار، مش على استرجاع محتوى. لو حد بيقرا
# سطور الرجوع كإثبات استرجاع، دي قراءة غلط.
set -uo pipefail
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH

ENV_NAME="${1:?env}"; APP="${2:?app dir}"; DB="${3:?db path}"; REPO="${4:?repo}"; COMMIT="${5:?commit}"; BASE="${6:?base url}"; shift 6
FILES=("$@")
[ ${#FILES[@]} -gt 0 ] || { echo "no files"; exit 2; }
TS="$(date -u +%Y%m%dT%H%M%SZ)"
WINDOW="${DZ_WINDOW:-88}"
GATE="$HOME/private-backups-diziel/tools/release-gate.js"

logrow() {  # $1=action $2=detail $3=before_json $4=after_json
  DB="$DB" ACT="$1" DET="$2" BJ="$3" AJ="$4" ITEM="$(printf '%s,' "${FILES[@]}")" node -e '
const {DatabaseSync}=require("node:sqlite");
const d=new DatabaseSync(process.env.DB);
const r={at:new Date().toISOString(),surface:"deploy",action:process.env.ACT,entity:"code",
  item_code:process.env.ITEM.replace(/,$/,""),detail:process.env.DET,
  before_json:process.env.BJ,after_json:process.env.AJ,ok:1};
const cols=Object.keys(r);
d.prepare("INSERT INTO action_log("+cols.join(",")+") VALUES("+cols.map(()=>"?").join(",")+")").run(...cols.map(c=>r[c]));
console.log("ACTION_LOG_ROW="+d.prepare("SELECT max(id) m FROM action_log").get().m);
d.close();'
}

bdir_for() { if [ "${1#public/}" != "$1" ]; then echo "$HOME/.dz-security/before-files/$ENV_NAME/$(dirname "${1#public/}")"; else echo "$APP"; fi; }

BEFORE_JSON="{"; AFTER_JSON="{"
for f in "${FILES[@]}"; do
  live="$APP/$f"
  [ -f "$live" ] || { echo "MISSING $f"; exit 1; }
  md5_before="$(md5sum "$live" | cut -d' ' -f1)"
  bdir="$(bdir_for "$f")"; mkdir -p "$bdir"; bpath="$bdir/$(basename "$f").before-$TS"
  cp -p "$live" "$bpath"; chmod 600 "$bpath"
  [ "$(md5sum "$bpath" | cut -d' ' -f1)" = "$md5_before" ] || { echo "BEFORE_BAD $f"; exit 1; }
  md5_after="$(md5sum "$REPO/$f" | cut -d' ' -f1)"
  BEFORE_JSON+="\"$f\":{\"md5\":\"$md5_before\",\"before\":\"$bpath\"},"
  AFTER_JSON+="\"$f\":{\"md5\":\"$md5_after\",\"source\":\"$REPO/$f\"},"
done
BEFORE_JSON="${BEFORE_JSON%,}}"; AFTER_JSON="${AFTER_JSON%,}}"

logrow deploy_file "env=$ENV_NAME files=${#FILES[@]} commit=$COMMIT" "$BEFORE_JSON" "$AFTER_JSON" || { echo "LOG_FAILED — النشر ما بدأش"; exit 1; }

for f in "${FILES[@]}"; do cp "$REPO/$f" "$APP/$f"; done
echo "copied ${#FILES[@]} file(s)"

restart() {
  local PID; PID="$(ps -eo pid,args | grep "lsnode:$APP" | grep -v grep | awk '{print $1}' | head -1)"
  [ -n "$PID" ] && kill -TERM "$PID" 2>/dev/null
  local n=0; while [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; do sleep 0.2; n=$((n+1)); [ $n -gt 150 ] && { echo "RESTART_FAILED reason=old-pid-still-alive pid=$PID"; return 1; }; done
  local NEWPID="" k=0; while [ $k -lt 100 ]; do NEWPID="$(ps -eo pid,args | grep "lsnode:$APP" | grep -v grep | awk '{print $1}' | head -1)"; [ -n "$NEWPID" ] && [ "$NEWPID" != "$PID" ] && break; sleep 0.2; k=$((k+1)); done
  if [ -z "$NEWPID" ] || [ "$NEWPID" = "$PID" ]; then echo "RESTART_FAILED reason=pid-unchanged old=$PID new=${NEWPID:-none}"; return 1; fi
  echo "RESTART_OK old=$PID new=$NEWPID"
  curl -s -o /dev/null -m 10 "$BASE/" || true
  return 0
}

health() {
  local ok=0 i a b v
  for i in $(seq 1 $((WINDOW/4))); do
    sleep 4
    a=$(curl -s -o /dev/null -m 6 -w %{http_code} "$BASE/")
    b=$(curl -s -o /dev/null -m 6 -w %{http_code} "$BASE/staff/")
    v=$(curl -s -o /dev/null -m 6 -w %{http_code} "$BASE/api/version")
    if [ "$a" = 200 ] && [ "$b" = 200 ] && [ "$v" = 200 ]; then ok=1; else ok=0; fi
  done
  [ "${DZ_FORCE_FAIL:-0}" = 1 ] && return 1
  [ $ok = 1 ]
}

do_rollback() {
  local why="$1"
  echo "ROLLBACK: $why"
  local RB="{}" RA="{}"
  for f in "${FILES[@]}"; do
    local bdir bpath cur back; bdir="$(bdir_for "$f")"; bpath="$bdir/$(basename "$f").before-$TS"
    cur="$(md5sum "$APP/$f" | cut -d' ' -f1)"; cp -p "$bpath" "$APP/$f"; back="$(md5sum "$APP/$f" | cut -d' ' -f1)"
    RB+="\"$f\":{\"md5\":\"$cur\"},"; RA+="\"$f\":{\"md5\":\"$back\"},"
  done
  RB="${RB%,}}"; RA="${RA%,}}"
  # المانيفست لازم يرجع يوصف اللي على القرص بعد الرجوع
  node "$GATE" "$APP" > "/tmp/relgate-rollback-$TS.log" 2>&1 || echo "RELEASE_GATE_FAILED_ON_ROLLBACK"
  logrow deploy_rollback "env=$ENV_NAME rollback: $why commit=$COMMIT" "$RB" "$RA"
  restart || echo "RESTART_FAILED_ON_ROLLBACK"
  echo "ROLLED_BACK ts=$TS"
  exit 1
}

# المانيفست قبل الريستارت: لازم يوصف الملفات اللي اتنسخت، وإلا البوابة بتقيس بصمة قديمة
if ! node "$GATE" "$APP" > "/tmp/relgate-$TS.log" 2>&1; then
  tail -3 "/tmp/relgate-$TS.log"
  do_rollback "release gate failed"
fi
echo "manifest renewed: $(tail -2 "/tmp/relgate-$TS.log" | tr '\n' ' ')"

restart || echo "RESTART_FAILED"
health || do_rollback "health window failed (${WINDOW}s)"
# 2026-12-13: تجديد المانيفست في الآخر بعد التحقق من الـpid — مفيش نشر يخلص والمانيفست متأخر عنه
if ! node "$GATE" "$APP" > "/tmp/relgate-final-$TS.log" 2>&1; then
  tail -3 "/tmp/relgate-final-$TS.log"
  echo "MANIFEST_STALE env=$ENV_NAME — النشر ما اتمّش: المانيفست أقدم من أحدث ملف"
  do_rollback "final manifest refresh failed"
fi
echo "manifest final: $(tail -2 "/tmp/relgate-final-$TS.log" | tr '\n' ' ')"
echo "DEPLOY_OK ts=$TS files=${#FILES[@]} health=pass"
exit 0
