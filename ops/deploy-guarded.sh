#!/bin/bash
# ops/deploy-guarded.sh — نشر بمراقبة ورجوع تلقائي.
# الاستخدام: deploy-guarded.sh <BASE_COMMIT> [WAIT_SECONDS]
# بيفترض إن التغيير متكومّت خلاص على HEAD. بيسجل خطوة التوليد بالكامل.
set -uo pipefail
BASE=${1:?BASE_COMMIT}
WAIT=${2:-30}
TREE=/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs
LOG=/home/u203575446/private-backups-diziel/deploy.log
SPAWNLOG=/home/u203575446/private-backups-diziel/spawn.log
RST=/home/u203575446/private-backups-diziel/tools/restart-verified.sh
cd "$TREE" || exit 2
TARGET=$(git rev-parse --short HEAD)
echo "== $(date -u +%Y-%m-%dT%H:%M:%SZ) deploy base=$BASE target=$TARGET" >> "$SPAWNLOG"
# ١) الريستارت مع تسجيل كل مخرج
OUT=$(bash "$RST" dashboard 2>&1); RC=$?
echo "restart_rc=$RC out=$OUT" >> "$SPAWNLOG"
# ٢) مراقبة الصحة كل ثانية
OK=0; CODE=000; I=0
while [ "$I" -lt "$WAIT" ]; do
  CODE=$(curl -s -o /dev/null -m 3 -w '%{http_code}' https://dashboard.diziel.app/api/health)
  [ "$CODE" = "200" ] && { OK=1; break; }
  I=$((I+1)); sleep 1
done
echo "health_watch seconds=$I code=$CODE ok=$OK" >> "$SPAWNLOG"
if [ "$OK" = "1" ]; then
  printf '%s\n' "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$TARGET | base=$BASE | what=نشر بالغلاف المحروس | verify=health 200 بعد ${I}ث · restart_rc=$RC | rollback=git reset --hard $BASE + restart" >> "$LOG"
  echo "DEPLOY_OK commit=$TARGET health_after=${I}s"
  exit 0
fi
# ٣) رجوع تلقائي
ERR=$(tail -5 /home/u203575446/domains/dashboard.diziel.app/ops-data/startup.log 2>/dev/null | tr '\n' ' ' | cut -c1-300)
git reset --hard "$BASE" >/dev/null 2>&1
OUT2=$(bash "$RST" dashboard 2>&1); RC2=$?
J=0; CODE2=000
while [ "$J" -lt "$WAIT" ]; do
  CODE2=$(curl -s -o /dev/null -m 3 -w '%{http_code}' https://dashboard.diziel.app/api/health)
  [ "$CODE2" = "200" ] && break
  J=$((J+1)); sleep 1
done
printf '%s\n' "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$TARGET ROLLED_BACK | base=$BASE | what=رفعة فشلت واترجعت | verify=health فشل بعد ${WAIT}ث · restart_rc=$RC · رجوع: reset --hard $BASE · restart_rc=$RC2 · health بعد الرجوع=$CODE2 في ${J}ث | last_error=$ERR" >> "$LOG"
echo "DEPLOY_ROLLED_BACK target=$TARGET base=$BASE health_before=$CODE health_after=$CODE2"
[ "$CODE2" = "200" ] && exit 0 || exit 3
