#!/bin/bash
# ops/prune-tree-backups.sh — تقليم نسخ الشجرة الكاملة (أمر-٣١٢ · قرار محمد 2026-12-24)
# الحدود بالحرف:
#   ١) نسخ الشجرة بس (pre-deploy-tree-*.tar.gz). آخر ٣ نسخ.
#   ٢) ممنوع يلمس نسخ قاعدة البيانات: *.db · *.dzbk · *.bundle · أي أرشيف داتا — أي مطابقة = رفض.
#   ٣) ممنوع يمسح النسخة اللي هي هدف الرجوع الحالي (الـsha اللي في ops/rollback-target.txt).
#   ٤) بعد نجاح النشر بس، مش قبله (deploy-guarded بينادي عليه قبل سطر DEPLOY_OK).
set -uo pipefail
DIR="${TREEBK_DIR:-/var/tmp/diziel-tree-backups}"
KEEP="${TREEBK_KEEP:-3}"
TREE="${DEPLOY_TREE:-/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs}"
[ -d "$DIR" ] || { echo "PRUNE_SKIP no_dir=$DIR"; exit 0; }

RB=$(grep -v '^#' "$TREE/ops/rollback-target.txt" 2>/dev/null | tr -d '[:space:]' | head -1)
RB_SHORT="${RB:0:7}"
[ -n "$RB_SHORT" ] && echo "PRUNE_PROTECT rollback_sha=$RB_SHORT" || echo "PRUNE_WARN rollback_target_unreadable"

LIST=$(ls -1t "$DIR"/pre-deploy-tree-*.tar.gz 2>/dev/null)
[ -n "$LIST" ] || { echo "PRUNE_SKIP no_files dir=$DIR"; exit 0; }

KEPT=0; N=0
while IFS= read -r f; do
  [ -n "$f" ] || continue
  base=$(basename "$f")
  case "$base" in
    *.db|*.db-*|*.dzbk|*.bundle|*.zip|*.sqlite|*.sqlite3) echo "PRUNE_REFUSED_DATA $f"; continue;;
  esac
  case "$f" in "$DIR"/pre-deploy-tree-*.tar.gz) ;; *) echo "PRUNE_REFUSED_PATTERN $f"; continue;; esac
  if [ -n "$RB_SHORT" ] && case "$base" in pre-deploy-tree-"$RB_SHORT"-*) true;; *) false;; esac; then
    echo "PRUNE_PROTECTED $f"; continue
  fi
  KEPT=$((KEPT+1))
  if [ "$KEPT" -le "$KEEP" ]; then continue; fi
  if rm -f -- "$f"; then N=$((N+1)); echo "PRUNE_DELETED $f"; else echo "PRUNE_FAILED $f"; fi
done <<< "$LIST"
echo "PRUNE_OK dir=$DIR keep=$KEEP protected_rollback=${RB_SHORT:-none} deleted=$N"
