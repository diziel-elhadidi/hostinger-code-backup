#!/bin/bash
/home/u203575446/bin/dz-ip-guard.sh >/dev/null 2>&1 || true
# ops-tools/deploy-test.sh — أداة رفع بيئة التيست (2026-12-18، قرار محمد)
# التيست مساره مختلف: domains/test.diziel.app/nodejs (مفيش hbuilds/current)،
# ومؤشر النشر nodejs/.deployed_sha. نفس مبدأ الداشبورد: fetch + فحص صيغة من git + checkout + restart.
# الاستخدام: deploy-test.sh [--dry]   (--dry: كل حاجة لحد قبل اللمس والريستارت)
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
BASE=${DZ_TEST_BASE:-$HOME/domains/test.diziel.app}
LIVE=${DZ_LIVE:-$BASE/nodejs}
BRANCH=${DZ_BRANCH:-snapshot-dashboard-20261218}
REMOTE=${DZ_REMOTE:-bk}
NODE=${DZ_NODE:-/opt/alt/alt-nodejs22/root/bin/node}
LOG=${DZ_DEPLOY_LOG:-$HOME/private-backups-diziel/deploy.log}
DEPLOYED=${DZ_DEPLOYED_SHA:-$LIVE/.deployed_sha}
RST=${DZ_RESTART:-$HOME/private-backups-diziel/tools/restart-verified.sh}
DRY=""; [ "${1:-}" = "--dry" ] && DRY=1
log() { echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"; }
g() { git -C "$LIVE" "$@"; }

[ -d "$LIVE/.git" ] || { log "TEST_NO_TREE $LIVE"; exit 2; }
mkdir -p "$HOME/work"; exec 9>"$HOME/work/deploy-test.lock"
flock -n 9 || { log "TEST_DEPLOY_BUSY"; echo "TEST_DEPLOY_BUSY" >&2; exit 4; }

g fetch -q --prune "$REMOTE" "+refs/heads/$BRANCH:refs/remotes/$REMOTE/$BRANCH" || { log "TEST_FETCH_FAILED"; exit 1; }
TARGET=$(g rev-parse "refs/remotes/$REMOTE/$BRANCH^{commit}") || { log "TEST_NO_TARGET"; exit 1; }
PREV=$(cat "$DEPLOYED" 2>/dev/null || true)
[ -n "$PREV" ] || PREV=$(g rev-parse HEAD 2>/dev/null || true)
[ -n "$PREV" ] || { log "TEST_NO_BASELINE"; exit 2; }
SHORT=$(g rev-parse --short "$TARGET"); PS=$(g rev-parse --short "$PREV")
log "TEST_START live=$LIVE target=$SHORT prev=$PS dry=${DRY:-0}"

if g diff --quiet "$TARGET" -- . 2>/dev/null; then
  [ -n "$DRY" ] || echo "$TARGET" > "$DEPLOYED"
  log "TEST_ALREADY_DEPLOYED $SHORT"; exit 3
fi

FILES=$(g diff --name-only --diff-filter=d "$PREV" "$TARGET")   # --diff-filter=d: الملفات المحذوفة في الهدف مش خطأ (أول رفعة تيست مالهاش سلف مشترك)
# 2026-12-18: كوميت بيحذف ملف بس (ومفيش إضافات) كان بيوقف هنا قبل خطوة REMOVED — الحذف نفسه تغيير.
[ -n "$FILES" ] || [ -n "$(g diff --name-only --diff-filter=D "$PREV" "$TARGET")" ] || { log "TEST_NO_FILE_DIFF"; exit 3; }
log "TEST_FILES $(echo "$FILES" | tr '\n' ' ')"
FAIL=0
for f in $FILES; do
  case "$f" in
    *.js|*.cjs)
      if ! g show "$TARGET:$f" > /tmp/dztest-chk.js 2>/dev/null; then log "TEST_EXTRACT_FAIL $f"; FAIL=1; continue; fi
      "$NODE" --check /tmp/dztest-chk.js >/dev/null 2>&1 || { log "TEST_SYNTAX_FAIL $f"; FAIL=1; };;
  esac
done
rm -f /tmp/dztest-chk.js
[ "$FAIL" = 0 ] || { log "TEST_ABORT_SYNTAX — مفيش لمس، مفيش restart"; exit 1; }
log "TEST_SYNTAX_OK"

# تعديلات محلية على شجرة التيست: بتتحفظ كـpatch قبل أي checkout، عشان ما تضيعش في صمت
DIRTY=$(g status --porcelain 2>/dev/null | wc -l | tr -d ' ')
if [ "$DIRTY" != "0" ]; then
  D=~/private-backups-diziel/test-dirty; mkdir -p "$D"
  PF="$D/dirty-$(date -u +%Y%m%dT%H%M%SZ).patch"
  g diff > "$PF" 2>/dev/null || true
  log "TEST_DIRTY_SAVED files=$DIRTY patch=$PF"
fi

if [ -n "$DRY" ]; then
  log "TEST_DRY_OK target=$SHORT prev=$PS files=$(echo "$FILES" | wc -l | tr -d ' ') — مفيش لمس ومفيش restart"
  exit 0
fi

for p in $(ps -eo pid,args | grep "lsnode:.*test.diziel.app" | grep -v grep | awk '{print $1}'); do kill -TERM "$p" 2>/dev/null || true; done
log "TEST_WORKER_STOPPED"
# 2026-12-18 (أمر main، بند 343): نسخة قاعدة قبل أي لمس — VACUUM INTO + تحقق + آخر 5 نسخ.
BKDIR="$HOME/private-backups-diziel/db-pre-deploy"; mkdir -p "$BKDIR"
DBF="$HOME/domains/test.diziel.app/ops-data/app.db"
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
g checkout -f "$TARGET" -- . || { log "TEST_CHECKOUT_FAILED"; exit 1; }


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
  mkdir -p "$HOME/deps-test/node_modules"
  cp -an "$HOME/prod-artifacts/node_modules/." "$HOME/deps-test/node_modules/" 2>/dev/null || true
  ln -sfn "$HOME/deps-test/node_modules" "$LIVE/node_modules"
  log "DEPS_LINK_RESTORED $HOME/deps-test/node_modules"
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

# 2026-12-18 (قرار main): migrations/*.sql بعد الـcheckout وقبل الـrestart. المنفّذ ops/migrate.js
# (جوه الشجرة عشان envguard)، وسجل في schema_migrations. أي فشل = رجوع ووقف النشر.
MIG_DIR="$LIVE/migrations"; MIG_N=0; MIG_NAMES=""
DATA_DIR="$HOME/domains/test.diziel.app/ops-data"
if [ -d "$MIG_DIR" ]; then
  for mf in $(ls "$MIG_DIR"/*.sql 2>/dev/null | sort); do
    bn=$(basename "$mf")
    if MIG_OUT=$(DATA_DIR="$DATA_DIR" NODE_ENV=production $NODE "$LIVE/ops/migrate.js" "$mf" "$bn" "$TARGET" 2>&1); then
      case "$MIG_OUT" in
        SKIP*) log "MIGRATION_SKIP $bn" ;;
        *) log "MIGRATION_APPLIED $bn"; MIG_N=$((MIG_N+1)); MIG_NAMES="$MIG_NAMES $bn" ;;
      esac
    else
      log "MIGRATION_FAILED $bn — $MIG_OUT"
      g checkout -f "$PREV" -- . || log "TEST_ROLLBACK_CHECKOUT_FAILED"
      exit 1
    fi
  done
fi
log "MIGRATIONS_APPLIED count=$MIG_N sha=$TARGET names:$MIG_NAMES"

# 2026-12-18 (قرار main): الملفات اللي كانت منشورة ومش في الهدف — checkout -f مابيمسحهاش.
RB=$HOME/private-backups-diziel/removed-files
REMOVED_N=0
if [ -n "${PREV:-}" ] && g cat-file -e "$PREV^{commit}" 2>/dev/null; then
  for f in $(g diff --name-only --diff-filter=D "$PREV" "$TARGET" 2>/dev/null); do
    case "$f" in node_modules|node_modules/*) log "SKIP_NM $f"; continue;; esac
    if [ -e "$LIVE/$f" ]; then
      mkdir -p "$RB/$SHORT/$(dirname "$f")"
      mv "$LIVE/$f" "$RB/$SHORT/$f" && REMOVED_N=$((REMOVED_N+1)) && log "REMOVED_ARCHIVED $f"
    fi
  done
fi
log "REMOVED_COUNT $REMOVED_N ($RB/$SHORT)"

if RESTART_SRC=deploy bash "$RST" test --force "deploy test $SHORT"; then
  echo "$TARGET" > "$DEPLOYED"
# 2026-12-18 (أمر main): إثبات التبعيات الحرجة بعد الريسارت — مش بس health 200.
MODOUT=$(cd "$LIVE" && $NODE -e 'const need=["@simplewebauthn/server","@hexagon/base64","tslib"];const bad=[];for(const n of need){try{require.resolve(n)}catch(e){bad.push(n)}}console.log(bad.join(" ")||"MODULE_OK")' 2>&1)
log "DEPS_PROOF $MODOUT"
[ "$MODOUT" = "MODULE_OK" ] || log "DEPS_PROOF_FAIL $MODOUT"
  log "TEST_DEPLOY_OK target=$SHORT prev=$PS"
  echo "TEST_DEPLOY_OK $SHORT"
  exit 0
fi
log "TEST_RESTART_FAILED — رجوع لـ $PS"
g checkout -f "$PREV" -- $FILES || log "TEST_ROLLBACK_CHECKOUT_FAILED"
[ -n "${PF:-}" ] && [ -f "$PF" ] && { g apply "$PF" 2>/dev/null && log "TEST_DIRTY_REAPPLIED $PF" || log "TEST_DIRTY_REAPPLY_FAILED $PF"; }
RESTART_SRC=rollback bash "$RST" test --force "rollback to $PS" >/dev/null 2>&1 || log "TEST_ROLLBACK_RESTART_FAILED"
echo "TEST_DEPLOY_FAILED" >&2; exit 1
# 2026-12-18: إثبات idempotency للـmigrations — نشر تاني بنفس الملفات
# 2026-12-18: إثبات BACKUP_OK وDEPS_PROOF في السكربت الجديد
# marker 2
# marker 3
# marker 4
# marker 5
