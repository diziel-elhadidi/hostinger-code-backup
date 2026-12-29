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
# 2026-12-29 (أمر main): نسخ البيلد بقت أرشيف عادي بدون .git، فالحارس كان بيرفض كل نشر بعد أول واحدة.
# لما مفيش .git: نفس الضمانات بتتأكد من الميرور، والباك أب tar بيتأكد إنه ينفع يترجع قبل ما يتقال عليه باك أب.
GUARD_GITDIR=""; GUARD_SHA=""
if [ -d "$TREE/.git" ]; then GUARD_GITDIR="$TREE/.git"
else
  MIRROR="${MIRROR:-/home/u203575446/hbuilds-repo.git}"
  [ -d "$MIRROR" ] || { echo "GUARDS_FAIL reason=no_git_and_no_mirror tree=$TREE"; exit 2; }
  ROOT3=$(dirname "$(dirname "$(dirname "$(readlink -f "$TREE")")")")
  GUARD_SHA=$(cat "$ROOT3/.deployed_sha" 2>/dev/null | tr -d '[:space:]')
  [ -n "$GUARD_SHA" ] || { echo "GUARDS_FAIL reason=no_deployed_sha root=$ROOT3"; exit 2; }
  git --git-dir="$MIRROR" cat-file -e "${GUARD_SHA}^{commit}" 2>/dev/null || { echo "GUARDS_FAIL reason=sha_not_in_mirror sha=$GUARD_SHA"; exit 2; }
  GUARD_GITDIR="$MIRROR"
fi
guard_git(){ if [ -n "$GUARD_SHA" ]; then GIT_INDEX_FILE="$GUARD_IDX" git --git-dir="$GUARD_GITDIR" --work-tree="$TREE" "$@"; else git -C "$TREE" "$@"; fi; }

if [ "$MODE" = "dirty" ]; then
  if [ -n "$GUARD_SHA" ]; then
    GUARD_IDX=$(mktemp) || { echo "GUARDS_FAIL reason=mktemp_idx"; exit 3; }; rm -f "$GUARD_IDX"
    GIT_INDEX_FILE="$GUARD_IDX" git --git-dir="$GUARD_GITDIR" --work-tree="$TREE" read-tree "$GUARD_SHA" 2>/dev/null || { echo "GUARDS_FAIL reason=read_tree_failed"; exit 2; }
    DIRTY=$(GIT_INDEX_FILE="$GUARD_IDX" git --git-dir="$GUARD_GITDIR" --work-tree="$TREE" diff --name-only 2>/dev/null)
    rm -f "$GUARD_IDX"
  else
    DIRTY=$(git -C "$TREE" status --porcelain 2>/dev/null)
  fi
  # 2026-12-29 (قرار محمد عبر main): /app/client/ هو بناء كود ماجيك — مستثنى من مقارنة الشجرة.
  # أي اختلاف برّه public/app/client/ = رفض زي ما هو.
  if [ -n "$DIRTY" ]; then
    DIRTY=$(printf '%s\n' "$DIRTY" | grep -v '^public/app/client/' | grep -v '^public/app/client — الشجرة فيها تعديلات مش في git (ممنوع نشر وممنوع reset):"
    printf '%s\n' "$DIRTY" | head -5
    exit 2
  fi
  if [ -n "$GUARD_SHA" ]; then echo "GUARDS_OK dirty=0 head=${GUARD_SHA:0:7} source=mirror tree_verified_byte_for_byte=1"; else echo "GUARDS_OK dirty=0 head=$(git -C "$TREE" rev-parse --short HEAD)"; fi
  if [ "$OPT" = "--backup" ]; then
    # أمان (مراجعة كلود 2026-12-24): مفيش أسرار ولا .git ولا ملفات مش متتبعة في نسخة الشجرة.
    # المصدر = الملفات المتتبعة في HEAD بس (والشجرة مضمونة نضيفة قبل السطر ده)، مع استثناء صريح للأسرار.
    umask 077
    TREEBK_DIR="${TREEBK_DIR:-/var/tmp/diziel-tree-backups}"
    if ! mkdir -p "$TREEBK_DIR" 2>/dev/null || ! [ -w "$TREEBK_DIR" ]; then
      TREEBK_DIR="/home/u203575446/private-backups-diziel"; echo "tree_backup_dir=fallback_inside_quota dir=$TREEBK_DIR"
    else
      echo "tree_backup_dir=$TREEBK_DIR"
    fi
    chmod 700 "$TREEBK_DIR" 2>/dev/null || true
    BK="$TREEBK_DIR/pre-deploy-tree-$(git -C "$TREE" rev-parse --short HEAD 2>/dev/null || echo none)-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
    LIST=$(mktemp) || { echo "GUARDS_FAIL reason=mktemp"; exit 3; }
    { if [ -n "$GUARD_SHA" ]; then git --git-dir="$GUARD_GITDIR" ls-tree -r --name-only "$GUARD_SHA"; else git -C "$TREE" ls-tree -r --name-only HEAD; fi; } 2>/dev/null \
      | grep -vE '(^|/)\.env($|\.)|(^|/)[^/]*[-_]key[^/]*$|\.pem$|(^|/)\.git($|/)|(^|/)[^/]*secret[^/]*$' > "$LIST"
    if [ ! -s "$LIST" ]; then rm -f "$LIST"; echo "GUARDS_FAIL reason=empty_file_list"; exit 3; fi
    if ! tar -czf "$BK" -C "$TREE" -T "$LIST" 2>/dev/null; then rm -f "$LIST"; echo "GUARDS_FAIL reason=tree_backup_failed"; exit 3; fi
    chmod 600 "$BK" 2>/dev/null
    EXCLUDED=$({ if [ -n "$GUARD_SHA" ]; then git --git-dir="$GUARD_GITDIR" ls-tree -r --name-only "$GUARD_SHA"; else git -C "$TREE" ls-tree -r --name-only HEAD; fi; } 2>/dev/null | grep -cE '(^|/)\.env($|\.)|(^|/)[^/]*[-_]key[^/]*$|\.pem$|(^|/)[^/]*secret[^/]*$')
    rm -f "$LIST"
    echo "tree_backup_excluded_files=$EXCLUDED"
    # باك أب مش متأكد إنه ينفع يترجع = مفيش باك أب (شرط main 2026-12-29)
    VDIR=$(mktemp -d) || { echo "GUARDS_FAIL reason=mktemp_verify"; exit 3; }
    if ! tar -xzf "$BK" -C "$VDIR" 2>/dev/null; then rm -rf "$VDIR"; echo "GUARDS_FAIL reason=tree_backup_unreadable"; exit 3; fi
    N_IN=$(tar -tzf "$BK" 2>/dev/null | grep -v "/$" | wc -l); N_OUT=$(find "$VDIR" \( -type f -o -type l \) | wc -l)
    rm -rf "$VDIR"
    [ "$N_IN" = "$N_OUT" ] && [ "$N_OUT" -gt 0 ] || { echo "GUARDS_FAIL reason=tree_backup_count_mismatch in=$N_IN out=$N_OUT"; exit 3; }
    echo "tree_backup_verified_files=$N_OUT"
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
 | grep -v '^ — الشجرة فيها تعديلات مش في git (ممنوع نشر وممنوع reset):"
    printf '%s\n' "$DIRTY" | head -5
    exit 2
  fi
  if [ -n "$GUARD_SHA" ]; then echo "GUARDS_OK dirty=0 head=${GUARD_SHA:0:7} source=mirror tree_verified_byte_for_byte=1"; else echo "GUARDS_OK dirty=0 head=$(git -C "$TREE" rev-parse --short HEAD)"; fi
  if [ "$OPT" = "--backup" ]; then
    # أمان (مراجعة كلود 2026-12-24): مفيش أسرار ولا .git ولا ملفات مش متتبعة في نسخة الشجرة.
    # المصدر = الملفات المتتبعة في HEAD بس (والشجرة مضمونة نضيفة قبل السطر ده)، مع استثناء صريح للأسرار.
    umask 077
    TREEBK_DIR="${TREEBK_DIR:-/var/tmp/diziel-tree-backups}"
    if ! mkdir -p "$TREEBK_DIR" 2>/dev/null || ! [ -w "$TREEBK_DIR" ]; then
      TREEBK_DIR="/home/u203575446/private-backups-diziel"; echo "tree_backup_dir=fallback_inside_quota dir=$TREEBK_DIR"
    else
      echo "tree_backup_dir=$TREEBK_DIR"
    fi
    chmod 700 "$TREEBK_DIR" 2>/dev/null || true
    BK="$TREEBK_DIR/pre-deploy-tree-$(git -C "$TREE" rev-parse --short HEAD 2>/dev/null || echo none)-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
    LIST=$(mktemp) || { echo "GUARDS_FAIL reason=mktemp"; exit 3; }
    { if [ -n "$GUARD_SHA" ]; then git --git-dir="$GUARD_GITDIR" ls-tree -r --name-only "$GUARD_SHA"; else git -C "$TREE" ls-tree -r --name-only HEAD; fi; } 2>/dev/null \
      | grep -vE '(^|/)\.env($|\.)|(^|/)[^/]*[-_]key[^/]*$|\.pem$|(^|/)\.git($|/)|(^|/)[^/]*secret[^/]*$' > "$LIST"
    if [ ! -s "$LIST" ]; then rm -f "$LIST"; echo "GUARDS_FAIL reason=empty_file_list"; exit 3; fi
    if ! tar -czf "$BK" -C "$TREE" -T "$LIST" 2>/dev/null; then rm -f "$LIST"; echo "GUARDS_FAIL reason=tree_backup_failed"; exit 3; fi
    chmod 600 "$BK" 2>/dev/null
    EXCLUDED=$({ if [ -n "$GUARD_SHA" ]; then git --git-dir="$GUARD_GITDIR" ls-tree -r --name-only "$GUARD_SHA"; else git -C "$TREE" ls-tree -r --name-only HEAD; fi; } 2>/dev/null | grep -cE '(^|/)\.env($|\.)|(^|/)[^/]*[-_]key[^/]*$|\.pem$|(^|/)[^/]*secret[^/]*$')
    rm -f "$LIST"
    echo "tree_backup_excluded_files=$EXCLUDED"
    # باك أب مش متأكد إنه ينفع يترجع = مفيش باك أب (شرط main 2026-12-29)
    VDIR=$(mktemp -d) || { echo "GUARDS_FAIL reason=mktemp_verify"; exit 3; }
    if ! tar -xzf "$BK" -C "$VDIR" 2>/dev/null; then rm -rf "$VDIR"; echo "GUARDS_FAIL reason=tree_backup_unreadable"; exit 3; fi
    N_IN=$(tar -tzf "$BK" 2>/dev/null | grep -v "/$" | wc -l); N_OUT=$(find "$VDIR" \( -type f -o -type l \) | wc -l)
    rm -rf "$VDIR"
    [ "$N_IN" = "$N_OUT" ] && [ "$N_OUT" -gt 0 ] || { echo "GUARDS_FAIL reason=tree_backup_count_mismatch in=$N_IN out=$N_OUT"; exit 3; }
    echo "tree_backup_verified_files=$N_OUT"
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
 || true)
  fi
  if [ -n "$DIRTY" ]; then
    echo "DEPLOY_REFUSED_DIRTY_TREE — الشجرة فيها تعديلات مش في git (ممنوع نشر وممنوع reset):"
    printf '%s\n' "$DIRTY" | head -5
    exit 2
  fi
  if [ -n "$GUARD_SHA" ]; then echo "GUARDS_OK dirty=0 head=${GUARD_SHA:0:7} source=mirror tree_verified_byte_for_byte=1"; else echo "GUARDS_OK dirty=0 head=$(git -C "$TREE" rev-parse --short HEAD)"; fi
  if [ "$OPT" = "--backup" ]; then
    # أمان (مراجعة كلود 2026-12-24): مفيش أسرار ولا .git ولا ملفات مش متتبعة في نسخة الشجرة.
    # المصدر = الملفات المتتبعة في HEAD بس (والشجرة مضمونة نضيفة قبل السطر ده)، مع استثناء صريح للأسرار.
    umask 077
    TREEBK_DIR="${TREEBK_DIR:-/var/tmp/diziel-tree-backups}"
    if ! mkdir -p "$TREEBK_DIR" 2>/dev/null || ! [ -w "$TREEBK_DIR" ]; then
      TREEBK_DIR="/home/u203575446/private-backups-diziel"; echo "tree_backup_dir=fallback_inside_quota dir=$TREEBK_DIR"
    else
      echo "tree_backup_dir=$TREEBK_DIR"
    fi
    chmod 700 "$TREEBK_DIR" 2>/dev/null || true
    BK="$TREEBK_DIR/pre-deploy-tree-$(git -C "$TREE" rev-parse --short HEAD 2>/dev/null || echo none)-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
    LIST=$(mktemp) || { echo "GUARDS_FAIL reason=mktemp"; exit 3; }
    { if [ -n "$GUARD_SHA" ]; then git --git-dir="$GUARD_GITDIR" ls-tree -r --name-only "$GUARD_SHA"; else git -C "$TREE" ls-tree -r --name-only HEAD; fi; } 2>/dev/null \
      | grep -vE '(^|/)\.env($|\.)|(^|/)[^/]*[-_]key[^/]*$|\.pem$|(^|/)\.git($|/)|(^|/)[^/]*secret[^/]*$' > "$LIST"
    if [ ! -s "$LIST" ]; then rm -f "$LIST"; echo "GUARDS_FAIL reason=empty_file_list"; exit 3; fi
    if ! tar -czf "$BK" -C "$TREE" -T "$LIST" 2>/dev/null; then rm -f "$LIST"; echo "GUARDS_FAIL reason=tree_backup_failed"; exit 3; fi
    chmod 600 "$BK" 2>/dev/null
    EXCLUDED=$({ if [ -n "$GUARD_SHA" ]; then git --git-dir="$GUARD_GITDIR" ls-tree -r --name-only "$GUARD_SHA"; else git -C "$TREE" ls-tree -r --name-only HEAD; fi; } 2>/dev/null | grep -cE '(^|/)\.env($|\.)|(^|/)[^/]*[-_]key[^/]*$|\.pem$|(^|/)[^/]*secret[^/]*$')
    rm -f "$LIST"
    echo "tree_backup_excluded_files=$EXCLUDED"
    # باك أب مش متأكد إنه ينفع يترجع = مفيش باك أب (شرط main 2026-12-29)
    VDIR=$(mktemp -d) || { echo "GUARDS_FAIL reason=mktemp_verify"; exit 3; }
    if ! tar -xzf "$BK" -C "$VDIR" 2>/dev/null; then rm -rf "$VDIR"; echo "GUARDS_FAIL reason=tree_backup_unreadable"; exit 3; fi
    N_IN=$(tar -tzf "$BK" 2>/dev/null | grep -v "/$" | wc -l); N_OUT=$(find "$VDIR" \( -type f -o -type l \) | wc -l)
    rm -rf "$VDIR"
    [ "$N_IN" = "$N_OUT" ] && [ "$N_OUT" -gt 0 ] || { echo "GUARDS_FAIL reason=tree_backup_count_mismatch in=$N_IN out=$N_OUT"; exit 3; }
    echo "tree_backup_verified_files=$N_OUT"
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
