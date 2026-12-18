#!/bin/bash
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
g checkout -f "$TARGET" -- . || { log "TEST_CHECKOUT_FAILED"; exit 1; }
# 2026-12-18 (قرار main): migrations/*.sql بتتنفذ بعد الـcheckout وقبل الـrestart، مرة واحدة لكل ملف.
# schema_migrations(name, applied_at, sha) بيسجل اللي اتنفذ. أي فشل = رجوع ووقف النشر.
MIG_DIR="$LIVE/migrations"; MIG_N=0; MIG_NAMES=""
if [ -d "$MIG_DIR" ]; then
  for mf in $(ls "$MIG_DIR"/*.sql 2>/dev/null | sort); do
    bn=$(basename "$mf")
    done_already=$($NODE -e "const D=require('$LIVE/db.js');try{const r=D.db.prepare('SELECT name FROM schema_migrations WHERE name=?').get(process.argv[1]);console.log(r?'1':'0')}catch(e){console.log('0')}" "$bn" 2>/dev/null)
    if [ "$done_already" = "1" ]; then log "MIGRATION_SKIP $bn"; continue; fi
    if MIG_OUT=$($NODE -e "
      const fs=require('fs');const D=require('$LIVE/db.js');
      D.db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY, applied_at TEXT, sha TEXT)');
      const sql=fs.readFileSync(process.argv[1],'utf8');
      try{ D.db.exec('BEGIN'); D.db.exec(sql); D.db.prepare('INSERT INTO schema_migrations(name,applied_at,sha) VALUES(?,?,?)').run(process.argv[2],new Date().toISOString(),process.argv[3]); D.db.exec('COMMIT'); console.log('OK'); }
      catch(e){ try{D.db.exec('ROLLBACK')}catch(_){}; console.log('FAIL '+e.message); process.exit(1); }
    " "$mf" "$bn" "$TARGET" 2>&1); then
      log "MIGRATION_APPLIED $bn"
      MIG_N=$((MIG_N+1)); MIG_NAMES="$MIG_NAMES $bn"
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
    if [ -e "$LIVE/$f" ]; then
      mkdir -p "$RB/$SHORT/$(dirname "$f")"
      mv "$LIVE/$f" "$RB/$SHORT/$f" && REMOVED_N=$((REMOVED_N+1)) && log "REMOVED_ARCHIVED $f"
    fi
  done
fi
log "REMOVED_COUNT $REMOVED_N ($RB/$SHORT)"

if RESTART_SRC=deploy bash "$RST" test --force "deploy test $SHORT"; then
  echo "$TARGET" > "$DEPLOYED"
  log "TEST_DEPLOY_OK target=$SHORT prev=$PS"
  echo "TEST_DEPLOY_OK $SHORT"
  exit 0
fi
log "TEST_RESTART_FAILED — رجوع لـ $PS"
g checkout -f "$PREV" -- $FILES || log "TEST_ROLLBACK_CHECKOUT_FAILED"
[ -n "${PF:-}" ] && [ -f "$PF" ] && { g apply "$PF" 2>/dev/null && log "TEST_DIRTY_REAPPLIED $PF" || log "TEST_DIRTY_REAPPLY_FAILED $PF"; }
RESTART_SRC=rollback bash "$RST" test --force "rollback to $PS" >/dev/null 2>&1 || log "TEST_ROLLBACK_RESTART_FAILED"
echo "TEST_DEPLOY_FAILED" >&2; exit 1
