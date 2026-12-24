#!/bin/bash
# ops/prune-tree-backups.sh — تقليم نسخ الشجرة الكاملة (أمر-٣١٢ · قرار محمد 2026-12-24)
# آخر ٣ نسخ بس. الحذف بيحصل بعد نجاح النشر فقط (deploy-guarded بينادي عليه قبل سطر DEPLOY_OK).
# بيحذف بس الملفات اللي اسمها pre-deploy-tree-*.tar.gz جوه مجلد نسخ الشجرة — مفيش أي نمط تاني.
set -uo pipefail
DIR="${TREEBK_DIR:-/var/tmp/diziel-tree-backups}"
KEEP="${TREEBK_KEEP:-3}"
[ -d "$DIR" ] || { echo "PRUNE_SKIP no_dir=$DIR"; exit 0; }
LIST=$(ls -1t "$DIR"/pre-deploy-tree-*.tar.gz 2>/dev/null)
[ -n "$LIST" ] || { echo "PRUNE_SKIP no_files dir=$DIR"; exit 0; }
TOTAL=$(printf '%s\n' "$LIST" | wc -l)
if [ "$TOTAL" -le "$KEEP" ]; then echo "PRUNE_OK dir=$DIR total=$TOTAL keep=$KEEP deleted=0"; exit 0; fi
DEL=$(printf '%s\n' "$LIST" | tail -n +$((KEEP+1)))
N=0
while IFS= read -r f; do
  [ -n "$f" ] || continue
  case "$f" in "$DIR"/pre-deploy-tree-*.tar.gz) ;; *) echo "PRUNE_REFUSED path=$f"; continue;; esac
  if rm -f -- "$f"; then N=$((N+1)); echo "PRUNE_DELETED $f"; else echo "PRUNE_FAILED $f"; fi
done <<< "$DEL"
echo "PRUNE_OK dir=$DIR total=$TOTAL keep=$KEEP deleted=$N"
