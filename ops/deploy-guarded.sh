#!/bin/bash
# ops/deploy-guarded.sh — نشر بمراقبة ورجوع تلقائي. fail-closed.
# الاستخدام: deploy-guarded.sh <BASE_COMMIT> [WAIT_SECONDS]
set -uo pipefail
# 2026-12-24 (أمر main): البوابة التانية (ops/test-gate.sh) بتنده node، وكانت بتفشل بـ
# `node: command not found` ⇒ GATE_REFUSED_SCHEMA_TEMPLATE. السكربت بيضمن إن node على الـPATH.
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
BASE=${1:?BASE_COMMIT}
WAIT=${2:-30}
TREE=/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs
LOG=${DEPLOY_LOG:-/home/u203575446/private-backups-diziel/deploy.log}
# 2026-01-01 (UJ-IT-7 · DEPLOY-NO-LOCK): قفل نشر واحد. رفعتين متزامنتين على نفس الشجرة وقّعوا الموقع ٥٠٣.
# بيتاخد هنا — قبل بوابة الأمر وقبل أي لمس للشجرة — وبيتمسك لحد خروج العملية.
. "$(dirname "$0")/deploy-lock.sh"
if ! deploy_lock_acquire; then exit 9; fi
# 2026-12-23 (أمر-٢٣٤): أي محاولة فتح البوابة بمتغيّر بيئة تترفض **قبل أي حاجة تانية** — حتى قبل بوابة رقم الأمر.
# السبب: GATE_PASSED كان بيفتح النشر لأي حد يصدّره. كل متغيّر بيغيّر نتيجة البوابة مرفوض بالاسم.
for _v in GATE_PASSED GATE_ALLOW_PARTIAL GATE_PROOF_FILE GATE_SKIP GATE_BYPASS GATE_SKIP_TESTS SKIP_GATE SKIP_TESTS TEST_GATE_SKIP; do
  eval "_val=\${$_v:-}"
  if [ -n "$_val" ]; then
    echo "DEPLOY_REFUSED_ENV_BYPASS var=$_v value=$_val — مفيش متغيّر بيئة بيفتح النشر"
    echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git -C "$TREE" rev-parse --short HEAD 2>/dev/null || echo none) REFUSED_ENV_$_v | base=$BASE" >> "$LOG"
    exit 1
  fi
done
# 2026-12-22 (أمر main): بوابة رقم الأمر — من غير DEPLOY_ORDER معتمد مفيش نشر. exit 1.
DEPLOY_ORDER="${DEPLOY_ORDER:-}"; export DEPLOY_ORDER
if ! LOG="$LOG" bash "$(dirname "$0")/order-gate.sh"; then
  echo "DEPLOY_REFUSED_ORDER_GATE: البوابة رفضت (DEPLOY_ORDER غير موجود أو غير معتمد)"; exit 1
fi
SPAWNLOG=/home/u203575446/private-backups-diziel/spawn.log
RST=/home/u203575446/private-backups-diziel/tools/restart-verified.sh
SLOG=/home/u203575446/domains/dashboard.diziel.app/ops-data/startup.log
HB=/home/u203575446/domains/dashboard.diziel.app/hbuilds   # مؤشر النشر: الملف نفسه الذي يقرأه rollback.sh
HT=/home/u203575446/domains/dashboard.diziel.app/public_html/.htaccess   # 600 هنا بيوقع الموقع كله: ليتسبيد بيفقد PassengerAppRoot
# 2026-12-24 (أمر main): الران بيسجّل الكوميت **الشغّال فعلًا** من /api/health (مش اللي على الديسك)،
# وtrap EXIT واحد بيتولّى حاجتين في النجاح والفشل:
#   (أ) تنضيف آثار الران (نسخ البوابات · /tmp/dz-src-* · /tmp/prodtree · أرشيفات الشجرة مع الاحتفاظ بالأحدث)
#   (ب) لو الران مخلصش بـDEPLOY_OK والشجرة اتحركت ⇒ ترجع على الكوميت الشغّال، عشان محاولة فاشلة مترجعش
#       تغيّر الملفات المخدومة على برود تحت رجلين السيرفر الشغّال.
RUNNING_SHA=""; DEPLOY_DONE=0
RUNNING_SHA="$(curl -s -m 5 https://dashboard.diziel.app/api/health 2>/dev/null | sed -n 's/.*"sha":"\([0-9a-f]\{7,40\}\)".*/\1/p' | head -1)"
if [ -n "$RUNNING_SHA" ]; then echo "RUNNING_SHA=$RUNNING_SHA" >> "$SPAWNLOG"; else echo "RUNNING_SHA=unknown (health مش مقروء) — الرجوع التلقائي هيتخطى" >> "$SPAWNLOG"; fi
CLEANUP_SCRIPT="$(cd "$(dirname "$0")" && pwd)/deploy-run-cleanup.sh"
cleanup_on_exit() {
  local _rc=$?
  if [ -f "$CLEANUP_SCRIPT" ]; then
    bash "$CLEANUP_SCRIPT" --done "$DEPLOY_DONE" ${RUNNING_SHA:+--running-sha "$RUNNING_SHA"} \
      --tree "$TREE" --gate-run "${GATE_RUN:-}" --keep-archive "${TREEBK:-}" >> "$SPAWNLOG" 2>&1 || true
  else
    echo "CLEANUP_SCRIPT_MISSING path=$CLEANUP_SCRIPT" >> "$SPAWNLOG"
  fi
  return "$_rc"
}
trap cleanup_on_exit EXIT
HT_FIX=""
htguard() {   # صلاحية .htaccess لازم 644
  [ -f "$HT" ] || { echo "HT_MISSING $(date -u +%FT%TZ)" >> "$SPAWNLOG"; return 0; }
  local M; M=$(stat -c %a "$HT")
  if [ "$M" != "644" ]; then chmod 644 "$HT"; HT_FIX="$M"; echo "HT_FIXED from=$M to=644 at=$(date -u +%FT%TZ)" >> "$SPAWNLOG"; fi
}
cd "$TREE" || exit 2

# 2026-12-24 (قرار محمد): ممنوع النشر على شجرة فيها تعديلات — الفحص ده قبل أي تعديل على الشجرة
# (الفحص الموجود بعد الcheckout بيمسك الانحراف اللي بيحصل في النص). والنسخة الكاملة للرجوع بتتاخد هنا.
GUARDS_OUT=$(bash "$(dirname "$0")/check-deploy-guards.sh" "$TREE" dirty --backup 2>&1); GUARDS_RC=$?
printf '%s\n' "$GUARDS_OUT" | grep -v '^tree_backup=' | tee -a "$SPAWNLOG"
if [ "$GUARDS_RC" != "0" ]; then
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git -C "$TREE" rev-parse --short HEAD 2>/dev/null || echo none) REFUSED_GUARDS_DIRTY rc=$GUARDS_RC | base=$BASE" >> "$LOG"
  exit 2
fi
TREEBK=$(printf '%s\n' "$GUARDS_OUT" | sed -n 's/^tree_backup=//p' | head -1)
[ -n "$TREEBK" ] || { echo "DEPLOY_REFUSED_NO_TREE_BACKUP — مفيش نسخة شجرة، مفيش نشر"; exit 2; }
echo "tree_backup=$TREEBK" >> "$SPAWNLOG"
htguard   # قبل أي إقلاع
# 2026-12-22 (main): مصدر النشر الرسمي فرع prod بس. أي نشر من غيره يترفض.
RELREF=${DEPLOY_SOURCE_BRANCH:-release}
if ! git rev-parse --verify --quiet "$RELREF" >/dev/null; then
  echo "DEPLOY_REFUSED_NO_BRANCH $RELREF — اعمل fetch للفرع الرسمي الأول: git fetch <repo> $RELREF:$RELREF"; echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_NO_$RELREF | base=$BASE" >> "$LOG"; exit 1
fi
if [ "$(git rev-parse HEAD)" != "$(git rev-parse "$RELREF")" ]; then
  echo "DEPLOY_REFUSED_SOURCE HEAD=$(git rev-parse --short HEAD) != $RELREF=$(git rev-parse --short "$RELREF")"; echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_NOT_$RELREF | base=$BASE" >> "$LOG"; exit 1
fi
TREE_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GATE_SCRIPT="$TREE_ROOT/scripts/predeploy-gate.sh"
PROOF_SCRIPT="$(cd "$(dirname "$0")" && pwd)/gate-proof.sh"
# البوابة بتتشغّل دايمًا — مفيش طريق بيعديها.
if [ -x "$GATE_SCRIPT" ] || [ -f "$GATE_SCRIPT" ]; then
  GATE_OUT=$(bash "$GATE_SCRIPT" 2>&1); GATE_RC=$?
  # 2026-12-27 (أمر main بعد رفض ضاع دليله): مخرج البوابة الكامل بيتحفظ على الديسك، مش في متغير شل.
  # رفض من غير دليل = ٤٤ دقيقة ران ضايعة. الملف بيتحفظ قبل أي exit.
  GATE_FULL="$(dirname "$LOG")/gate-full-$(date -u +%Y%m%dT%H%M%S).log"
  printf '%s\n' "$GATE_OUT" > "$GATE_FULL" 2>/dev/null || GATE_FULL="(فشل الحفظ)"
  echo "GATE_FULL_LOG $GATE_FULL rc=$GATE_RC"
  if [ "$GATE_RC" -ne 0 ]; then
    echo "DEPLOY_REFUSED_GATE_FAIL rc=$GATE_RC"
    echo "$GATE_OUT" | tail -20
    echo "GATE_FULL_LOG=$GATE_FULL — الدليل الكامل (كل الخطوات) هنا"
    echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_GATE_FAIL | base=$BASE" >> "$LOG"
    exit 1
  fi
  echo "GATE_RAN rc=0" >> "$SPAWNLOG"
else
  echo "DEPLOY_REFUSED_NO_GATE (مفيش scripts/predeploy-gate.sh)"
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_NO_GATE | base=$BASE" >> "$LOG"
  exit 1
fi
# 2026-12-23 (أمر-٢٣٤): الإثبات بيتولّد **من الران ده**. السكربت بينادي ops/test-gate.sh بنفسه؛
# ملف إثبات موجود قبل الران مرفوض: بيتأخد نسخة قبليه، بيتشال، وبعد الران لازم يكون أحدث من وقت البداية.
# 2026-12-23 (أمر-٢٤٥، موافقة محمد 230327450): البوابة بتشغّل التيستات من **نسخة** جوه
# domains/test.diziel.app بدل الشجرة الحية — نفس اللي predeploy-gate.sh بيعمله أصلاً.
# السبب: test/_harness.js:23 و envguard.js:16 و ops/tmpguard.js:57 بيرفضوا أي كود جوه شجرة برود،
# فـ٤٥ تيست كانوا بيفشلوا لسبب بيئة (مكان التشغيل) مش عيب كود.
# اللي **مش** بيتغيّر: نفس قايمة الملفات، نفس الميزانيات، نفس known-fails/timeout-class/env-unmeasurable،
# نفس شكل الإثبات وفحوصه (sha · head · العمر · self_sha256 · porcelain)، ونفس الرفض لو فشل أي تيست.
GATE_TESTROOT=/home/u203575446/domains/test.diziel.app
GATE_RUN="$GATE_TESTROOT/deploygate-$(date -u +%Y%m%dT%H%M%SZ)"
if ! rsync -a --exclude node_modules --exclude .git --exclude 'ops-data' "$TREE_ROOT/" "$GATE_RUN/" >/dev/null 2>&1 || [ ! -f "$GATE_RUN/ops/test-gate.sh" ]; then
  echo "DEPLOY_REFUSED_GATE_COPY_FAIL (مش قادر أعمل نسخة التيست: $GATE_RUN)"
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_GATE_COPY_FAIL | base=$BASE" >> "$LOG"
  exit 1
fi
[ -d "$TREE_ROOT/node_modules" ] && ln -sfn "$TREE_ROOT/node_modules" "$GATE_RUN/node_modules"
# 2026-12-23 (أمر-٢٤٨، موافقة main): النسخة بتتاخد بلا .git، وتيستات بتقرا git
# (cleanup-csrf: git log --all · health-sha: BUILD_SHA من git rev-parse) كانت بتفشل لسبب بيئة.
# بدل نسخ .git (3.1 جيجا): git init + alternates على objects الشجرة الحية + نفس الـrefs.
# مساحة إضافية صفر، والتاريخ كامل (log --all بيرجع نفس الكوميتات).
GATE_SHA_PRE="$(git -C "$TREE_ROOT" rev-parse HEAD)"
if git -C "$GATE_RUN" init -q 2>/dev/null \
   && { mkdir -p "$GATE_RUN/.git/objects/info"; echo "$TREE_ROOT/.git/objects" > "$GATE_RUN/.git/objects/info/alternates"; } \
   && git -C "$GATE_RUN" update-ref refs/heads/release "$GATE_SHA_PRE" 2>/dev/null \
   && git -C "$GATE_RUN" symbolic-ref HEAD refs/heads/release 2>/dev/null \
   && git -C "$GATE_RUN" read-tree HEAD 2>/dev/null; then
  cp -f "$TREE_ROOT/.git/packed-refs" "$GATE_RUN/.git/packed-refs" 2>/dev/null || true
  echo "GATE_GIT_ALTERNATES ok head=$(git -C "$GATE_RUN" rev-parse --short HEAD 2>/dev/null)"
else
  echo "GATE_GIT_ALTERNATES failed (التيستات اللي بتقرا git هتفشل بالاسم)"
fi
TEST_GATE="$GATE_RUN/ops/test-gate.sh"
# 2026-12-23 (أمر-٢٤٦، موافقة محمد 230410714): احتفاظ بنسخة واحدة.
# كل ران بيعمل نسخة ~1 جيجا، والسقف 102 جيجا والتحذير عند 80 — النسخ كانت بتاكل الكوتا.
# القاعدة: نسخة واحدة بس. نجاح ⇒ تتمسح. فشل ⇒ الأحدث تفضل للتشخيص والأقدم يتمسح.
gate_run_prune() {   # $1 = النسخة اللي تتساب (اختياري)
  local keep="${1:-}" d
  for d in "$GATE_TESTROOT"/deploygate-*; do
    [ -d "$d" ] || continue
    case "$d" in "$GATE_TESTROOT"/deploygate-*) ;; *) continue ;; esac
    [ -n "$keep" ] && [ "$d" = "$keep" ] && continue
    rm -rf "$d" 2>/dev/null || true
  done
}
# 2026-12-24 (أمر main): كان بينشئ نسخة جديدة (سطر ٨٤) وبعدها بينادي gate_run_prune **من غير وسيط**،
# فبيمسح النسخة الجديدة نفسها — والفحص اللي بعد كده بيرفض بـREFUSED_NO_TEST_GATE رغم إن ops/test-gate.sh موجود.
# الإصلاح: نمرّر النسخة الجديدة كـ«اللي تتساب» — القديمة تتمسح، والجديدة تعيش لحد ما الفحص يخلص.
# مفيش أي فحص اتشال ولا اتليّن.
gate_run_prune "$GATE_RUN"   # امسح أي نسخة قديمة، وسيب النسخة اللي لسه متعملة
# 2026-12-24 (أمر main): التنضيف بقى في الـtrap اللي فوق (ops/deploy-run-cleanup.sh) — بيشتغل في النجاح والفشل.
# gate_run_prune لسه بتشتغل هنا قبل الفحص عشان تمسح النسخ القديمة بدري؛ الـtrap بيمسح نسخة الران نفسه في الآخر.
# الكوميت اللي بيتقاس = الكوميت اللي هينشر (النسخة بلا .git)
export GATE_SHA="$(git -C "$TREE_ROOT" rev-parse HEAD)"
# نسخة قاعدة مصدر للتيستات اللي بتقرا DZ_SRC_DB — نسخة، مش القاعدة الحية
GATE_SRC="/tmp/dz-src-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$GATE_SRC"
if sqlite3 "file:/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db?mode=ro" ".backup $GATE_SRC/app.db" 2>/dev/null; then
  export DZ_SRC_DB="$GATE_SRC/app.db"
  echo "GATE_SRC_DB=$DZ_SRC_DB" >> "$SPAWNLOG"
else
  echo "GATE_SRC_DB=missing (التيستات اللي محتاجة قاعدة مصدر هتفشل بالاسم)" >> "$SPAWNLOG"
fi
PROOF=/home/u203575446/private-backups-diziel/.gate-pass.json
if [ ! -f "$TEST_GATE" ]; then
  echo "DEPLOY_REFUSED_NO_TEST_GATE (مفيش ops/test-gate.sh)"
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_NO_TEST_GATE | base=$BASE" >> "$LOG"
  exit 1
fi
[ -f "$PROOF" ] && cp -f "$PROOF" "$PROOF.prev" 2>/dev/null
rm -f "$PROOF"
PROOF_START=$(date +%s)
if ! TG_OUT=$(bash "$TEST_GATE" --no-removals 2>&1); then
  echo "DEPLOY_REFUSED_TEST_GATE_FAIL"
  echo "$TG_OUT" | tail -25
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_TEST_GATE_FAIL | base=$BASE" >> "$LOG"
  exit 1
fi
echo "$TG_OUT" | tail -6 >> "$SPAWNLOG"
if [ ! -f "$PROOF" ]; then
  echo "DEPLOY_REFUSED_NO_PROOF_FILE (الران خلص ومكتبش إثبات)"
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_NO_PROOF_FILE | base=$BASE" >> "$LOG"
  exit 1
fi
PROOF_MT=$(stat -c %Y "$PROOF" 2>/dev/null || echo 0)
if [ "$PROOF_MT" -lt "$PROOF_START" ]; then
  echo "DEPLOY_REFUSED_STALE_PROOF (الإثبات أقدم من الران: proof=$PROOF_MT start=$PROOF_START)"
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_STALE_PROOF | base=$BASE" >> "$LOG"
  exit 1
fi
if ! PROOF_OUT=$(bash "$PROOF_SCRIPT" verify "$(git rev-parse HEAD)" 6 "$TREE_ROOT" 2>&1); then
  echo "DEPLOY_REFUSED_NO_PROOF $PROOF_OUT"
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_NO_PROOF | base=$BASE" >> "$LOG"
  exit 1
fi
echo "$PROOF_OUT" >> "$SPAWNLOG"
# شجرة فيها تعديل غير محفوظ = اللي بيتقاس مش اللي هينشر. مفيش نشر.
DIRTY_NOW=$(git status --porcelain 2>/dev/null)
if [ -n "$DIRTY_NOW" ]; then
  echo "DEPLOY_REFUSED_DIRTY_TREE $(printf '%s' "$DIRTY_NOW" | head -3 | tr '\n' ' ')"
  echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$(git rev-parse --short HEAD) REFUSED_DIRTY_TREE | base=$BASE" >> "$LOG"
  exit 1
fi
TARGET=$(git rev-parse --short HEAD)
# 2026-12-20 (main): DEPLOY_OK لوحده مش دليل. لو آخر سطر مسجّل لنفس الكوميت ROLLED_BACK، النشرة مرفوضة
# حتى لو health=200 — ده اللي خلّى ce8a311 يتقال عليها منشورة وهي مرجوعة.
_prev=$(grep -F "commit=$TARGET " "$LOG" 2>/dev/null | tail -1)
case "$_prev" in *ROLLED_BACK*) if [ "${ALLOW_REDEPLOY:-0}" != "1" ]; then echo "DEPLOY_REFUSED_KNOWN_BAD commit=$TARGET (ROLLED_BACK سابق) — استخدم ALLOW_REDEPLOY=1 لو السبب اتصلح"; echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$TARGET REFUSED_KNOWN_BAD | base=$BASE" >> "$LOG"; exit 1; fi;; esac
echo "== $(date -u +%Y-%m-%dT%H:%M:%SZ) deploy base=$BASE target=$TARGET" >> "$SPAWNLOG"

# 2026-12-24 (قرار محمد): هدف الرجوع بالاسم — من الشجرة الجديدة بعد الcheckout، وإلا مفيش نشر
RB_OUT=$(bash "$(dirname "$0")/check-deploy-guards.sh" "$TREE" rollback 2>&1); RB_RC=$?
echo "$RB_OUT" >> "$SPAWNLOG"
if [ "$RB_RC" != "0" ]; then echo "$RB_OUT"; echo "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$TARGET REFUSED_NO_ROLLBACK_TARGET | base=$BASE" >> "$LOG"; exit 2; fi
ROLLBACK_SHA=$(printf '%s\n' "$RB_OUT" | sed -n 's/.*rollback_sha=//p' | head -1 | tr -d '[:space:]')
[ -n "$ROLLBACK_SHA" ] || { echo "DEPLOY_REFUSED_NO_ROLLBACK_TARGET — مفيش هدف رجوع مقروء"; exit 2; }
echo "rollback_sha=$ROLLBACK_SHA" >> "$SPAWNLOG"

fail_closed() {   # $1 = reason
  echo "FAIL_CLOSED reason=$1" >> "$SPAWNLOG"
  # 2026-12-24 (قرار محمد): الرجوع على الكوميت المسمّى. ولو الشجرة فيها تعديلات، ممنوع reset --hard — نرجّع من النسخة الكاملة.
  _TD=$(git status --porcelain 2>/dev/null)
  if [ -n "$_TD" ]; then
    echo "rollback=from_tree_backup dirty_lines=$(printf '%s' "$_TD" | wc -l) backup=$TREEBK" >> "$SPAWNLOG"
    if ! tar -xzf "$TREEBK" -C "$TREE" 2>>"$SPAWNLOG"; then echo "ROLLBACK_BACKUP_EXTRACT_FAILED backup=$TREEBK" >> "$SPAWNLOG"; exit 3; fi
  else
    git reset --hard "$ROLLBACK_SHA" >/dev/null 2>&1 || { echo "ROLLBACK_RESET_FAILED sha=$ROLLBACK_SHA" >> "$SPAWNLOG"; exit 3; }
  fi
  bash "$RST" dashboard >/dev/null 2>&1
  htguard
  C=000; for k in $(seq 1 "$WAIT"); do C=$(curl -s -o /dev/null -m 3 -w '%{http_code}' https://dashboard.diziel.app/api/health); [ "$C" = "200" ] && break; sleep 1; done
  # 2026-12-21 (أمر main · UJ-CI-01): تحقق حي بعد النشر — فشل = رجوع فوري لـBASE.
# قراءة بس (GET) على الحي؛ مفيش أي كتابة. الخروج ١ معناه فحص فشل باسمه.
if [ -f ops/verify-live.sh ]; then
  if bash ops/verify-live.sh https://dashboard.diziel.app >> "$SPAWNLOG" 2>&1; then
    echo "verify_live=OK" >> "$SPAWNLOG"
  else
    echo "verify_live=FAIL — رجوع لـ$BASE" >> "$SPAWNLOG"
    git reset --hard "$ROLLBACK_SHA" && bash "$RST" >> "$SPAWNLOG" 2>&1
    exit 1
  fi
fi
printf '%s\n' "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$TARGET ROLLED_BACK | base=$BASE rollback_sha=$ROLLBACK_SHA | what=رفعة فشلت واترجعت | reason=$1 | verify=health بعد الرجوع=$C" >> "$LOG"
  echo "DEPLOY_ROLLED_BACK target=$TARGET base=$BASE reason=$1 health_after=$C"
  [ "$C" = "200" ] && exit 0 || exit 3
}

# قراءة سطر البداية — وإن تعذّرت، فشل مقفول
BEFORE=$(wc -l < "$SLOG" 2>/dev/null) || fail_closed "startup_log_unreadable"
case "${BEFORE:-x}" in ''|*[!0-9]*) fail_closed "startup_log_unreadable";; esac

# نسخة قاعدة البيانات قبل الـrestart — لو فشلت، الرفع يتوقف (fail-closed)
DB=/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db
if ! DBBAK_OUT=$(bash "$TREE/ops/db-backup-preflight.sh" "$DB" 2>&1); then
  echo "db_backup: $DBBAK_OUT" >> "$SPAWNLOG"
  fail_closed "db_backup_failed"
fi
echo "db_backup: $DBBAK_OUT" >> "$SPAWNLOG"

if [ "${SKIP_RESTART:-0}" = "1" ]; then
  echo "restart=SKIPPED (no-op اختبار)" >> "$SPAWNLOG"; RC=0; OUT="skipped"
else
  OUT=$(bash "$RST" dashboard 2>&1); RC=$?
fi
echo "restart_rc=$RC out=$OUT" >> "$SPAWNLOG"

# انتظار سطر إقلاع جديد (pid جديد)
NEW=0; I=0
while [ "$I" -lt "$WAIT" ]; do
  NOW=$(wc -l < "$SLOG" 2>/dev/null || echo 0)
  if [ "${NOW:-0}" -gt "$BEFORE" ]; then NEW=1; break; fi
  I=$((I+1)); sleep 1
done
[ "$NEW" = "1" ] || fail_closed "no_new_pid"

C=000; for k in $(seq 1 "$WAIT"); do C=$(curl -s -o /dev/null -m 3 -w '%{http_code}' https://dashboard.diziel.app/api/health); [ "$C" = "200" ] && break; sleep 1; done
if [ "$C" != "200" ]; then fail_closed "health_$C"; fi
htguard
FULL=$(git rev-parse HEAD)
printf '%s\n' "$FULL" > "$HB/.deployed_sha.tmp" && chmod 644 "$HB/.deployed_sha.tmp" && mv -f "$HB/.deployed_sha.tmp" "$HB/.deployed_sha"
[ "$(cat "$HB/.deployed_sha" 2>/dev/null)" = "$FULL" ] || fail_closed "deployed_sha_write"
# بند DEPLOYED-COMMIT-NOT-WRITTEN (2026-12-25): حارس البصمات بيقرا `.deployed-commit` — والسكربت ده كان
# بيكتب `.deployed_sha` بس، فالحارس كان بيقرا ملف مش موجود ويعدّي في صمت. الاتنين بيتكتبوا ويتأكدوا.
printf '%s\n' "$FULL" > "$HB/.deployed-commit.tmp" && chmod 644 "$HB/.deployed-commit.tmp" && mv -f "$HB/.deployed-commit.tmp" "$HB/.deployed-commit"
[ "$(cat "$HB/.deployed-commit" 2>/dev/null)" = "$FULL" ] || fail_closed "deployed_commit_write"
# 2026-12-24 (قرار محمد صف ١٢١): الكوميت المنشور لازم يطابق اللي السيرفر الشغال بيقوله — مش متطابق أو مش مقاس = رجوع فوري لـBASE
bash "$TREE/ops/post-deploy-sha-gate.sh" "$FULL" || fail_closed "sha_mismatch"
printf '%s\n' "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=$TARGET | base=$BASE | what=نشر بالغلاف المحروس | verify=pid جديد بعد ${I}ث · health 200 · restart_rc=$RC · htaccess=644${HT_FIX:+ (اتصلحت من $HT_FIX)} | rollback=git reset --hard $BASE + restart" >> "$LOG"
# بند ١٣٢: سويب انحدار بعد كل نشر. بيشتغل على كود التيست بقاعدة تدريب؛ على البرود بيتخطى (SKIP) وبيتسجل.
# REGRESSION_BLOCK=1 => فشل السويب يرجّع النشر.
if [ -f ops/post-deploy-regression.sh ]; then bash ops/post-deploy-regression.sh || fail_closed "regression"; fi
if grep -F "commit=$TARGET " "$LOG" 2>/dev/null | tail -1 | grep -q ROLLED_BACK; then echo "DEPLOY_UNVERIFIED commit=$TARGET — آخر سطر ليه ROLLED_BACK"; exit 1; fi
# أمر-٣١٢: التقليم **مقفول** — مفيش تشغيل افتراضي. يتفتح بس لما محمد يكتب «موافق» في صف التقليم بإيده.
# ممنوع يمسح نسخة هدف الرجوع · وبعد نجاح النشر بس. الحدود دي مثبتة في test/prune-tree-backups.test.cjs
if [ "${PRUNE_TREE_BACKUPS:-0}" = "1" ]; then
  if ! PRUNE_OUT=$(TREEBK_DIR="${TREEBK_DIR:-/var/tmp/diziel-tree-backups}" bash "$(dirname "$0")/prune-tree-backups.sh" 2>&1); then
    echo "PRUNE_FAILED_AFTER_DEPLOY $(printf '%s' "$PRUNE_OUT" | head -3)" >> "$SPAWNLOG"
  else
    printf '%s\n' "$PRUNE_OUT" >> "$SPAWNLOG"
  fi
else
  echo "PRUNE_DISABLED — بانتظار موافقة محمد على أمر-٣١٢" >> "$SPAWNLOG"
fi
# SNAPSHOT-RETENTION (٢ يناير ٢٠٢٧): سياسة الاحتفاظ بنسخ النشر (١٤ يوم أو ١٥ نسخة، الأقدم الأول) كانت
# سكريبت لوحده في ops/ ومحدش بيناديه. بتشتغل بعد نجاح النشر بس، وبتمسح نسخة **لو كل ملف فيها موجود
# في تاريخ git على الريبو** (فالمسح قابل للاسترجاع)؛ اللي فيه أي ملف مش في git يفضل ويتطبع KEPT.
# SNAP_RETENTION=off يوقفها.
if [ "${SNAP_RETENTION:-on}" != "off" ]; then
  if ! SNAP_OUT=$(node "$(dirname "$0")/snapshot-retention.js" 2>&1); then
    echo "SNAP_RETENTION_FAILED $(printf '%s' "$SNAP_OUT" | head -3)" >> "$SPAWNLOG"
  else
    printf '%s\n' "$SNAP_OUT" >> "$SPAWNLOG"
  fi
fi
DEPLOY_DONE=1
echo "DEPLOY_OK commit=$TARGET order=$DEPLOY_ORDER new_pid_after=${I}s health=200"
