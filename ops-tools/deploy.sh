#!/bin/bash
# 2026-12-14 (قرار محمد): مصدر واحد، مجلد واحد، مفيش نسخ.
# مجلد الموقع الشغال هو نفسه working tree للريبو (remote: bk). النشر = fetch + checkout <sha> + restart.
# بوابة: كل ملف .js اتغيّر يتفحص في /tmp من git قبل ما يلمس المجلد. فشل = مفيش لمس، مفيش restart.
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
BASE=$HOME/domains/dashboard.diziel.app
HB=$BASE/hbuilds
LIVE=$(readlink -f "$HB/current")/nodejs
# DEF-170 (2 Jan 2027, main order on Mohamed's go): the old default was prod-live-20261217 —
#   any run without DZ_BRANCH rolled prod back 7 days. Default is now release, and the script
#   refuses to run at all when DZ_BRANCH is not set explicitly (fail loud, never roll back silently).
BR="${DZ_BRANCH:-release}"
if [ -z "${DZ_BRANCH:-}" ]; then
  echo "DEPLOY_REFUSED — DZ_BRANCH is not set. Pass the branch explicitly, e.g. DZ_BRANCH=release bash ops-tools/deploy.sh" >&2
  exit 11
fi
# ٣١ ديسمبر ٢٠٢٦ (WEB-DEPLOY-MANUAL): DZ_BRANCH بيتحكم في الفرع من غير تعديل السكربت —
# والافتراضي **ماتغيّرش** (prod-live-20261217) لأن تغييره بيغيّر اللي بيتنشر على برود = قرار محمد.
BRANCH="$BR"   # 2026-12-17 (قرار main): فرع النشر = اللي بيطابق اللايف، مش snapshot القديم
NODE=/opt/alt/alt-nodejs22/root/bin/node
LOG=$HOME/private-backups-diziel/deploy.log
log() { echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"; }
g() { git -C "$LIVE" "$@"; }

# 2026-12-15: قفل نشر مشترك — نشرين متزامنين على نفس الشجرة وقّعوا اللايف مرة. مفيش انتظار: اللي يلاقي القفل مشغول يخرج فورًا.
mkdir -p "$HOME/work"
exec 9>"$HOME/work/deploy.lock"
if ! flock -n 9; then log "DEPLOY_BUSY — نشر تاني شغال على نفس المجلد، مفيش انتظار"; echo "⚠ DEPLOY_BUSY" >&2; exit 4; fi

g fetch -q --prune bk "+refs/heads/$BRANCH:refs/remotes/bk/$BRANCH" || { log "GIT_FETCH_FAILED"; exit 1; }   # 2026-12-15: refspec صريح + prune — ref متقفل مايخليش النشر ينشر كوميت قديم
TARGET=$(g rev-parse "refs/remotes/bk/$BRANCH^{commit}") || { log "NO_TARGET"; exit 1; }

# ٣١ ديسمبر ٢٠٢٦ (WEB-DEPLOY-MANUAL): المكان الواحد اللي بيكتب مؤشر النشر. قبل كده كان في كتابتين
# مباشرتين لـ.deployed_sha، و`.deployed-commit` مكانش بيتكتب خالص — وحارس البصمات بيقراه، فكان
# بيقرا ملف مش موجود ويعدّي في صمت. الدالة بتكتب الاتنين ذرّيًا (tmp + mv).
mark_deployed() {
  local sha="$1" hb="$2"
  [ -n "$sha" ] || { log "MARK_DEPLOYED_NO_SHA"; return 1; }
  printf '%s\n' "$sha" > "$hb/.deployed_sha.tmp" && chmod 644 "$hb/.deployed_sha.tmp" && mv -f "$hb/.deployed_sha.tmp" "$hb/.deployed_sha" || return 1
  printf '%s\n' "$sha" > "$hb/.deployed-commit.tmp" && chmod 644 "$hb/.deployed-commit.tmp" && mv -f "$hb/.deployed-commit.tmp" "$hb/.deployed-commit" || return 1
  [ "$(cat "$hb/.deployed_sha" 2>/dev/null)" = "$sha" ] && [ "$(cat "$hb/.deployed-commit" 2>/dev/null)" = "$sha" ] || { log "VERIFY_FAIL mark_deployed"; return 1; }
  return 0
}

SHORT=$(g rev-parse --short "$TARGET")
PREV=$(cat "$HB/.deployed_sha" 2>/dev/null || echo "")
log "START live=$LIVE target=$SHORT prev=${PREV:-none}"
# 2026-12-15 (قرار محمد): الشجرة الحية مطابقة للكوميت المطلوب = مفيش restart
if g diff --quiet "$TARGET" -- . 2>/dev/null; then
  mark_deployed "$TARGET" "$HB" || { log "MARK_FAILED already_deployed"; exit 1; }
  log "ALREADY_DEPLOYED $SHORT — الشجرة الحية مطابقة، مفيش restart"
  exit 3
fi
# 2026-12-15 (قرار محمد): النشر دفعات — مش أكتر من مرة كل ٣٠ دقيقة، إلا عطل لايف بـ--force + سبب
MIN_GAP=3600
FORCED=""; [ "${1:-}" = "--force" ] && FORCED="${2:-no-reason}"
CHECK_ONLY=0; for a in "$@"; do [ "$a" = "--check" ] && CHECK_ONLY=1; done   # 2026-12-17: فحص من غير نشر
LASTOK=$(grep -oE "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]+Z DEPLOY_OK" "$LOG" 2>/dev/null | tail -1 | awk "{print \$1}")
if [ "$CHECK_ONLY" = 0 ] && [ -n "$LASTOK" ] && [ -z "$FORCED" ]; then   # --check مش بيتأثر بفاصل الساعة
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

# 2026-12-25 (أمر محمد ٢٥٢٠٥٩٢٣٣): بوابة النصوص — CONTRACT-NO-CAP-WORD على الكوميت اللي هينشر نفسه. فشل = مفيش نشر ومفيش لمس للشجرة.
GATERUN=/tmp/dzgate-run-$$.js
if g show "$TARGET:tools/gate-tests.js" > "$GATERUN" 2>/dev/null; then
  GATE_OUT=$($NODE "$GATERUN" "$TARGET" "$LIVE" 2>&1); GATE_RC=$?
  rm -f "$GATERUN"
  if [ "$GATE_RC" -ne 0 ]; then
    printf '%s\n' "$GATE_OUT" | while IFS= read -r gl; do [ -n "$gl" ] && log "  $gl"; done
    log "ABORT_GATE_TEXTS — صيغة حد للمسؤولية في الكوميت $SHORT · مفيش لمس للمجلد الشغال، مفيش restart"
    exit 1
  fi
  log "GATE_TEXTS_OK $(printf '%s' "$GATE_OUT" | tail -1)"
else
  rm -f "$GATERUN"; log "GATE_TEXTS_SKIPPED — الكوميت $SHORT مش فيه tools/gate-tests.js"
fi

# 2026-12-15 (قرار محمد): وقف العامل قبل الـcheckout — مفيش طلب يتخدم على شجرة نص-مكتوبة (15 MODULE_NOT_FOUND)
if [ "$CHECK_ONLY" = 1 ]; then log "CHECK_OK would_deploy $SHORT prev=$PREV files=$(echo $FILES | tr "\n" " ")"; echo "CHECK_OK $SHORT"; exit 0; fi
# 2026-12-25 (قرار main): فحص فاصل إعادة التشغيل قبل وقف العامل.
LAST_R=$(grep -oE "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]+Z" "$HOME/private-backups-diziel/restart.log" 2>/dev/null | tail -1)
if [ -n "$LAST_R" ] && [ -z "$FORCED" ]; then
  LR=$(date -u -d "$LAST_R" +%s 2>/dev/null || echo 0); GAPR=$(( $(date -u +%s) - LR ))
  if [ "$GAPR" -lt 600 ]; then log "RESTART_GAP_EARLY last=$LAST_R gap=${GAPR}s — مفيش وقف للعامل ومفيش نشر"; echo "RESTART_GAP_EARLY gap=${GAPR}s" >&2; exit 6; fi
fi
STOPPAT="lsnode:.*dashboard.diziel.app"
for p in $(ps -eo pid,args | grep "$STOPPAT" | grep -v grep | awk '{print $1}'); do kill -TERM "$p" 2>/dev/null || true; done
log "WORKER_STOPPED"
# ٢٦ ديسمبر ٢٠٢٦ (قرار محمد 263318277): reset --hard بدل checkout -f -- . — الشجرة مطابقة للكوميت بالبايت،
# وملفات غير متتبَّعة مابتتمسحش: reset --hard مابيشيلش untracked.
g reset --hard "$TARGET" || { log "CHECKOUT_FAILED"; exit 1; }
# 2026-12-15: تأكيد وجود كل require على القرص بعد الـcheckout (البوابة القديمة كانت بتتأكد في الكوميت بس)
DISKMISS=0
for f in server.js $(echo $FILES | tr ' ' '\n' | grep -E '\.js$'); do
  case "$f" in test/*|tools/*) log "REQUIRE_GATE_SKIP $f (تيست/أداة)"; continue;; esac
  [ -f "$LIVE/$f" ] || { log "DISK_FILE_MISSING $f"; DISKMISS=1; continue; }
  D=$(dirname "$f"); [ "$D" = "." ] && D=""
# >>> strip-comments >>>
strip_comments() { awk 'BEGIN{inb=0} { line=$0; if(inb){ if(match(line,/\*\//)){ line=substr(line,RSTART+RLENGTH); inb=0 } else next } while(match(line,/\/\*/)){ pre=substr(line,1,RSTART-1); rest=substr(line,RSTART+RLENGTH); if(match(rest,/\*\//)){ line=pre substr(rest,RSTART+RLENGTH) } else { line=pre; inb=1; break } } sub(/\/\/.*/,"",line); print line }' "$1"; }
# <<< strip-comments <<<
  for m in $(strip_comments "$LIVE/$f" | grep -oE "require\(['\"'\"'\"']\./[^'\"'\"'\"]+['\"'\"'\"']\)" 2>/dev/null | sed -E "s/require\(['\"'\"'\"']\.\///; s/['\"'\"'\"']\)//"); do
    base="${D:+$D/}$m"
    if [ ! -e "$LIVE/$base" ] && [ ! -e "$LIVE/$base.js" ] && [ ! -e "$LIVE/$base/index.js" ] && [ ! -e "$LIVE/$base.json" ]; then
      if g cat-file -e "$TARGET:$base.js" 2>/dev/null || g cat-file -e "$TARGET:$base/index.js" 2>/dev/null || g cat-file -e "$TARGET:$base" 2>/dev/null; then
        log "REQUIRE_IN_COMMIT_ONLY $f -> ./$m"
      else
        log "DISK_REQUIRE_MISSING $f -> ./$m"; DISKMISS=1
      fi
    fi
  done
done
if [ "$DISKMISS" = 1 ]; then
  log "ABORT_DISK_REQUIRE — رجوع قبل أي restart"
  g reset --hard "$PREV" || log "ROLLBACK_CHECKOUT_FAILED"
  bash "$HOME/private-backups-diziel/tools/restart-verified.sh" dashboard --force "استرجاع بعد فشل فحص الملفات على القرص" >/dev/null 2>&1 || log "RESTORE_RESTART_FAILED"
  exit 1
fi
log "DISK_REQUIRE_OK"
# 2026-12-14: أرشفة سجلات التشغيل قبل أي restart (كانت بتتمسح لأنها كانت متتبعة في git)
ARCH="$BASE/logs/deploy-archive"; mkdir -p "$ARCH"
for lf in console.log stderr.log; do
  [ -f "$LIVE/$lf" ] && cp -f "$LIVE/$lf" "$ARCH/${SHORT}-${lf%.log}-$(date -u +%H%M%S).log" 2>/dev/null || true
done
log "LOGS_ARCHIVED $ARCH"
if bash "$HOME/private-backups-diziel/tools/restart-verified.sh" dashboard ${FORCED:+--force "$FORCED"}; then
  mark_deployed "$TARGET" "$HB" || { log "MARK_FAILED after_restart"; exit 1; }
  # 2026-12-15: التحقق الثلاثي — DEPLOY_OK لوحده مش دليل: الـsha على القرص، والـref، ومحتوى كل ملف اتغيّر
  VOK=1
  [ "$(cat "$HB/.deployed_sha" 2>/dev/null)" = "$TARGET" ] || { log "VERIFY_FAIL deployed_sha"; VOK=0; }
  # ٣١ ديسمبر ٢٠٢٦ (WEB-DEPLOY-MANUAL): حارس البصمات بيقرا .deployed-commit — التحقق لازم يفحصه هو كمان
  [ "$(cat "$HB/.deployed-commit" 2>/dev/null)" = "$TARGET" ] || { log "VERIFY_FAIL deployed_commit"; VOK=0; }
  [ "$(g rev-parse "refs/remotes/bk/$BRANCH" 2>/dev/null)" = "$TARGET" ] || { log "VERIFY_FAIL branch_ref"; VOK=0; }
  for f in $FILES; do
    g cat-file -e "$TARGET:$f" 2>/dev/null || continue
    A=$(g show "$TARGET:$f" 2>/dev/null | md5sum | cut -d" " -f1)
    B=$(md5sum "$LIVE/$f" 2>/dev/null | cut -d" " -f1)
    if [ -z "$A" ] || [ "$A" != "$B" ]; then log "VERIFY_FAIL file:$f"; VOK=0; fi
  done
  # 2026-12-15: فحص الشجرة كلها — أي ملف اتعدّل على السيرفر بإيد من غير الريبو بيبان هنا
  RUNTIME_RE="^(\.dz-security/|tmp/|ops-data/|logs/|\.deployed_sha$|restart\.txt$|.*\.log$|.*\.db(-wal|-shm)?$)"
  DRIFT_ALL=$(g diff --name-only "$TARGET" -- .)
  DRIFT=$(echo "$DRIFT_ALL" | grep -vE "$RUNTIME_RE" | grep -c . || true)
  DRIFT_RT=$(echo "$DRIFT_ALL" | grep -E "$RUNTIME_RE" | grep -c . || true)
  [ "${DRIFT_RT:-0}" -gt 0 ] && log "VERIFY_WARN runtime_files_changed=$DRIFT_RT (متوقع — ملفات تشغيل، مش فشل)"
  if [ "${DRIFT:-0}" -gt 0 ]; then DRIFT_TXT=$(echo "$DRIFT_ALL" | grep -vE "$RUNTIME_RE" | sed "s#^#$LIVE/#" | tr "\n" " "); fi
  [ "${DRIFT:-0}" -eq 0 ] && log "VERIFY_OK — الشجرة مطابقة للكوميت"
  if [ "${DRIFT:-0}" -gt 0 ]; then log "VERIFY_FAIL tree_drift: ${DRIFT} ملف — ${DRIFT_TXT}"; VOK=0; fi
  if [ "$VOK" = 1 ]; then log "DEPLOY_OK $SHORT"; else log "DEPLOY_FAIL $SHORT — الملفات مش مطابقة للكوميت"; echo "⚠ DEPLOY_FAIL" >&2; fi
# 2026-12-25 (أمر محمد ٢٥٢١٣٢٨٧٧): فحص حي بعد النشر — نصوص المستندات المخزّنة في الداتابيز لازم تكون بلا أي سقف مسؤولية.
if [ -f "$LIVE/tools/live-no-cap.js" ]; then
  LC_OUT=$($NODE "$LIVE/tools/live-no-cap.js" "$BASE/ops-data/app.db" 2>&1); LC_RC=$?
  if [ "$LC_RC" -ne 0 ]; then
    printf '%s\n' "$LC_OUT" | while IFS= read -r ll; do [ -n "$ll" ] && log "  $ll"; done
    log "LIVE_NO_CAP_HITS — نصوص المستندات على برود فيها صيغة سقف مسؤولية (النشر تم · محتاج تصحيح الإعداد)"
  else
    log "LIVE_NO_CAP_OK"
  fi
fi
else
  log "RESTART_FAILED — رجوع"; bash "$HOME/private-backups-diziel/tools/rollback.sh"; exit 1
fi

# ٢٦ ديسمبر ٢٠٢٦ (قرار محمد 263318277): دفع main بيتأخر لحد ما التحقق يعدّي (VOK=1).
if [ "${VOK:-0}" != 1 ]; then
  log "MAIN_FF_DEFERRED — التحقق فشل (VOK=${VOK:-0})، مفيش دفع لـmain"
else
# 2026-12-15: main لازم يفضل مرآة لفرع النشر — fast-forward تلقائي، مفيش force ولا rebase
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
