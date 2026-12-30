#!/bin/bash
# الرجوع = كوميت واحد لورا في نفس المجلد + restart
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
HB=$HOME/domains/dashboard.diziel.app/hbuilds
LIVE=$(readlink -f "$HB/current")/nodejs
LOG=$HOME/private-backups-diziel/deploy.log
log() { echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"; }
CUR=$(cat "$HB/.deployed_sha" 2>/dev/null || echo "")
[ -n "$CUR" ] || { log "NO_BASELINE"; exit 2; }
PREV=$(git -C "$LIVE" rev-parse "$CUR^") || { log "NO_PREV_COMMIT"; exit 2; }
git -C "$LIVE" checkout -f "$PREV" -- . || { log "ROLLBACK_CHECKOUT_FAILED"; exit 1; }
echo "$PREV" > "$HB/.deployed_sha"
log "ROLLED_BACK $(git -C "$LIVE" rev-parse --short $CUR) -> $(git -C "$LIVE" rev-parse --short $PREV)"
bash "$HOME/private-backups-diziel/tools/restart-verified.sh" dashboard || { log "ROLLBACK_RESTART_FAILED"; exit 1; }
