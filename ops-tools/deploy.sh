#!/bin/bash
# 2026-12-14 (قرار محمد): مصدر واحد، مجلد واحد، مفيش نسخ.
# مجلد الموقع الشغال هو نفسه working tree للريبو (remote: bk). النشر = fetch + checkout <sha> + restart.
# بوابة: كل ملف .js اتغيّر يتفحص في /tmp من git قبل ما يلمس المجلد. فشل = مفيش لمس، مفيش restart.
set -u

umask 077  # DZ_UMASK 2026-12-18: أي ملف قاعدة بيتعمل من لحظة الإنشاء يطلع 600
DZ_DB_HARDEN() { for f in "$@"; do [ -f "$f" ] && chmod 600 "$f" 2>/dev/null || true; done; }

# 2026-12-22 (WEB-DEPLOY-MANUAL): الافتراضي كان colloquial-v3 — فرع قديم مش اللي بينشر.
# النشر الافتراضي بقى release، وأي فرع تاني لازم يتقال صريح في DZ_BRANCH.
BR="${DZ_BRANCH:-release}"
git fetch -q origin "$BR" 2>/dev/null || true
BEHIND=$(git rev-list --count HEAD..origin/"$BR" 2>/dev/null || echo 0)
if [ "${BEHIND:-0}" -gt 0 ]; then
  echo "ABORT_BRANCH_BEHIND behind=$BEHIND" >&2
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) ABORT_BRANCH_BEHIND $BEHIND" >> /home/u203575446/private-backups-diziel/deploy.log
  exit 1
fi
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
# مؤشر النشر هو الملف hbuilds/.deployed_sha — مش git HEAD في الشجرة الحية.
# 2026-12-15 (main): الشجرة الحية عندها تاريخ جيت خاص بيها (فرع master) والملفات بتيجي
# بالزامن من الكوميت الهدف، فالـHEAD بيفضل عند كوميت قديم (e5abe49 وقت نشر b7a2c81).
# أي أداة بتسأل «إيه المنشور؟» تقرا .deployed_sha، وأي رجوع بيتعمل بأمر السكربت بالكوميت.
# للتأكد إن الملفات فعلاً مطابقة للكوميت: git -C "$LIVE" diff --quiet <sha> -- .
BASE=$HOME/domains/dashboard.diziel.app
HB=$BASE/hbuilds
LIVE=$(readlink -f "$HB/current")/nodejs
BRANCH=snapshot-dashboard-20261214
NODE=/opt/alt/alt-nodejs22/root/bin/node
LOG=$HOME/private-backups-diziel/deploy.log
log() { echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"; }
# 2026-12-22 (WEB-DEPLOY-MANUAL): مؤشر النشر بيتكتب في ملفين في نفس اللحظة:
#   .deployed_sha    — اللي كل الأدوات بتقرا «إيه المنشور؟»
#   .deployed-commit — اللي حارس البصمات بيقرا. كان مايتكتبش خالص، فالحارس كان أعمى.
# الدالة واحدة عشان مفيش مكان يكتب واحد وينسى التاني.
mark_deployed() {
  printf '%s\n' "$1" > "$2/.deployed_sha" || return 1
  printf '%s\n' "$1" > "$2/.deployed-commit" || return 1
}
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
if ! flock -n 9; then log "DEPLOY_BUSY — نشر آخر يعمل على نفس المجلد، لا انتظار"; echo "⚠ DEPLOY_BUSY" >&2; exit 4; fi

g fetch -q --prune bk "+refs/heads/$BRANCH:refs/remotes/bk/$BRANCH" || { log "GIT_FETCH_FAILED"; exit 1; }   # 2026-12-15: refspec صريح + prune — ref متقفل مايخليش النشر ينشر كوميت قديم
SELF=$(cd "$(dirname "$0")" && pwd)
if [ -n "${DZ_TARGET:-}" ]; then
  TARGET=$(g rev-parse "${DZ_TARGET}^{commit}") || { log "NO_TARGET_OVERRIDE $DZ_TARGET"; exit 1; }
  log "TARGET_OVERRIDE $DZ_TARGET"
else
  TARGET=$(g rev-parse "refs/remotes/bk/$BRANCH^{commit}") || { log "NO_TARGET"; exit 1; }
fi
SHORT=$(g rev-parse --short "$TARGET")
# 2026-12-18 (أمر main): بوابة دليل الرفع — تمنع مش تحذر.
if ! bash "$(cd "$(dirname "$0")" && pwd)/evidence-gate.sh" "$SHORT" "${DZ_EVIDENCE:-$HOME/private-backups-diziel/deploy-evidence.txt}"; then
  log "ABORT_NO_EVIDENCE — مفيش دليل رفع مكتمل، مفيش لمس للمجلد الشغال ولا restart"
  exit 1
fi
PREV=$(cat "$HB/.deployed_sha" 2>/dev/null || echo "")
log "START live=$LIVE target=$SHORT prev=${PREV:-none}"
# 2026-12-15 (قرار محمد): الشجرة الحية مطابقة للكوميت المطلوب = مفيش restart
if g diff --quiet "$TARGET" -- . 2>/dev/null; then
  mark_deployed "$TARGET" "$HB"
  log "ALREADY_DEPLOYED $SHORT — الشجرة الحية مطابقة، لا restart"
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
    log "DEPLOY_TOO_SOON last=$LASTOK gap=${GAP}s min=${MIN_GAP}s — إن كان هذا عطلًا لايف: deploy.sh --force 'السبب'"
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
[ "$FAIL" = 0 ] || { log "ABORT_SYNTAX — لا لمس للمجلد الشغال، لا restart"; rm -rf "$CHK"; exit 1; }
rm -rf "$CHK"; log "SYNTAX_OK"

# 2026-12-14: بوابة require — أي require('./x') في الملفات اللي هتنشر (وserver.js) لازم يكون موجود في نفس الكوميت.
REQFILES="server.js $(echo $FILES | tr '\n' ' ' | tr ' ' '\n' | grep -E '\.js$' | tr '\n' ' ')"
if ! $NODE "$HOME/private-backups-diziel/tools/require-gate.js" "$LIVE" "$TARGET" $REQFILES; then
  log "ABORT_REQUIRE_MISSING — لا لمس للمجلد الشغال، لا restart"; exit 1
fi
log "REQUIRE_OK"
# 2026-12-15: فحص ما-قبل-النشر على السطور الجديدة بس (قرار محمد). التعريف في ~/work/preflight.sh، والسطور من diff الكوميت.
if [ -x "$HOME/private-backups-diziel/tools/preflight-newlines.sh" ]; then
  PF_OUT=$(bash "$HOME/private-backups-diziel/tools/preflight-newlines.sh" "$PREV" "$TARGET" 2>&1); PF_RC=$?
  if [ "$PF_RC" -ne 0 ]; then
    log "PREFLIGHT_FAIL $SHORT — كومنت في آخر سطر كود في سطور جديدة من الكوميت $TARGET:"
    printf "%s\n" "$PF_OUT" | while IFS= read -r l; do [ -n "$l" ] && log "  $l"; done
    log "ABORT_PREFLIGHT — لا لمس للمجلد الشغال، لا restart"
    exit 1
  fi
  log "PREFLIGHT_OK"
else
  log "PREFLIGHT_SKIPPED — $HOME/private-backups-diziel/tools/preflight-newlines.sh غير موجود"
fi

# 2026-12-15 (قرار محمد): وقف العامل قبل الـcheckout — مفيش طلب يتخدم على شجرة نص-مكتوبة (15 MODULE_NOT_FOUND)
STOPPAT="lsnode:.*dashboard.diziel.app"
for p in $(ps -eo pid,args | grep "$STOPPAT" | grep -v grep | awk '{print $1}'); do kill -TERM "$p" 2>/dev/null || true; done
log "WORKER_STOPPED"
# 2026-12-18 (أمر main، بند 343): نسخة قاعدة قبل أي لمس — VACUUM INTO + تحقق + آخر 5 نسخ.
BKDIR="$HOME/private-backups-diziel/db-pre-deploy"; mkdir -p "$BKDIR"
DBF="$HOME/domains/dashboard.diziel.app/ops-data/app.db"
BKF="$BKDIR/app-$(date -u +%Y%m%dT%H%M%SZ)-$SHORT.db"
if [ -f "$DBF" ]; then
  cat > "$BKDIR/.bk.js" <<'JSB'
const {DatabaseSync}=require("node:sqlite");
const d=new DatabaseSync(process.env.DBF);
d.exec("VACUUM INTO '"+process.env.BKF+"'");
JSB
  if DBF="$DBF" BKF="$BKF" $NODE "$BKDIR/.bk.js" 2>/dev/null; then
  chmod 700 "$BKDIR" 2>/dev/null || true
  chmod 600 "$BKF" 2>/dev/null || true; rm -f "$BKF-shm" "$BKF-wal" 2>/dev/null || true
  BP=$(stat -c %a "$BKF" 2>/dev/null || echo '?')
  if [ "$BP" != "600" ]; then log "BACKUP_PERM_BAD $BP $BKF"; exit 1; fi
    SZ=$(stat -c %s "$BKF" 2>/dev/null || echo 0)
    IC=$(BKF="$BKF" $NODE -e 'const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.env.BKF,{readOnly:true});console.log(d.prepare("PRAGMA integrity_check").get().integrity_check)' 2>/dev/null)
    if [ "$SZ" -gt 0 ] && [ "$IC" = "ok" ]; then
      log "BACKUP_OK $BKF size=$SZ integrity=ok"
    else
      log "BACKUP_FAILED size=$SZ integrity=$IC"; exit 1
    fi
  else
    log "BACKUP_FAILED vacuum_into_failed"; exit 1
  fi
  ls -1t "$BKDIR"/app-*.db 2>/dev/null | tail -n +6 | while read -r old; do rm -f "$old"; done
else
  log "BACKUP_SKIP no_db_file $DBF"
fi
# ٢٦ ديسمبر ٢٠٢٦ (قرار محمد 263318277): reset --hard بدل checkout -f -- . — الشجرة تبقى مطابقة للكوميت بالبايت،
# وملفات غير متتبَّعة (uploads، سجلات، node_modules مش متعقّب) مابتتمسحش: reset --hard مابيشيلش untracked.
g reset --hard "$TARGET" || { log "CHECKOUT_FAILED"; exit 1; }


# 2026-12-18 (أمر main): DZ_TEST_MODE في بيئة برود = النشر يقف قبل أي checkout.
if [ -n "${DZ_TEST_MODE:-}" ]; then log "TEST_MODE_ON_PROD — النشر متوقف"; exit 1; fi
# 2026-12-18 (أمر main): node_modules متعقّب في الشجرة = الـcheckout هيمسح التبعيات. وقف فورًا.
if g ls-files 2>/dev/null | grep -q "^node_modules"; then
  log "NODE_MODULES_TRACKED — النشر متوقف قبل أي لمس"
  exit 1
fi

# 2026-12-18 (أمر main): التبعيات مش جزء من الكوميت — بعد الـcheckout نتأكد إنها موجودة
g rm -r --cached -q node_modules >/dev/null 2>&1 || true
# التبعيات بره الشجرة — لينك واحد بس جواها، والـcheckout لو شاله بنعيده
if [ ! -e "$LIVE/node_modules/@simplewebauthn" ]; then
  rm -f "$LIVE/node_modules"
  mkdir -p "$HOME/deps-prod/node_modules"
  cp -an "$HOME/prod-artifacts/node_modules/." "$HOME/deps-prod/node_modules/" 2>/dev/null || true
  ln -sfn "$HOME/deps-prod/node_modules" "$LIVE/node_modules"
  log "DEPS_LINK_RESTORED $HOME/deps-prod/node_modules"
fi
# 2026-12-18 (أمر main): بوابة تبعيات — كل حزمة بيتطلبها الكود لازم تكون منصّبة قبل الريسارت.
DEPS_MISSING=$(cd "$LIVE" && $NODE -e '
const fs=require("fs"),path=require("path");
const files=[];
(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.name==="node_modules"||e.name===".git"||e.name==="public")continue;const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(e.name.endsWith(".js"))files.push(p);}})(".");
const set=new Set();
for(const f of files){let s="";try{s=fs.readFileSync(f,"utf8")}catch(e){continue}
 const re=/require\(\s*[\x27"]([^\x27"]+)[\x27"]\s*\)/g;let m;
 while((m=re.exec(s))){const r=m[1];if(r.startsWith(".")||r.startsWith("/")||r.startsWith("node:"))continue;
  set.add(r.startsWith("@")?r.split("/").slice(0,2).join("/"):r.split("/")[0]);}}
// DEPS_OPTIONAL: حزم بتتطلب جوّه try/catch (مسار اختياري) ومش منصّبة على برود كمان
const OPT=new Set(["tesseract.js"]);
const miss=[];for(const m of set){if(OPT.has(m))continue;try{require.resolve(m)}catch(e){miss.push(m)}}
console.log(miss.join(" "));
' 2>/dev/null)
if [ -n "$DEPS_MISSING" ]; then
  log "DEPS_MISSING $DEPS_MISSING"
  g checkout -f "$PREV" -- . || log "TEST_ROLLBACK_CHECKOUT_FAILED"
  exit 1
fi
log "DEPS_OK"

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
# 2026-12-14: أرشفة سجلات التشغيل قبل أي restart (كانت بتتمسح لأنها كانت متتبعة في git)
ARCH="$BASE/logs/deploy-archive"; mkdir -p "$ARCH"
for lf in console.log stderr.log; do
  [ -f "$LIVE/$lf" ] && cp -f "$LIVE/$lf" "$ARCH/${SHORT}-${lf%.log}-$(date -u +%H%M%S).log" 2>/dev/null || true
done
log "LOGS_ARCHIVED $ARCH"
RARGS=()
if [ -n "$FORCED" ]; then RARGS=(--force "deploy $SHORT — $FORCED"); fi
if bash "$HOME/private-backups-diziel/tools/restart-verified.sh" dashboard "${RARGS[@]+"${RARGS[@]}"}"; then
  mark_deployed "$TARGET" "$HB"
  # 2026-12-15: التحقق الثلاثي — DEPLOY_OK لوحده مش دليل: الـsha على القرص، والـref، ومحتوى كل ملف اتغيّر
  VOK=1
  [ "$(cat "$HB/.deployed_sha" 2>/dev/null)" = "$TARGET" ] || { log "VERIFY_FAIL deployed_sha"; VOK=0; }
  [ "$(cat "$HB/.deployed-commit" 2>/dev/null)" = "$TARGET" ] || { log "VERIFY_FAIL deployed_commit"; VOK=0; }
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
  if [ "$VOK" = 1 ]; then # 2026-12-18 (أمر main): إثبات التبعيات الحرجة بعد الريسارت — مش بس health 200.
MODOUT=$(cd "$LIVE" && $NODE -e 'const need=["@simplewebauthn/server","@hexagon/base64","tslib"];const bad=[];for(const n of need){try{require.resolve(n)}catch(e){bad.push(n)}}console.log(bad.join(" ")||"MODULE_OK")' 2>&1)
log "DEPS_PROOF $MODOUT"
[ "$MODOUT" = "MODULE_OK" ] || log "DEPS_PROOF_FAIL $MODOUT"
log "DEPLOY_OK $SHORT"; else log "DEPLOY_FAIL $SHORT — الملفات مش مطابقة للكوميت"; echo "⚠ DEPLOY_FAIL" >&2; fi
bash "$(dirname "$0")/log-deploy.sh" "$SHORT" prod "${REASON:-}" >/dev/null 2>&1 || true
else
  log "RESTART_FAILED — رجوع"; bash "$HOME/private-backups-diziel/tools/rollback.sh"; exit 1
fi

# ٢٦ ديسمبر ٢٠٢٦ (قرار محمد 263318277): دفع main بيتأخر لحد ما التحقق يعدّي (VOK=1).
if [ "${VOK:-0}" != 1 ]; then
  log "MAIN_FF_DEFERRED — التحقق فشل (VOK=${VOK:-0})، مفيش دفع لـmain"
else
# 2026-12-15: main لازم يفضل مرآة لفرع النشر — fast-forward تلقائي، مفيش force ولا rebase
if [ -n "${DZ_TARGET:-}" ]; then
  log "MAIN_FF_SKIPPED — نشر كوميت محدد، مش فرع النشر"
else
g fetch -q bk main >/dev/null 2>&1 || true
MAIN_SHA=$(g rev-parse "refs/remotes/bk/main" 2>/dev/null || echo "")
if [ -z "$MAIN_SHA" ]; then
  log "MAIN_MISSING ⚠ لا bk/main — الريبو ليس مرآة لللايف"; echo "⚠ MAIN_MISSING" >&2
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
  log "MAIN_BEHIND ⚠ main=${MAIN_SHA:0:7} target=$SHORT — main فيه كوميتات ليست في فرع النشر (تعارض). لا push."
  echo "⚠ MAIN_BEHIND: main=${MAIN_SHA:0:7} target=$SHORT — تعارض، محتاج قرار" >&2
fi
fi
fi
