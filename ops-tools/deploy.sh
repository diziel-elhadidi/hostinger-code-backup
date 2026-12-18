#!/bin/bash
# 2026-12-14 (قرار محمد): مصدر واحد، مجلد واحد، مفيش نسخ.
# مجلد الموقع الشغال هو نفسه working tree للريبو (remote: bk). النشر = fetch + checkout <sha> + restart.
# بوابة: كل ملف .js اتغيّر يتفحص في /tmp من git قبل ما يلمس المجلد. فشل = مفيش لمس، مفيش restart.
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
# مؤشر النشر هو الملف hbuilds/.deployed_sha — مش git HEAD في الشجرة الحية.
# 2026-12-15 (main): الشجرة الحية عندها تاريخ جيت خاص بيها (فرع master) والملفات بتيجي
# بالزامن من الكوميت الهدف، فالـHEAD بيفضل عند كوميت قديم (e5abe49 وقت نشر b7a2c81).
# أي أداة بتسأل «إيه المنشور؟» تقرا .deployed_sha، وأي رجوع بيتعمل بأمر السكربت بالكوميت.
# للتأكد إن الملفات فعلاً مطابقة للكوميت: git -C "$LIVE" diff --quiet <sha> -- .
BASE=$HOME/domains/dashboard.diziel.app
HB=$BASE/hbuilds
LIVE=$(readlink -f "$HB/current")/nodejs
# 2026-12-18 (قرار main): مجلدات مخرجات البناء — النشر مابيبنيها، فممنوع يتمسح. كل نشر بيطبع القايمة كاملة،
# ولو واحد ناقص أو فاضي بعد النشر: PRESERVE_MISSING + خروج بخطأ. (السبب: canvaskit اتشال مع --delete والتطبيق ماقامش)
PRESERVE_DIRS="public/app public/partner-preview public/staff-preview node_modules ops-data"
BRANCH=snapshot-dashboard-20261214
NODE=/opt/alt/alt-nodejs22/root/bin/node
LOG=$HOME/private-backups-diziel/deploy.log
log() { echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"; }
# 2026-12-18: أول وسيط لو شكله sha يبقى الكوميت المطلوب — قبل كده كان الوسيط بيتجاهل تمامًا
# و"deploy.sh df66fe5" كان بينشر طرف فرع snapshot-dashboard-20261214 (main) بدل df66fe5.
ARG1=${1:-}
if [ -n "$ARG1" ] && [ "$ARG1" != "--force" ] && [[ "$ARG1" =~ ^[0-9a-f]{7,40}$ ]]; then
  DZ_TARGET=$ARG1; shift
fi
g() { git -C "$LIVE" "$@"; }

# 2026-12-15: قفل نشر مشترك — نشرين متزامنين على نفس الشجرة وقّعوا اللايف مرة. مفيش انتظار: اللي يلاقي القفل مشغول يخرج فورًا.
mkdir -p "$HOME/work"
exec 9>"$HOME/work/deploy.lock"
if ! flock -n 9; then log "DEPLOY_BUSY — نشر تاني شغال على نفس المجلد، مفيش انتظار"; echo "⚠ DEPLOY_BUSY" >&2; exit 4; fi

g fetch -q --prune bk "+refs/heads/$BRANCH:refs/remotes/bk/$BRANCH" || { log "GIT_FETCH_FAILED"; exit 1; }   # 2026-12-15: refspec صريح + prune — ref متقفل مايخليش النشر ينشر كوميت قديم
SELF=$(cd "$(dirname "$0")" && pwd)
if [ -n "${DZ_TARGET:-}" ]; then
  TARGET=$(g rev-parse "${DZ_TARGET}^{commit}") || { log "NO_TARGET_OVERRIDE $DZ_TARGET"; exit 1; }
  log "TARGET_OVERRIDE $DZ_TARGET"
else
  TARGET=$(g rev-parse "refs/remotes/bk/$BRANCH^{commit}") || { log "NO_TARGET"; exit 1; }
fi
SHORT=$(g rev-parse --short "$TARGET")
PREV=$(cat "$HB/.deployed_sha" 2>/dev/null || echo "")
# 2026-12-18 (قرار main): تأكيد الهوية قبل أي لمس — الـsha المطلوب لازم يطابق اللي هيتنشر، والاتنين بيتطبعوا كاملين.
REQ_FULL="${DZ_TARGET:-branch:$BRANCH}"
if [ -n "${DZ_TARGET:-}" ]; then
  RES_FULL=$(g rev-parse "${DZ_TARGET}^{commit}" 2>/dev/null || echo "")
  if [ "$RES_FULL" != "$TARGET" ]; then log "TARGET_MISMATCH requested=$REQ_FULL resolved=$TARGET"; exit 1; fi
fi
log "TARGET_ASSERT_OK requested=$REQ_FULL resolved=$TARGET"
log "START live=$LIVE target=$SHORT prev=${PREV:-none}"
log "PRESERVE_DIRS: $PRESERVE_DIRS"
# 2026-12-15 (قرار محمد): الشجرة الحية مطابقة للكوميت المطلوب = مفيش restart
if g diff --quiet "$TARGET" -- . 2>/dev/null; then
  echo "$TARGET" > "$HB/.deployed_sha"
  log "ALREADY_DEPLOYED $SHORT — الشجرة الحية مطابقة، مفيش restart"
  exit 3
fi
# 2026-12-15 (قرار محمد): النشر دفعات — مش أكتر من مرة كل ٣٠ دقيقة، إلا عطل لايف بـ--force + سبب
MIN_GAP=3600
FORCED=""; [ "${1:-}" = "--force" ] && FORCED="${2:-no-reason}"
LASTOK=$(grep -oE "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]+Z DEPLOY_OK" "$LOG" 2>/dev/null | tail -1 | awk "{print \$1}")
if [ -n "$LASTOK" ] && [ -z "$FORCED" ]; then
  LAST_E=$(date -u -d "$LASTOK" +%s 2>/dev/null || echo 0)
  GAP=$(( $(date -u +%s) - LAST_E ))
  if [ "$GAP" -lt "$MIN_GAP" ]; then
    log "DEPLOY_TOO_SOON last=$LASTOK gap=${GAP}s min=${MIN_GAP}s — لو ده عطل لايف: deploy.sh --force \"السبب\""
    echo "⚠ DEPLOY_TOO_SOON gap=${GAP}s" >&2; exit 5
  fi
elif [ -n "$FORCED" ]; then
  log "DEPLOY_FORCED reason=$FORCED"
fi
[ -n "$PREV" ] || { log "NO_BASELINE"; exit 2; }
[ "$PREV" = "$TARGET" ] && { log "NOTHING_NEW $SHORT"; exit 3; }

FILES=$(g diff --name-only "$PREV" "$TARGET")
[ -n "$FILES" ] || { log "NO_FILE_DIFF"; exit 3; }
log "FILES: $(echo $FILES | tr '\n' ' ')"

CHK=/tmp/dzchk-$$; rm -rf "$CHK"; mkdir -p "$CHK"; FAIL=0
for f in $FILES; do
  if ! g cat-file -e "$TARGET:$f" 2>/dev/null; then log "DELETED $f"; continue; fi   # 2026-12-15: الملفات المحذوفة في الكوميت مش خطأ
  case "$f" in *.js)
    mkdir -p "$CHK/$(dirname "$f")"
    if ! g show "$TARGET:$f" > "$CHK/$f" 2>/dev/null; then log "EXTRACT_FAIL $f"; rm -rf "$CHK"; exit 1; fi
    if ! $NODE --check "$CHK/$f" > "$CHK/err.txt" 2>&1; then log "SYNTAX_FAIL $f: $(head -2 "$CHK/err.txt" | tr '\n' ' ')"; FAIL=1; fi;;
  esac
done
[ "$FAIL" = 0 ] || { log "ABORT_SYNTAX — مفيش لمس للمجلد الشغال، مفيش restart"; rm -rf "$CHK"; exit 1; }
rm -rf "$CHK"; log "SYNTAX_OK"

# 2026-12-14: بوابة require — أي require('./x') في الملفات اللي هتنشر (وserver.js) لازم يكون موجود في نفس الكوميت.
REQFILES="server.js $(echo $FILES | tr '\n' ' ' | tr ' ' '\n' | grep -E '\.js$' | tr '\n' ' ')"
if ! $NODE "$HOME/private-backups-diziel/tools/require-gate.js" "$LIVE" "$TARGET" $REQFILES; then
  log "ABORT_REQUIRE_MISSING — مفيش لمس للمجلد الشغال، مفيش restart"; exit 1
fi
log "REQUIRE_OK"
# 2026-12-15: فحص ما-قبل-النشر على السطور الجديدة بس (قرار محمد). التعريف في ~/work/preflight.sh، والسطور من diff الكوميت.
if [ -x "$HOME/private-backups-diziel/tools/preflight-newlines.sh" ]; then
  PF_OUT=$(bash "$HOME/private-backups-diziel/tools/preflight-newlines.sh" "$PREV" "$TARGET" 2>&1); PF_RC=$?
  if [ "$PF_RC" -ne 0 ]; then
    log "PREFLIGHT_FAIL $SHORT — كومنت في آخر سطر كود في سطور جديدة من الكوميت $TARGET:"
    printf "%s\n" "$PF_OUT" | while IFS= read -r l; do [ -n "$l" ] && log "  $l"; done
    log "ABORT_PREFLIGHT — مفيش لمس للمجلد الشغال، مفيش restart"
    exit 1
  fi
  log "PREFLIGHT_OK"
else
  log "PREFLIGHT_SKIPPED — $HOME/private-backups-diziel/tools/preflight-newlines.sh مش موجود"
fi

# 2026-12-18 (قرار main): بوابة السكربتات لمرة واحدة — تتشغّل على الكوميت الهدف من /tmp قبل أي لمس للمجلد الحقيقي.
OG=/tmp/dzoneoff-$$; rm -rf "$OG"; mkdir -p "$OG"
if g archive "$TARGET" 2>/dev/null | tar -x -C "$OG" 2>/dev/null && [ -f "$OG/ops/oneoff-guard.js" ]; then
  OG_OUT=$($NODE "$OG/ops/oneoff-guard.js" 2>&1); OG_RC=$?
  printf "%s\n" "$OG_OUT" | while IFS= read -r l; do [ -n "$l" ] && log "  $l"; done
  if [ "$OG_RC" -ne 0 ]; then log "ABORT_ONEOFF — سكربتات لمرة واحدة في جذر الكوميت $SHORT"; rm -rf "$OG"; exit 1; fi
  log "ONEOFF_OK"
else
  log "ONEOFF_SKIPPED — مفيش ops/oneoff-guard.js في $SHORT"
fi
rm -rf "$OG"

# 2026-12-15 (قرار محمد): وقف العامل قبل الـcheckout — مفيش طلب يتخدم على شجرة نص-مكتوبة (15 MODULE_NOT_FOUND)
STOPPAT="lsnode:.*dashboard.diziel.app"
for p in $(ps -eo pid,args | grep "$STOPPAT" | grep -v grep | awk '{print $1}'); do kill -TERM "$p" 2>/dev/null || true; done
log "WORKER_STOPPED"
g checkout -f "$TARGET" -- . || { log "CHECKOUT_FAILED"; exit 1; }
# 2026-12-15: تأكيد وجود كل require على القرص بعد الـcheckout (البوابة القديمة كانت بتتأكد في الكوميت بس)
# 2026-12-18: البوابة القديمة كانت بتحسب require('./x') بالنسبة لجذر الشجرة بدل مجلد الملف،
# وكانت بتحسب الكلام اللي جوه الكومنتات — طلّعت test/_harness و test/_portal1217 و ./x غلط.
DISKF="server.js"
for f in $(echo $FILES | tr ' ' '\n' | grep -E '\.js$'); do g cat-file -e "$TARGET:$f" 2>/dev/null && DISKF="$DISKF $f"; done
DRQ=$($NODE "$SELF/disk-require-check.js" "$LIVE" $DISKF 2>&1); DRQ_RC=$?
printf '%s\n' "$DRQ" | while IFS= read -r l; do [ -n "$l" ] && log "$l"; done
if [ "$DRQ_RC" -ne 0 ]; then
  log "ABORT_DISK_REQUIRE — رجوع قبل أي restart"
  g checkout -f "$PREV" -- . || log "ROLLBACK_CHECKOUT_FAILED"
  bash "$HOME/private-backups-diziel/tools/restart-verified.sh" dashboard --force "rollback after disk-require abort" >/dev/null 2>&1 || log "RESTORE_RESTART_FAILED"
  exit 1
fi
log "DISK_REQUIRE_OK"
# 2026-12-18 (قرار main): الملفات اللي كانت في الكوميت القديم ومش في الهدف — checkout -f مابيمسحهاش،
# فبتفضل على القرص للأبد. بننقلها لمجلد نسخ بطابع زمني (مش حذف) وبنكتب أسماءها وعددها في اللوج.
RB=$HOME/private-backups-diziel/removed-files
REMOVED_N=0
if [ -n "${PREV:-}" ] && g cat-file -e "$PREV^{commit}" 2>/dev/null; then
  for f in $(g diff --name-only --diff-filter=D "$PREV" "$TARGET" 2>/dev/null); do
    if [ -e "$LIVE/$f" ]; then
      mkdir -p "$RB/$SHORT/$(dirname "$f")"
      mv "$LIVE/$f" "$RB/$SHORT/$f" && REMOVED_N=$((REMOVED_N+1)) && log "REMOVED_ARCHIVED $f"
    fi
  done
fi
log "REMOVED_COUNT $REMOVED_N ($RB/$SHORT)"

# 2026-12-14: أرشفة سجلات التشغيل قبل أي restart (كانت بتتمسح لأنها كانت متتبعة في git)
ARCH="$BASE/logs/deploy-archive"; mkdir -p "$ARCH"
for lf in console.log stderr.log; do
  [ -f "$LIVE/$lf" ] && cp -f "$LIVE/$lf" "$ARCH/${SHORT}-${lf%.log}-$(date -u +%H%M%S).log" 2>/dev/null || true
done
log "LOGS_ARCHIVED $ARCH"
RARGS=()
if [ -n "$FORCED" ]; then RARGS=(--force "deploy $SHORT — $FORCED"); fi
if bash "$HOME/private-backups-diziel/tools/restart-verified.sh" dashboard "${RARGS[@]+"${RARGS[@]}"}"; then
  # 2026-12-15: التحقق الثلاثي — DEPLOY_OK لوحده مش دليل: الـsha على القرص، والـref، ومحتوى كل ملف اتغيّر
  VOK=1
  [ "${PREV:-}" != "" ] || true
  if [ -z "${DZ_TARGET:-}" ]; then
    [ "$(g rev-parse "refs/remotes/bk/$BRANCH" 2>/dev/null)" = "$TARGET" ] || { log "VERIFY_FAIL branch_ref"; VOK=0; }
  fi
  for f in $FILES; do
    g cat-file -e "$TARGET:$f" 2>/dev/null || continue
    A=$(g show "$TARGET:$f" 2>/dev/null | md5sum | cut -d" " -f1)
    B=$(md5sum "$LIVE/$f" 2>/dev/null | cut -d" " -f1)
    if [ -z "$A" ] || [ "$A" != "$B" ]; then log "VERIFY_FAIL file:$f"; VOK=0; fi
  done
  # 2026-12-15: فحص الشجرة كلها — أي ملف اتعدّل على السيرفر بإيد من غير الريبو بيبان هنا
  DRIFT=$(g diff --stat "$TARGET" -- . | tail -1)
  if [ -n "$DRIFT" ]; then log "VERIFY_FAIL tree_drift: $DRIFT"; VOK=0; fi
  # 2026-12-18 (قرار محمد): الختم اللي بيكدب أسوأ من مفيش ختم — .deployed_sha بيتكتب بس لو الشجرة مطابقة،
  # ولو فيه أي انزياح بيكتب DRIFT ويطلع بخطأ بدل ما يعلن نجاح.
  if [ "$VOK" = 1 ]; then
    echo "$TARGET" > "$HB/.deployed_sha"
    [ "$(cat "$HB/.deployed_sha" 2>/dev/null)" = "$TARGET" ] || { log "VERIFY_FAIL deployed_sha_write"; VOK=0; }
  fi
  if [ "$VOK" = 1 ]; then
    PMISS=""
    for pd in $PRESERVE_DIRS; do
      if [ ! -d "$LIVE/$pd" ] || [ -z "$(ls -A "$LIVE/$pd" 2>/dev/null)" ]; then PMISS="$PMISS $pd"; fi
    done
    if [ -n "$PMISS" ]; then log "PRESERVE_MISSING$PMISS — مجلدات مخرجات البناء ضاعت (مستثناة بشكل مقصود من الكوميت)"; echo "⚠ PRESERVE_MISSING$PMISS" >&2; exit 1; fi
    log "PRESERVE_OK ($PRESERVE_DIRS)"
    log "DEPLOY_OK $SHORT"
  else
    log "DRIFT $SHORT — الشجرة مش مطابقة للكوميت ($DRIFT) — .deployed_sha مكتوبش"
    echo "⚠ DRIFT: $SHORT مش مطابق للقرص" >&2
    exit 1
  fi
else
  log "RESTART_FAILED — رجوع"; bash "$HOME/private-backups-diziel/tools/rollback.sh"; exit 1
fi

# 2026-12-15: main لازم يفضل مرآة لفرع النشر — fast-forward تلقائي، مفيش force ولا rebase
if [ -n "${DZ_TARGET:-}" ]; then
  log "MAIN_FF_SKIPPED — نشر كوميت محدد، مش فرع النشر"
else
g fetch -q bk main >/dev/null 2>&1 || true
MAIN_SHA=$(g rev-parse "refs/remotes/bk/main" 2>/dev/null || echo "")
if [ -z "$MAIN_SHA" ]; then
  log "MAIN_MISSING ⚠ مفيش bk/main — الريبو مش مرآة لللايف"; echo "⚠ MAIN_MISSING" >&2
elif [ "$MAIN_SHA" = "$TARGET" ]; then
  log "MAIN_IN_SYNC $SHORT"
elif g merge-base --is-ancestor "$MAIN_SHA" "$TARGET" 2>/dev/null; then
  if g push -q bk "$TARGET:refs/heads/main" >>"$LOG" 2>&1; then
    log "MAIN_FF_OK ${MAIN_SHA:0:7} -> $SHORT"
  else
    # 2026-12-15: سباق على الـref (وكيل تاني بيدفع main في نفس اللحظة) — إعادة fetch ومحاولة واحدة كمان
    g fetch -q bk main >/dev/null 2>&1 || true
    MAIN_SHA2=$(g rev-parse "refs/remotes/bk/main" 2>/dev/null || echo "")
    if [ -n "$MAIN_SHA2" ] && g merge-base --is-ancestor "$MAIN_SHA2" "$TARGET" 2>/dev/null && g push -q bk "$TARGET:refs/heads/main" >>"$LOG" 2>&1; then
      log "MAIN_FF_OK ${MAIN_SHA2:0:7} -> $SHORT (retry)"
    else
      log "MAIN_FF_FAIL ⚠ main=${MAIN_SHA:0:7} target=$SHORT"; echo "⚠ MAIN_FF_FAIL: main=${MAIN_SHA:0:7} target=$SHORT" >&2
    fi
  fi
else
  log "MAIN_BEHIND ⚠ main=${MAIN_SHA:0:7} target=$SHORT — main فيه كوميتات مش في فرع النشر (تعارض). مفيش push."
  echo "⚠ MAIN_BEHIND: main=${MAIN_SHA:0:7} target=$SHORT — تعارض، محتاج قرار" >&2
fi
fi
