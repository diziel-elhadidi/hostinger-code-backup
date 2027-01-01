#!/bin/bash
# 2026-12-13: ريستارت متحقق من startup.log — اللوج هو مصدر الحقيقة، مش حلقة مراقبة الـpid.
# الاستخدام: restart-verified.sh <test|ops|dashboard> [--force "السبب"]

# 2026-12-19 (قرار المستخدم): بوابة تبعيات النشر — أي require نسبي في السيرفر مش موجود في شجرة برود = النشر يفشل
NODE_BIN=/opt/alt/alt-nodejs22/root/bin/node
DEP_TREE=/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs
if [ -x "$NODE_BIN" ] && [ -f "$DEP_TREE/scripts/deploy-depcheck.js" ]; then
  if ! "$NODE_BIN" "$DEP_TREE/scripts/deploy-depcheck.js" --tree="$DEP_TREE" >/tmp/depcheck.out 2>&1; then
    echo "DEPLOY BLOCKED: تبعيات ناقصة في شجرة النشر"; cat /tmp/depcheck.out; exit 1
  fi
fi
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
# 2026-12-17 (قرار محمد): --force "السبب" بيعدّي حاجز العشر دقايق، والسبب بيتسجل في سطر الريستارت
APP=""; FORCE=""; REASON=""
while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1; REASON="${2:-غير مذكور}"; if [ $# -ge 2 ]; then shift 2; else shift; fi;;
    *) if [ -z "$APP" ]; then APP=$1; fi; shift;;
  esac
done
if [ -z "$APP" ]; then echo "UNKNOWN_APP"; exit 2; fi
case $APP in
  test) PAT="lsnode:.*test.diziel.app/nodejs"; URL="https://test.diziel.app/api/health"; LOG=$HOME/domains/test.diziel.app/ops-data/startup.log;;
  ops) PAT="lsnode:.*ops.diziel.app/nodejs"; URL="https://ops.diziel.app/"; LOG=$HOME/domains/ops.diziel.app/ops-data/startup.log;;
  dashboard) PAT="lsnode:.*dashboard.diziel.app"; URL="https://dashboard.diziel.app/"; LOG=$HOME/domains/dashboard.diziel.app/ops-data/startup.log;;
  *) echo "UNKNOWN_APP $APP"; exit 2;;
esac
# 2026-12-19 (قرار محمد): الأداة كانت بتتحقق وتسجّل بس من غير ما تعمل ريستارت فعلي — اتصلح.
# الريستارت الحقيقي: touch tmp/restart.txt في مسار التطبيق، ولو الـPID ما اتغيّرش خلال 30 ثانية، kill على cmdline مطابق للمسار.
case $APP in
  test) APPDIR="$HOME/domains/test.diziel.app/nodejs";;
  ops) APPDIR="$HOME/domains/ops.diziel.app/nodejs";;
  dashboard) APPDIR="$HOME/domains/dashboard.diziel.app/hbuilds/current/nodejs";;
esac
PID_A=$(ps -eo pid,args | grep -F "$PAT" | grep -v grep | awk '{print $1}' | head -1)
mkdir -p "$APPDIR/tmp" 2>/dev/null && touch "$APPDIR/tmp/restart.txt" 2>/dev/null && echo "  restart.txt touched: $APPDIR/tmp/restart.txt"
PID_B="$PID_A"
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  sleep 2
  PID_B=$(ps -eo pid,args | grep -F "$PAT" | grep -v grep | awk '{print $1}' | head -1)
  [ -n "$PID_B" ] && [ "$PID_B" != "$PID_A" ] && break
done
if [ -z "$PID_B" ] || [ "$PID_B" = "$PID_A" ]; then
  CL=$(tr '\0' ' ' < /proc/$PID_A/cmdline 2>/dev/null)
  case "$CL" in
    *"$APPDIR"*) echo "  restart.txt مأثرش — kill $PID_A"; kill "$PID_A" 2>/dev/null; sleep 12;;
    *) echo "  مفيش kill: cmdline مش مطابق للمسار ($PID_A)";;
  esac
fi
# 2026-12-17 (قرار محمد): حاجز ١٠ دقايق — ريستارت واحد لكل نافذة، والباقي بـ--force والسبب في اللوج
RLOG=$HOME/private-backups-diziel/restart.log
GLOG=$HOME/private-backups-diziel/restart-guard.log
MIN_GAP=${RESTART_MIN_GAP:-600}
if [ -z "$FORCE" ]; then
  LASTTS=$(grep -E " app=$APP( |\$)" "$RLOG" 2>/dev/null | tail -1 | awk '{print $1}')
  LAST_E=$(date -u -d "$LASTTS" +%s 2>/dev/null || echo 0)
  if [ -n "$LASTTS" ] && [ "$LAST_E" -gt 0 ]; then
    GAP=$(( $(date -u +%s) - LAST_E ))
    if [ "$GAP" -lt "$MIN_GAP" ]; then
      printf '%s BLOCKED app=%s last=%s gap=%ss min=%ss\n' "$(date -u +%FT%TZ)" "$APP" "$LASTTS" "$GAP" "$MIN_GAP" >> "$GLOG" 2>/dev/null || true
      echo "RESTART_BLOCKED app=$APP last=$LASTTS gap=${GAP}s min=${MIN_GAP}s — لو ده عطل لايف: --force \"السبب\""
      exit 6
    fi
  fi
fi
[ -n "$FORCE" ] && printf '%s FORCED app=%s reason="%s" src=%s ppid=%s\n' "$(date -u +%FT%TZ)" "$APP" "$REASON" "${RESTART_SRC:-manual}" "$PPID" >> "$GLOG" 2>/dev/null || true
PID0=$(ps -eo pid,args | grep "$PAT" | grep -v grep | awk '{print $1}' | head -1)
N0=$(wc -l < "$LOG" 2>/dev/null || echo 0)
T0=$(date -u +%Y-%m-%dT%H:%M:%SZ)
T0E=$(date -u +%s)
[ -n "$PID0" ] && kill -TERM "$PID0" 2>/dev/null
PID1=""; AT=""
for i in $(seq 1 40); do
  sleep 1
  curl -s -m 4 -o /dev/null "$URL" 2>/dev/null || true   # LiteSpeed بيولّد العملية عند أول طلب — لازم نطلب عشان الريستارت يحصل
  N1=$(wc -l < "$LOG" 2>/dev/null || echo 0)
  if [ "$N1" -gt "$N0" ]; then
    LAST=$(tail -1 "$LOG")
    PID1=$(printf '%s' "$LAST" | sed -n 's/.*"pid":\([0-9]*\).*/\1/p')
    AT=$(printf '%s' "$LAST" | sed -n 's/.*"at":"\([^"]*\)".*/\1/p')
    ATE=$(date -u -d "$AT" +%s 2>/dev/null || echo 0)
    break
  fi
done
CODE=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$URL")
# 2026-12-15 (قرار محمد): كل إقلاع يتسجّل — مين ناداه، ومن أي pid لأي pid
SRC="${RESTART_SRC:-}"
if [ -z "$SRC" ]; then
  PC=$(ps -o args= -p "$PPID" 2>/dev/null | head -1)
  case "$PC" in
    *deploy.sh*) SRC="deploy.sh";;
    *bash*|*sh*) SRC="manual";;
    "") SRC="system";;
    *) SRC="other:${PC%% *}";;
  esac
fi
FORCE_NOTE=""; [ -n "$FORCE" ] && FORCE_NOTE=" forced=1 reason=\"$REASON\""
printf '%s src=%s old=%s new=%s http=%s app=%s%s\n' "$(date -u +%FT%TZ)" "$SRC" "${PID0:-none}" "${PID1:-none}" "$CODE" "$APP" "$FORCE_NOTE" >> "$HOME/private-backups-diziel/restart.log" 2>/dev/null || true
for i in $(seq 1 18); do [ "$CODE" = "200" ] && break; sleep 5; CODE=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$URL"); done   # 2026-12-21: النافذة كانت 15 ثانية — الاقلاع بقى بطيء فكان بيرجع 503 ويلغي رفعة سليمة. بقت 90 ثانية.
# 2026-12-18 (أمر main): التيست محمي بـBasic Auth من الخارج، فـ401 معناه إن LiteSpeed والتطبيق ردّوا.
# بنقبله كنجاح بشرط إن العملية الجديدة عايشة (PID1) — عشان ما نمرّرش تطبيق ميت.
BASIC_AUTH_ALIVE=0
if [ "$APP" = "test" ] && [ "$CODE" = "401" ] && [ -n "${PID1:-}" ] && kill -0 "$PID1" 2>/dev/null; then
  BASIC_AUTH_ALIVE=1; CODE="401-basic-auth"; fi
if [ -n "$PID1" ] && [ "$PID1" != "$PID0" ] && [ "${ATE:-0}" -ge "$T0E" ] && { [ "$CODE" = "200" ] || [ "${BASIC_AUTH_ALIVE:-0}" = "1" ]; }; then
  echo "RESTART_VERIFIED app=$APP old=$PID0 new=$PID1 at=$AT http=200"
  # التنظيف جزء من الرفع (قرار main 2026-12-30): يشتغل في الخلفية، مايعطّلش النشرة
  nohup bash "$HOME/prod-deploy/post-deploy-cleanup.sh" >/dev/null 2>&1 &
  exit 0
fi
echo "RESTART_FAILED app=$APP old=$PID0 new=${PID1:-none} at=${AT:-none} http=$CODE"; exit 1
