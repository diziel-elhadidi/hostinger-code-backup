#!/bin/bash
# ops/check-deploy-guards.sh — بوابات ما قبل النشر: شجرة نضيفة + هدف رجوع بالاسم + نسخة شجرة كاملة.
# قرار محمد 2026-12-24: ممنوع نشر على شجرة فيها تعديلات مش في git (reset --hard بيمسحها)،
# والرجوع لازم يكون على كوميت مسمّى، ولو الشجرة وسخة وقت الرجوع نرجّع من نسخة كاملة مش بـreset.
# الاستخدام:
#   check-deploy-guards.sh <TREE> dirty [--backup]   # قبل أي تعديل على الشجرة · بينسخ الشجرة كاملة
#   check-deploy-guards.sh <TREE> rollback           # بعد الcheckout — هدف الرجوع من الشجرة الجديدة
# خروج 0 = عدّت · 2 = مرفوض (والسبب مطبوع) · 3 = مش قادر أنفّذ
set -uo pipefail
TREE="${1:?TREE}"; MODE="${2:?MODE}"; OPT="${3:-}"
[ -d "$TREE" ] || { echo "GUARDS_FAIL reason=no_tree tree=$TREE"; exit 2; }
[ -d "$TREE/.git" ] || { echo "GUARDS_FAIL reason=no_git tree=$TREE"; exit 2; }

if [ "$MODE" = "dirty" ]; then
  DIRTY=$(git -C "$TREE" status --porcelain 2>/dev/null)
  if [ -n "$DIRTY" ]; then
    echo "DEPLOY_REFUSED_DIRTY_TREE — الشجرة فيها تعديلات مش في git (ممنوع نشر وممنوع reset):"
    printf '%s\n' "$DIRTY" | head -5
    exit 2
  fi
  echo "GUARDS_OK dirty=0 head=$(git -C "$TREE" rev-parse --short HEAD)"
  if [ "$OPT" = "--backup" ]; then
    # أمر-٣١٢: نسخ الشجرة بره مساحة الحساب (الكوتا بتتحسب على /home/u203575446 بس).
    # لو المسار الخارجي مش قابل للكتابة، بنسقط على مجلد النسخ المحلي وبنقولها بالاسم.
    TREEBK_DIR="${TREEBK_DIR:-/var/tmp/diziel-tree-backups}"
    if ! mkdir -p "$TREEBK_DIR" 2>/dev/null || ! [ -w "$TREEBK_DIR" ]; then
      TREEBK_DIR="/home/u203575446/private-backups-diziel"; echo "tree_backup_dir=fallback_inside_quota dir=$TREEBK_DIR"
    else
      echo "tree_backup_dir=$TREEBK_DIR"
    fi
    BK="$TREEBK_DIR/pre-deploy-tree-$(git -C "$TREE" rev-parse --short HEAD 2>/dev/null || echo none)-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
    if ! tar -czf "$BK" --exclude=./node_modules --exclude=./ops-data -C "$TREE" . 2>/dev/null; then
      echo "GUARDS_FAIL reason=tree_backup_failed"; exit 3
    fi
    echo "tree_backup=$BK"
  fi
  exit 0
fi

if [ "$MODE" = "rollback" ]; then
  RB=$(grep -v '^#' "$TREE/ops/rollback-target.txt" 2>/dev/null | tr -d '[:space:]' | head -1)
  case "$RB" in ''|*[!0-9a-f]*) echo "DEPLOY_REFUSED_NO_ROLLBACK_TARGET — ops/rollback-target.txt ناقص أو مش sha"; exit 2;; esac
  [ "${#RB}" -eq 40 ] || { echo "DEPLOY_REFUSED_NO_ROLLBACK_TARGET — الطول ${#RB} مش ٤٠"; exit 2; }
  git -C "$TREE" cat-file -e "${RB}^{commit}" 2>/dev/null || { echo "DEPLOY_REFUSED_NO_ROLLBACK_TARGET — الكوميت $RB مش موجود"; exit 2; }
  echo "GUARDS_OK rollback_sha=$RB"
  exit 0
fi

echo "GUARDS_FAIL reason=bad_mode mode=$MODE"; exit 3
