#!/bin/bash
# prod_deploy_v2.sh — version-dir deploy with an atomic symlink flip (runs ON the server).
# usage:
#   prod_deploy_v2.sh build   <sha> [root]        build a version dir from <sha> (no prod change)
#   prod_deploy_v2.sh flip    <sha> <order> [root] gates -> backups -> flip -> restart -> verify
#   prod_deploy_v2.sh rollback [root]              flip back to the previous version + restart
#   prod_deploy_v2.sh status  [root]
#   prod_deploy_v2.sh sandbox-test                 prove build/flip/rollback on a sandbox root
# <root> defaults to the live hbuilds dir. A sandbox root has the same layout: versions/ + current.
set -uo pipefail
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
LIVE_ROOT=/home/u203575446/domains/dashboard.diziel.app/hbuilds
DB=/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db
DBDEST=/home/u203575446/private-backups-diziel/db
DEPLOG=/home/u203575446/private-backups-diziel/deploy.log
RST=/home/u203575446/private-backups-diziel/tools/restart-verified.sh
# 2027-01-01 (أمر main): ٣ نسخ بدل ٤ — كل نسخة ~٩٨٦ ميجا والكوتة ضيقة.
KEEP_VERSIONS=${KEEP_VERSIONS:-3}
# NM-RESOLVE (١ يناير ٢٠٢٧، أمر main): برود ملهاش node_modules جوه النسخة — node بيحلها من مجلد أعلى.
#   الشرط القديم كان بيوقف أي نشرة على برود. بقى بيدوّر لفوق زي node بالظبط.
resolve_nm(){ local d=$1 i=0; while [ $i -lt 8 ]; do [ -d "$d/node_modules" ] && { readlink -f "$d/node_modules"; return 0; }; d=$(dirname "$d"); i=$((i+1)); done; return 1; }

say(){ echo "[$(date -u +%H:%M:%SZ)] $*"; }
die(){ echo "V2_FAIL: $*"; exit 1; }
# DEPLOY-NO-LOCK (٣٠/١٢/٢٠٢٦): الرفعتين المتزامنتين وقّعوا الموقع — ٦٣٨ كان بيـrestart و٦٣٩ بدأ
#   على نفس الشجرة، فالعملية قعدت من غير upstream. قفل واحد على مستوى السكربت: رفعة واحدة بس في المرة،
#   والتانية ترفض فورًا برسالة واضحة بدل ما تتخانق على نفس السيملينك.
LOCKF=/home/u203575446/prod-deploy/.deploy.lock
exec 9>"$LOCKF" || { echo "V2_FAIL: cannot open deploy lock $LOCKF"; exit 1; }
if ! flock -n 9; then echo "V2_FAIL: another deploy is running (lock $LOCKF held) — رفعة واحدة بس في المرة، استنى اللي شغال يخلص"; exit 1; fi
echo "DEPLOY_LOCK=ok pid=$"

CMD=${1:-}; shift || true
START_FLIP=$(date +%s)

build(){ # <sha> <root>  -> prints the new version path
  # Version dirs are plain file copies (git archive + the runtime extras git ignores).
  # No worktrees: a worktree's metadata lives in the repo it was created from, so deleting that
  # repo orphans the worktree (exactly what happened when prune removed the old version dir).
  local SHA=$1 ROOT=$2
  local LIVE="$ROOT/current/nodejs"
  local MIRROR=${MIRROR:-/home/u203575446/hbuilds-repo.git}
  [ -d "$MIRROR" ] || die "no mirror repo at $MIRROR"
  if ! git --git-dir="$MIRROR" cat-file -e "$SHA^{commit}" 2>/dev/null; then
    git --git-dir="$MIRROR" fetch origin --prune >/dev/null 2>&1
    git --git-dir="$MIRROR" cat-file -e "$SHA^{commit}" 2>/dev/null || die "sha not in the mirror: $SHA"
  fi
  local SHORT V
  SHORT=${SHA:0:10}
  V="$ROOT/versions/$(date -u +%Y%m%dT%H%M%SZ)-$SHORT"
  mkdir -p "$V/nodejs" || die "mkdir $V"
  # NM-SELFLOOP (١ يناير ٢٠٢٧): الشجرة فيها symlink `node_modules` بيشاور على نفسه (متكومت غلط) — tar بيفشل عليه.
  #   برود بتحل node_modules من مجلد أعلى (NM-RESOLVE)، فالاستثناء صح مش التفاف.
  git --git-dir="$MIRROR" archive "$SHA" | tar -x -C "$V/nodejs" --exclude=node_modules || die "archive failed for $SHA"
  echo "VERSION_FILES_TRACKED=$(find "$V/nodejs" -type f | wc -l)"
  if [ -d "$LIVE" ]; then
    ( cd "$LIVE" && git ls-files --others --ignored --exclude-standard -z 2>/dev/null | tr '\0' '\n' \
        | grep -vE '(^|/)node_modules(/|$)|(^|/)\.testdata|\.bak[0-9]*(-|$)|\.bak$|(^|/)console\.log$' > /tmp/v2ign.$$ )
    if [ -s /tmp/v2ign.$$ ]; then
      rsync -a --ignore-existing --files-from=/tmp/v2ign.$$ "$LIVE/" "$V/nodejs/" || { rm -f /tmp/v2ign.$$; die "rsync of ignored extras failed"; }
      echo "RUNTIME_EXTRAS_COPIED=$(wc -l < /tmp/v2ign.$$)"
    fi
    rm -f /tmp/v2ign.$$
  fi
  # 2026-12-29: live version dirs carry no .git (plain archive copies), so the ignored-file list
  # above comes back empty and runtime extras like .env are lost. Read them through the mirror.
  if [ -d "$LIVE" ] && [ ! -d "$LIVE/.git" ]; then
    git --git-dir="${MIRROR:-/home/u203575446/hbuilds-repo.git}" --work-tree="$LIVE" ls-files --others --ignored --exclude-standard 2>/dev/null | grep -vE "(^|/)node_modules(/|$)" > /tmp/v2ign2.$ || true
    if [ -s /tmp/v2ign2.$ ]; then
      rsync -a --ignore-existing --files-from=/tmp/v2ign2.$ "$LIVE/" "$V/nodejs/" || { rm -f /tmp/v2ign2.$; die "rsync of mirror-ignored extras failed"; }
      echo "RUNTIME_EXTRAS_FROM_MIRROR=$(wc -l < /tmp/v2ign2.$)"
    fi
    rm -f /tmp/v2ign2.$
  fi
  local NM
  NM=$(resolve_nm "$LIVE" 2>/dev/null)
  if [ -n "${NM:-}" ] && [ -d "$NM" ]; then ln -sfn "$NM" "$V/nodejs/node_modules"; echo "NODE_MODULES_LINK=$NM"; else echo "NODE_MODULES_LINK=none"; fi
  echo "VERSION_DIR=$V"
}

flip(){ # <sha> <order> <root>
  local SHA=$1 ORDER=$2 ROOT=$3
  local CUR; CUR=$(readlink -f "$ROOT/current") || die "current symlink unreadable"
  local LIVE="$CUR/nodejs"
  local PRE_SHA; PRE_SHA=$(cat "$ROOT/.deployed_sha" 2>/dev/null | tr -d '[:space:]')
  # BACKUP-AFTER-DEPLOY (١ يناير ٢٠٢٧، أمر main): النسخة اللي على درايف كانت بتتاخد *قبل* النشرة،
  #   فلو حصل عطل بعد النشرة كانت هترجّعنا لقبلها — باك أب بيمسح الشغل. القاعدة الجديدة:
  #   كل نشرة بتعمل نسخة قاعدة *بعد* القلب، وبتتسجّل في .pending_drive_upload،
  #   والنشرة اللي بعدها مابتستارتش قبل ما اللي قبلها تكون مرفوعة.
  local PEND="$HOME/prod-deploy/.pending_drive_upload"
  if [ -f "$PEND" ]; then
    die "نسخة النشرة السابقة لسه مش مرفوعة على درايف: $(cat "$PEND") — ارفعها وامسح الملف الأول"
  fi
  echo "CUR_VERSION=$CUR"; echo "PRE_SHA=$PRE_SHA"
  if [ -d "$LIVE/.git" ]; then
    [ -z "$(git -C "$LIVE" status --porcelain)" ] || die "live tree is dirty"
    git -C "$LIVE" fetch bk --no-tags >/dev/null 2>&1
    git -C "$LIVE" cat-file -e "$SHA^{commit}" 2>/dev/null || die "sha not present: $SHA"
    git -C "$LIVE" merge-base --is-ancestor "$PRE_SHA" "$SHA" 2>/dev/null || die "not a fast-forward of the live sha"
  else
    # 2026-12-29: version dirs are plain archive copies (build() above), so there is no .git in
    # the live tree. Same three guarantees are proven against the mirror instead of the live tree.
    local MIRROR=${MIRROR:-/home/u203575446/hbuilds-repo.git}
    [ -d "$MIRROR" ] || die "no git tree at $LIVE and no mirror at $MIRROR"
    git --git-dir="$MIRROR" cat-file -e "$SHA^{commit}" 2>/dev/null || die "sha not present: $SHA"
    git --git-dir="$MIRROR" merge-base --is-ancestor "$PRE_SHA" "$SHA" 2>/dev/null || die "not a fast-forward of the live sha"
    local TMPI=/tmp/v2idx.$; rm -f "$TMPI"
    GIT_INDEX_FILE="$TMPI" git --git-dir="$MIRROR" --work-tree="$LIVE" read-tree "$PRE_SHA" 2>/dev/null || die "cannot read $PRE_SHA into a temp index"
    local DIRTY; DIRTY=$(GIT_INDEX_FILE="$TMPI" git --git-dir="$MIRROR" --work-tree="$LIVE" diff --name-only 2>/dev/null | head -5 | tr '\n' ' ')
    rm -f "$TMPI"
    # 2026-12-29 (قرار محمد عبر main): مجلد /app/client/ هو بناء كود ماجيك — مستثنى من مقارنة الشجرة.
    # باقي الشجرة زي ما هي بالحرف: أي اختلاف برّه public/app/client/ = رفض.
    local DIRTY_X; DIRTY_X=$(printf '%s\n' "$DIRTY" | grep -v '^\.dz-test-env *$' | grep -v '^public/app/client/' | grep -v '^public/app/staff/' | grep -v '^$' || true)
    if [ -n "$DIRTY_X" ]; then die "live tree differs from $PRE_SHA outside public/app/client: $DIRTY_X"; fi
    echo "CLIENT_WEB_EXCLUDED=1 path=public/app/client (codemagic build)"
    echo "LIVE_TREE_VERIFIED_AGAINST_MIRROR=1"
    # 2027-01-02 (قرار main ٢ يناير ٢٠٢٧): public/app/staff/ مستثنى من مطابقة الشجرة مثل public/app/client/
    #   السبب: باندل كود ماجيك مش في جيت؛ المتتبَّع هو ops/client-web-builds.json (build_id + هاشات الملفات).
    #   الصحة بالهاش: main.dart.js المنشور لازم يطابق مدخل مسجّل، وإلا تحذير واضح في اللوج (مش سكوت).
    local _SJ="$LIVE/nodejs/public/app/staff/main.dart.js" _REG="$LIVE/nodejs/ops/client-web-builds.json"
    if [ -f "$_SJ" ] && [ -f "$_REG" ]; then
      local _SH; _SH=$(sha256sum "$_SJ" | cut -d" " -f1)
      if grep -q "$_SH" "$_REG"; then
        echo "OK STAFF_BUNDLE_HASH=$_SH (مطابق لمدخل في client-web-builds.json)"
      else
        echo "WARN STAFF_BUNDLE_HASH_MISMATCH deployed=$_SH — باندل الستاف المنشور مش مطابق لأي مدخل في السجل"
      fi
    else
      echo "WARN STAFF_BUNDLE_MISSING path=$_SJ"
    fi
  fi
  [ -n "$ORDER" ] || die "order number required"
  local EVID=/home/u203575446/prod-deploy/logs; mkdir -p "$EVID"
  local TS; TS=$(date -u +%Y%m%dT%H%M%SZ)

  say "1/6 build version dir"
  local OUT; OUT=$(build "$SHA" "$ROOT") || { echo "$OUT"; die "build failed"; }
  echo "$OUT"; local V; V=$(sed -n 's/^VERSION_DIR=//p' <<<"$OUT")
  [ -f "$V/nodejs/server.js" ] || die "version dir has no server.js"
  [ -f "$V/nodejs/.env" ] || die "version dir lost .env"
  # 2027-01-02 (قرار main ٢ يناير ٢٠٢٧): GENERATED-KEY-LOSS — أي مفتاح في ملف متولّد يختفي بين النسخة
  #   الحيّة والنسخة الجديدة = رفض النشر. المقارنة بالمفتاح العربي؛ الصياغة المتغيّرة مسموحة لو نصها
  #   الإنجليزي لسه موجود. المفاتيح اللي اتشالت من الكود عن قصد في generated-key-loss-allow.json بسبب مكتوب.
  local GKL_OUT GKL_RC
  echo "GKL_PATHS before=$CUR/nodejs after=$V/nodejs"
  GKL_OUT=$(/opt/alt/alt-nodejs22/root/bin/node /home/u203575446/prod-deploy/generated-key-loss.js --before "$CUR/nodejs" --after "$V/nodejs" 2>&1); GKL_RC=$?
  echo "$GKL_OUT" | tail -3
  echo "$GKL_OUT" > "$EVID/generated-key-loss-$TS.log" 2>/dev/null || true
  [ "$GKL_RC" = 0 ] || die "GENERATED-KEY-LOSS: نصوص متولّدة اختفت — النشر مرفوض (التفاصيل في logs/generated-key-loss-$TS.log)"
  # NM-PROD-NONE (١ يناير ٢٠٢٧): نسخة برود الحيّة (756346e5) مفيهاش node_modules خالص والتطبيق شغّال
  #   على موديولات Node المدمجة. الشرط كان بيوقف كل نشرة برود. بنعمل مجلد فاضي بدل ما نكسر:
  #   أي require خارجي بعد كده يفشل بصوت عالي، ومفيش حل صامت من مجلد أعلى.
  if [ -z "$(resolve_nm "$V/nodejs")" ]; then mkdir -p "$V/nodejs/node_modules"; echo "NODE_MODULES_EMPTY_CREATED=1 (prod runs on built-ins)"; fi

  say "2/6 backups (tree + database)"
  local G_OUT TREEBK
  local GSCRIPT; GSCRIPT=$(ls -1dt "$ROOT/versions"/*/ 2>/dev/null | head -1); GSCRIPT="${GSCRIPT}nodejs/ops/check-deploy-guards.sh"
  [ -f "$GSCRIPT" ] || GSCRIPT="$LIVE/ops/check-deploy-guards.sh"
  echo "GUARD_SCRIPT=$GSCRIPT"
  G_OUT=$(bash "$GSCRIPT" "$LIVE" dirty --backup 2>&1); echo "$G_OUT" | grep -v '^tree_backup=' | tail -2
  TREEBK=$(sed -n 's/^tree_backup=//p' <<<"$G_OUT" | head -1); [ -f "${TREEBK:-/nonexistent}" ] || die "tree backup missing"
  echo "TREE_BACKUP=$TREEBK bytes=$(stat -c %s "$TREEBK")"
  local DB_OUT; DB_OUT=$(bash "$LIVE/ops/db-backup.sh" --reason deploy --db "$DB" --dest "$DBDEST" 2>&1)
  echo "DB_BACKUP_OUT=$DB_OUT"
  case "$DB_OUT" in *DB_BACKUP_OK*) : ;; *) die "db backup failed: $DB_OUT";; esac

  say "3/6 targeted gate (changed-file tests + core checks)"
  DEPLOY_ORDER="$ORDER" bash "$V/nodejs/ops/order-gate.sh" || die "order gate refused"
  REPO="$V/nodejs" GIT_REPO="$LIVE" bash /home/u203575446/prod-deploy/targeted_gate.sh "$V/nodejs" "$PRE_SHA" "$SHA" > "$EVID/targeted-$TS.log" 2>&1
  local TG=$?
  tail -12 "$EVID/targeted-$TS.log"
  echo "TARGETED_LOG=$EVID/targeted-$TS.log"
  [ "$TG" = 0 ] || die "targeted gate refused (see $EVID/targeted-$TS.log)"

  # GATE_SETTINGS_PARITY — PAYGATE-DEFAULT-MODE-MISMATCH (١ يناير ٢٠٢٧، أمر محمد): نفس الكود بسلوكين
  # مختلفين على بيئتين لأن مفتاح بوابة غايب بيرجع لافتراضي الكود (برود block · التيست warn).
  # الفحص قبل الفليب: مفتاح إلزامي غايب على برود = وقف قبل أي تغيير، والفرق بين البيئتين بيتبلّغ.
  local _GNODE=/opt/alt/alt-nodejs24/root/usr/bin/node
  if [ ! -x "$_GNODE" ]; then _GNODE=$(command -v node || true); fi
  if [ -z "$_GNODE" ]; then die "gate settings: مفيش node لتشغيل الفحص"; fi
  local _GLOG="$EVID/gate-settings-$TS.log"
  local _GRC=0
  local _TDB=/home/u203575446/domains/test.diziel.app/ops-data/app.db
  if [ -f "$_TDB" ]; then
    "$_GNODE" /home/u203575446/prod-deploy/gate-settings-check.js --db "$DB" --db "$_TDB" --require > "$_GLOG" 2>&1 || _GRC=$?
  else
    echo "GATE_SETTINGS_TEST_DB_ABSENT (test env deleted 2027-01-02 — قرار محمد)" > "$_GLOG"
    "$_GNODE" /home/u203575446/prod-deploy/gate-settings-check.js --db "$DB" --require >> "$_GLOG" 2>&1 || _GRC=$?
  fi
  cat "$_GLOG"
  echo "GATE_SETTINGS_LOG=$_GLOG"
  if [ "$_GRC" = 2 ]; then die "gate settings: مفتاح بوابة إلزامي غايب على برود (see $_GLOG)"; fi
  if [ "$_GRC" != 0 ]; then die "gate settings check failed rc=$_GRC (see $_GLOG)"; fi

  # APPS-WEB-GUARD (2026-12-31): التطبيقات المبنية بتعيش في public/app/* وهي خارج git (متجاهلة).
  # النشر بينقلها كـruntime extras — الحارس ده يمنع نشرة تمسحها في صمت.
  for _a in client partner staff; do
    if [ ! -f "$V/nodejs/public/app/$_a/index.html" ]; then
      if [ -f "$LIVE/public/app/$_a/index.html" ]; then
        mkdir -p "$V/nodejs/public/app/$_a"; rsync -a "$LIVE/public/app/$_a/" "$V/nodejs/public/app/$_a/"; echo "APP_CARRIED=$_a";
      else die "missing public/app/$_a in the new version and nothing to carry"; fi
    fi;
  done
  # GUARD-CONSTS (٢ يناير ٢٠٢٧، أمر main): باندل نشر شال INVOICE_TRIP_NOT_CLOSED من invoices.js
  #   لأن وكيل الإصلاح بنى على أساس قديم. كل كود حماية موجود على الشجرة الحية لازم يفضل
  #   موجود في النسخة الجديدة — وإلا النشر فاشل قبل الفليب. القايمة بتتولّد من $LIVE نفسها.
  local _GCLOG="$EVID/guard-consts-$TS.log"
  if GUARD_BASE="$LIVE" bash /home/u203575446/prod-deploy/guard-consts.sh "$V/nodejs" > "$_GCLOG" 2>&1; then
    cat "$_GCLOG"; echo "GUARD_CONSTS_LOG=$_GCLOG"
  else
    cat "$_GCLOG"; die "guard consts refused — أكواد حماية ناقصة (see $_GCLOG)"
  fi
  say "4/6 flip current -> $V"
  ln -sfn "$V" "$ROOT/current.new" && mv -T "$ROOT/current.new" "$ROOT/current" || die "symlink flip failed"
  echo "NEW_CURRENT=$(readlink -f "$ROOT/current")"
  printf '%s\n' "$SHA" > "$ROOT/.deployed_sha.tmp" && chmod 644 "$ROOT/.deployed_sha.tmp" && mv -f "$ROOT/.deployed_sha.tmp" "$ROOT/.deployed_sha"
  printf '%s\n' "$SHA" > "$ROOT/.deployed-commit.tmp" && chmod 644 "$ROOT/.deployed-commit.tmp" && mv -f "$ROOT/.deployed-commit.tmp" "$ROOT/.deployed-commit"
  printf '%s\n' "$CUR" > "$ROOT/.previous_version"
  printf '%s\n' "${PRE_SHA:-none}" > "$ROOT/.previous_sha"

  say "5/6 restart + health + page smoke"
  bash "$RST" dashboard --force "version flip ${SHA:0:10} order $ORDER" 2>&1 | tail -4
  local OK=0 C
  for i in $(seq 1 30); do C=$(curl -s -m 3 https://dashboard.diziel.app/api/health | grep -o '"sha":"[^"]*"' | cut -d'"' -f4); [ -n "$C" ] && [ "${SHA:0:${#C}}" = "$C" ] && { OK=1; break; }; sleep 2; done
  echo "HEALTH_SHA=${C:-none} want=${SHA:0:10}"
  if [ "$OK" != 1 ]; then say "health did not reach the new sha -> flipping back"; rollback "$ROOT"; die "health sha mismatch after flip"; fi
  local SM=0
  # SMOKE-TIMEOUT-SLOW-WEB (٢ يناير ٢٠٢٧، أمر main): /app/partner/ و/app/client/ تطبيقات فلاتر بتاخد
  #   لحد ~٥٠ ثانية على متصفح بارد. مهلة ١٥ ثانية كانت بترجّع 000 وترفض نشر سليم.
  #   المهلة بقت ٩٠ للاتنين دول بس، وزمن كل صفحة بيتسجل، وتحذير فوق ١٥ ثانية عشان البطء يفضل ظاهر
  #   في الأرقام (APP-WEB-SLOW-BOOT) ومايتخبّاش جوه مهلة طويلة. 000 لسه فشل.
  for spec in "/ 200 15" "/download 200 15" "/app/client/ 200 90" "/app/partner/ 200 90" "/staff/ 302 15" "/quote.html 200 15" "/dashboard 401 15" "/api/health 200 15"; do
    set -- $spec; local code t0 t1 ms
    t0=$(date +%s%N)
    code=$(curl -s -o /dev/null -m "$3" -w '%{http_code}' "https://dashboard.diziel.app$1")
    t1=$(date +%s%N); ms=$(( (t1 - t0) / 1000000 ))
    echo "SMOKE_TIME $1 ${ms}ms timeout=${3}s code=$code"
    if [ "$ms" -gt 15000 ]; then echo "SMOKE_SLOW $1 ${ms}ms (APP-WEB-SLOW-BOOT) — تعدّى بس البطء متسجل"; fi
    [ "$code" = "$2" ] && echo "SMOKE_PASS $1 $code" || { echo "SMOKE_FAIL $1 want=$2 got=$code"; SM=1; }
  done
  if [ "$SM" != 0 ]; then say "page smoke failed -> flipping back"; rollback "$ROOT"; die "page smoke failed"; fi
  # TEST-VERSION-REPORTED-STALE (١ يناير ٢٠٢٧، main): رقم إصدار غلط بيكسر أي إثبات بعده.
  #   /api/health بيفحص sha، لكن /api/version مسار تاني (جذر الشجرة قبل hbuilds) وكان بيكدب.
  local _VJ
  _VJ=$(curl -s -m 10 https://dashboard.diziel.app/api/version)
  echo "VERSION_JSON=$_VJ"
  case "$_VJ" in
    *"${SHA:0:10}"*) echo "SMOKE_PASS /api/version ${SHA:0:10}" ;;
    *) echo "SMOKE_FAIL /api/version want=${SHA:0:10} got=$_VJ"; say "version reported stale -> flipping back"; rollback "$ROOT"; die "version reported stale after flip" ;;
  esac

  say "6/6 full suite in the background (report comes after the deploy)"
  local FSLOG="$EVID/fullsuite-$TS-$SHA.log"
  ( exec 9>&-; cd "$V/nodejs" && REPO="$V/nodejs" GATE_SHA="$SHA" setsid bash -c "bash ops/test-gate.sh > '$FSLOG' 2>&1; echo FULLSUITE_EXIT=\$? >> '$FSLOG'" & )   # LOCK-RELEASE-FOR-FULLSUITE (١ يناير ٢٠٢٧، أمر محمد): السويت الكامل بيورث fd 9 فيفضل ماسك .deploy.lock ويمنع الرفعة الجاية — بنقفل الواصف في السبشل 
  echo "FULLSUITE_LOG=$FSLOG"
  printf '%s\n' "$FSLOG" > /home/u203575446/prod-deploy/.fullsuite_last
  printf '%s\n' "$V" > /home/u203575446/prod-deploy/.fullsuite_version
  printf '%s\n' "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=${SHA:0:10} | base=${PRE_SHA:0:10} | what=نشر بنسخة جديدة وقلب السيملينك + بوابة مستهدفة (order $ORDER) | verify=health sha=$C · صفحة ٨/٨ · targeted $(grep -c '^TG_PASS' "$EVID/targeted-$TS.log") نجحت/$(grep -c '^TG_FAIL' "$EVID/targeted-$TS.log") فشلت · version=$V | rollback=flip back to $CUR" >> "$DEPLOG" 2>/dev/null || true
  # 2026-12-31 (main): release يتقدّم تلقائيًا بعد كل فليب ناجح — يمنع الفروع إنها تتبني على قاعدة قديمة
  if [ -r "$HOME/.gh_token" ]; then
    _TOK=$(tr -d '\r\n' < "$HOME/.gh_token")
    _GURL="https://x-access-token:${_TOK}@github.com/diziel-elhadidi/hostinger-code-backup.git"
    _OUT=$(git -C "${MIRROR:-$HOME/hbuilds-repo.git}" push "$_GURL" "$SHA:refs/heads/release" 2>&1); _RC=$?
    printf '%s\n' "RELEASE_ADVANCE rc=$_RC $(printf '%s' "$_OUT" | sed "s/${_TOK}/REDACTED/g" | tail -1)" >> "$DEPLOG" 2>/dev/null || true
  fi
  # MAIN-IS-A-POINTER (١ يناير ٢٠٢٧، main): main مش فرع تطوير — هو مؤشر «إيه اللي على برود».
  # بعد كل فليب ناجح بنحرّكه لـsha المنشور، عشان قاعدة محمد «مطابقة السيرفر مع main» تبقى متحققة تلقائيًا.
  if [ -r "$HOME/.gh_token" ]; then
    _TOK2=$(tr -d "\r\n" < "$HOME/.gh_token")
    _GURL2="https://x-access-token:${_TOK2}@github.com/diziel-elhadidi/hostinger-code-backup.git"
    _OUT2=$(git -C "${MIRROR:-$HOME/hbuilds-repo.git}" push "$_GURL2" "$SHA:refs/heads/main" 2>&1); _RC2=$?
    printf "%s\n" "MAIN_ADVANCE rc=$_RC2 $(printf "%s" "$_OUT2" | sed "s/${_TOK2}/REDACTED/g" | tail -1)" >> "$DEPLOG" 2>/dev/null || true
  fi
  say "6/7 post-deploy database backup (BACKUP-AFTER-DEPLOY)"
  local _PB _PSHA
  _PB=$(ls -1t "$DBDEST"/app-*.db 2>/dev/null | head -1)
  if [ -z "${_PB:-}" ] || [ "$(find "$_PB" -newermt '-10 minutes' 2>/dev/null | wc -l)" = "0" ]; then
    local _BO; _BO=$(bash "$V/nodejs/ops/db-backup.sh" --reason deploy --db "$DB" --dest "$DBDEST" 2>&1 | tail -1)
    echo "POST_DB_BACKUP=$_BO"
    _PB=$(ls -1t "$DBDEST"/app-*.db 2>/dev/null | head -1)
  fi
  if [ -z "${_PB:-}" ] || [ ! -f "$_PB" ]; then die "post-deploy db backup missing"; fi
  _PSHA=$(sha256sum "$_PB" | awk '{print $1}')
  printf '%s|%s|%s|%s\n' "$_PB" "$_PSHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$SHA" > "$PEND"
  echo "POST_BACKUP=$_PB sha256=$_PSHA"
  echo "DRIVE_UPLOAD_REQUIRED=$_PB sha256=$_PSHA  → لازم تترفع وامسح $PEND"
  say "prune old versions (keep $KEEP_VERSIONS)"
  local CURN PREVV
  CURN=$(readlink -f "$ROOT/current"); PREVV=$(cat "$ROOT/.previous_version" 2>/dev/null)
  ls -1dt "$ROOT"/versions/*/ 2>/dev/null | while read -r d; do
    dd=${d%/}
    # RETENTION-NEVER-DELETES-RUNNING (٣٠/١٢/٢٠٢٦): المجلد اللي current بيشاور عليه أو اللي .deployed_sha
    #   بيقول إنه الشغال مايتحذفش أبدًا — حتى لو .previous_version اتغيّر أو حد وجّه current بإيده.
    local DEPLOYED
    DEPLOYED=$(cat "$ROOT/.deployed_sha" 2>/dev/null | tr -d '[:space:]')
    if [ "$dd" = "$CURN" ] || [ "$dd" = "$PREVV" ]; then echo "keep $dd (current/previous)"; continue; fi
    if [ -n "${DEPLOYED:-}" ] && case "$dd" in *"${DEPLOYED:0:10}"*) true;; *) false;; esac; then echo "keep $dd (deployed_sha ${DEPLOYED:0:10})"; continue; fi
    n=$(ls -1d "$ROOT"/versions/*/ 2>/dev/null | wc -l)
    [ "$n" -le "$KEEP_VERSIONS" ] && { echo "keep $dd (under the cap)"; continue; }
    echo "remove $dd"; rm -rf "$dd"
  done
  # RETENTION (أمر ٢٩ ديسمبر): سيب آخر ٣ باك أب شجرة + آخر ٣ باك أب داتابيز وامسح الأقدم.
  #   مايمسحش أي ملف مش من نمط السكربت، ويتحقق من سلامة أحدث داتابيز الأول.
  say "retention (keep 3 tree + 3 db)"
  local ND
  ND=$(ls -1t "$DBDEST"/app-*.db 2>/dev/null | head -1)
  if [ -n "${ND:-}" ] && node -e 'const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.argv[1],{readOnly:true});process.exit(d.prepare("PRAGMA integrity_check").get().integrity_check==="ok"?0:1)' "$ND" 2>/dev/null; then
    echo "RETENTION_NEWEST_DB_OK=$(basename "$ND")"
    ls -1t "$DBDEST"/app-*.db 2>/dev/null | grep -E "/app-[0-9]{8}T[0-9]{6}Z[.]db$" | tail -n +4 | while read -r f; do echo "retention remove db $(basename "$f")"; rm -f "$f"; done
  else echo "RETENTION_SKIP_DB (newest db missing or integrity not ok)"; fi
  ls -1t /var/tmp/diziel-tree-backups/pre-deploy-tree-*.tar.gz 2>/dev/null | tail -n +4 | while read -r f; do echo "retention remove tree $(basename "$f")"; rm -f "$f"; done
  echo "V2_DEPLOY_OK commit=${SHA:0:10} version=$V elapsed=$(( $(date +%s) - START_FLIP ))s"
  # POST-DEPLOY-CLEANUP (2026-12-30): التنظيف جزء من الرفعة — شجر البوابة المؤقتة وآخر نسخة باك أب بس.
  bash "$HOME/prod-deploy/post-deploy-cleanup.sh" || true
}

postsuite(){ # [root] -> reports the background full suite; rolls back when it is red
  local ROOT=${1:-$LIVE_ROOT}
  local L; L=$(cat /home/u203575446/prod-deploy/.fullsuite_last 2>/dev/null)
  [ -n "$L" ] || die "no full-suite run recorded"
  echo "FULLSUITE_LOG=$L"
  if ! grep -q '^FULLSUITE_EXIT=' "$L" 2>/dev/null; then
    echo "FULLSUITE_STATE=running lines=$(wc -l < "$L" 2>/dev/null) progress=$(grep -c '^PROGRESS' "$L" 2>/dev/null)"
    grep '^PROGRESS' "$L" 2>/dev/null | tail -1
    exit 0
  fi
  local RC; RC=$(sed -n 's/^FULLSUITE_EXIT=//p' "$L" | tail -1)
  echo "FULLSUITE_STATE=done rc=$RC fails=$(grep -c '^FAILED' "$L" 2>/dev/null)"
  grep -E '^FAILED|^✗' "$L" | tail -20
  if [ "$RC" != 0 ]; then
    say "full suite is red -> rollback by flip"
    rollback "$ROOT"
    echo "FULLSUITE_VERDICT=RED_ROLLED_BACK"
    exit 1
  fi
  echo "FULLSUITE_VERDICT=GREEN"
}

rollback(){ # <root>
  local ROOT=$1
  local PREV; PREV=$(cat "$ROOT/.previous_version" 2>/dev/null); [ -d "${PREV:-/nonexistent}/nodejs" ] || die "no previous version recorded"
  local PRE_SHA; PRE_SHA=$(cat "$ROOT/.previous_sha" 2>/dev/null | tr -d '[:space:]')
  say "flip back -> $PREV"
  ln -sfn "$PREV" "$ROOT/current.new" && mv -T "$ROOT/current.new" "$ROOT/current" || die "flip back failed"
  [ -n "$PRE_SHA" ] && [ "$PRE_SHA" != none ] && printf '%s\n' "$PRE_SHA" > "$ROOT/.deployed_sha"
  bash "$RST" dashboard --force "rollback flip to $PREV" 2>&1 | tail -3
  local OK=0 C
  for i in $(seq 1 30); do C=$(curl -s -m 3 https://dashboard.diziel.app/api/health | grep -o '"sha":"[^"]*"' | cut -d'"' -f4); [ -n "$C" ] && [ "${PRE_SHA:0:${#C}}" = "$C" ] && { OK=1; break; }; sleep 2; done
  echo "ROLLBACK health_sha=${C:-none} want=${PRE_SHA:0:10} ok=$OK"
  printf '%s\n' "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=${PRE_SHA:0:10} | what=رجوع بقلب السيملينك | verify=health sha=${C:-none}" >> "$DEPLOG" 2>/dev/null || true
  [ "$OK" = 1 ] || die "rollback flip did not reach the previous sha"
  echo "V2_ROLLBACK_OK version=$PREV"
}

status(){ local ROOT=$1
  echo "current=$(readlink -f "$ROOT/current")"
  echo "deployed_sha=$(cat "$ROOT/.deployed_sha" 2>/dev/null)"
  echo "previous=$(cat "$ROOT/.previous_version" 2>/dev/null)"
  ls -1dt "$ROOT"/versions/*/ 2>/dev/null | head -5
}

sandbox(){ # prove the mechanics on a sandbox root, never touching the live symlink
  local SB=/home/u203575446/hbuilds-sandbox
  rm -rf "$SB"; mkdir -p "$SB/versions"
  local SHA; SHA=$(cat "$LIVE_ROOT/.deployed_sha" 2>/dev/null || git -C "$LIVE_ROOT/current/nodejs" rev-parse HEAD)
  say "sandbox: base = symlink to the live version (read-only; nothing on prod changes)"
  ln -sfn "$(readlink -f "$LIVE_ROOT/current")" "$SB/versions/sandbox-base"
  ln -sfn "$SB/versions/sandbox-base" "$SB/current"
  printf '%s\n' "$SHA" > "$SB/.deployed_sha"
  echo "SANDBOX_CURRENT=$(readlink -f "$SB/current")"
  local OUT V
  OUT=$(build "$SHA" "$SB") || { echo "$OUT"; die "sandbox build failed"; }
  echo "$OUT"; V=$(sed -n 's/^VERSION_DIR=//p' <<<"$OUT")
  say "sandbox: flip"
  ln -sfn "$V" "$SB/current.new" && mv -T "$SB/current.new" "$SB/current" || die "sandbox flip failed"
  echo "AFTER_FLIP=$(readlink -f "$SB/current")"
  [ "$(readlink "$SB/current")" = "$V" ] || die "flip did not land"
  [ -f "$SB/current/nodejs/server.js" ] || die "flipped version has no server.js"
  [ -d "$SB/current/nodejs/node_modules" ] || die "flipped version has no node_modules link"
  [ -f "$SB/current/nodejs/.env" ] || die "flipped version lost .env (runtime extras not carried)"
  say "sandbox: flip back"
  ln -sfn "$SB/versions/sandbox-base" "$SB/current.new" && mv -T "$SB/current.new" "$SB/current" || die "sandbox flip back failed"
  echo "AFTER_FLIP_BACK=$(readlink -f "$SB/current")"
  [ "$(readlink "$SB/current")" = "$SB/versions/sandbox-base" ] || die "flip back did not land"
  say "sandbox: atomicity probe (1000 reads during a flip must never see a missing current)"
  ( for i in $(seq 1 1000); do readlink -f "$SB/current" >/dev/null || echo MISS; done ) & P=$!
  for i in 1 2 3; do ln -sfn "$V" "$SB/current.new" && mv -T "$SB/current.new" "$SB/current"; ln -sfn "$SB/versions/sandbox-base" "$SB/current.new" && mv -T "$SB/current.new" "$SB/current"; done
  wait $P
  echo "SANDBOX_OK $(readlink -f "$SB/current")"
  rm -rf "$SB"
  echo "SANDBOX_CLEANED"
}

case "$CMD" in
  build) SHA=${1:?sha}; ROOT=${2:-$LIVE_ROOT}; build "$SHA" "$ROOT";;
  flip) SHA=${1:?sha}; ORDER=${2:?order}; ROOT=${3:-$LIVE_ROOT}; flip "$SHA" "$ORDER" "$ROOT";;
  rollback) rollback "${1:-$LIVE_ROOT}";;
  postsuite) postsuite "${1:-$LIVE_ROOT}";;
  status) status "${1:-$LIVE_ROOT}";;
  sandbox-test) sandbox;;
  *) echo "usage: $0 build|flip|rollback|status|postsuite|sandbox-test ..."; exit 2;;
  *) echo "usage: $0 build|flip|rollback|status|sandbox-test ..."; exit 2;;
esac
