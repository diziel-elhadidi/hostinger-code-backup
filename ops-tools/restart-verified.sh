#!/bin/bash
# 2026-12-13: ريستارت متحقق من startup.log — اللوج هو مصدر الحقيقة، مش حلقة مراقبة الـpid.
# الاستخدام: restart-verified.sh <test|ops|dashboard>
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
APP=${1:?test|ops|dashboard}
case $APP in
  test) PAT="lsnode:.*test.diziel.app/nodejs"; URL="https://test.diziel.app/"; LOG=$HOME/domains/test.diziel.app/ops-data/startup.log;;
  ops) PAT="lsnode:.*ops.diziel.app/nodejs"; URL="https://ops.diziel.app/"; LOG=$HOME/domains/ops.diziel.app/ops-data/startup.log;;
  dashboard) PAT="lsnode:.*dashboard.diziel.app"; URL="https://dashboard.diziel.app/"; LOG=$HOME/domains/dashboard.diziel.app/ops-data/startup.log;;
  *) echo "UNKNOWN_APP $APP"; exit 2;;
esac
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
if [ -n "$PID1" ] && [ "$PID1" != "$PID0" ] && [ "${ATE:-0}" -ge "$T0E" ] && [ "$CODE" = "200" ]; then
  echo "RESTART_VERIFIED app=$APP old=$PID0 new=$PID1 at=$AT http=200"; exit 0
fi
echo "RESTART_FAILED app=$APP old=$PID0 new=${PID1:-none} at=${AT:-none} http=$CODE"; exit 1
