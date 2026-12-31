#!/bin/bash
# ops/deploy-run-cleanup.sh — تنضيف آثار ران الرفع + رجوع آمن للشجرة.
# 2026-12-24 (أمر main): كل ران فحص كان بيسيب ~١ جيجا (نسخة gate مش بتتمسح لما الران يفشل)،
# فالحساب وصل لحد الـdown (92 من 102 جيجا). التنضيف هنا بيشتغل في **النجاح والفشل**،
# لأنه بينده من `trap ... EXIT` في ops/deploy-guarded.sh.
# ونفس الـtrap بيرجّع الشجرة على الكوميت اللي كان شغّال فعلًا (RUNNING_SHA) لو الران مخلصش بـDEPLOY_OK،
# عشان أي محاولة فاشلة مترجعش تغيّر الملفات المخدومة على برود تحت رجلين السيرفر الشغّال.
#
# الاستخدام:
#   deploy-run-cleanup.sh [--dry-run] [--done 0|1] [--running-sha SHA] [--tree DIR]
#                         [--gate-run DIR] [--keep-archive PATH] [--age-min N]
#   done=1 (نشر ناجح): نسخة الران الحالي تتمسح كمان، وكل نسخ البوابات القديمة تتمسح.
#   done=0 (ران فشل):  نسخة الران الحالي تفضل للتشخيص، والباقي الأقدم من age-min يتمسح.
# الخروج: 0 = التنضيف تم (والرجوع تم أو مش محتاج) · 1 = الرجوع كان مطلوب وفشل · 2 = وسيط غلط
set -uo pipefail

TESTROOT="${CLEANUP_TESTROOT:-/home/u203575446/domains/test.diziel.app}"
BACKUPS="${CLEANUP_BACKUPS:-/home/u203575446/private-backups-diziel}"
TREEBK_DIR="${TREEBK_DIR:-/var/tmp/diziel-tree-backups}"
AGE_MIN=360
DONE=1; RUNNING_SHA=""; TREE=""; GATE_RUN=""; KEEP_ARCHIVE=""; DRY=0

while [ $# -gt 0 ]; do
  case "$1" in
    --done)          DONE="${2:-1}"; shift 2 ;;
    --running-sha)   RUNNING_SHA="${2:-}"; shift 2 ;;
    --tree)          TREE="${2:-}"; shift 2 ;;
    --gate-run)      GATE_RUN="${2:-}"; shift 2 ;;
    --keep-archive)  KEEP_ARCHIVE="${2:-}"; shift 2 ;;
    --age-min)       AGE_MIN="${2:-360}"; shift 2 ;;
    --dry-run)       DRY=1; shift ;;
    -h|--help)       sed -n '1,14p' "$0"; exit 0 ;;
    *) echo "CLEANUP_BAD_ARG $1"; exit 2 ;;
  esac
done

# مسار آمن للمسح: تحت جذر معروف، وبشكل اسم متوقّع، ومش الجذر نفسه.
safe_target() {
  local p="$1"
  case "$p" in
    "$TESTROOT"/deploygate-?*|"$TESTROOT"/gate-?*) ;;
    /tmp/dz-src-?*|/tmp/prodtree) ;;
    *) return 1 ;;
  esac
  [ -d "$p" ] || return 1
  [ "$p" != "$TESTROOT" ] || return 1
  case "$p" in *'..'*) return 1 ;; esac
  return 0
}

bytes_of() { du -sb "$1" 2>/dev/null | awk '{print $1}' | head -1; }

CANDIDATES=()
# ١) نسخ البوابات: نجاح ⇒ كلها تتمسح (مفيش ران تاني شغّال). فشل ⇒ الكل ما عدا نسخة الران الحالي، والأقدم من AGE_MIN.
# 2026-12-25 (أمر main): الران الفاشل لازم يسيب نسخة الفحص بتاعته للأدلة — تتمسح في الران اللي بعده.
KEEP_PRE=""
if [ "$DONE" != "1" ]; then
  KEEP_PRE="$(find "$TESTROOT" -maxdepth 1 -name 'gate-*' -type d -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -1 | cut -d' ' -f2-)"
  [ -n "$KEEP_PRE" ] && echo "KEEP_PRE_RUN_DIR $KEEP_PRE"
fi
LIST1="$(mktemp)"; LIST2="$(mktemp)"
trap 'rm -f "$LIST1" "$LIST2"' EXIT
find "$TESTROOT" -maxdepth 1 \( -name 'deploygate-*' -o -name 'gate-*' \) -type d 2>/dev/null | sort > "$LIST1"
while IFS= read -r d; do
  [ -n "$d" ] || continue
  if [ "$DONE" = "1" ]; then
    safe_target "$d" && CANDIDATES+=("$d")
  else
    [ "$d" = "$GATE_RUN" ] && continue
    [ -n "$KEEP_PRE" ] && [ "$d" = "$KEEP_PRE" ] && continue
    safe_target "$d" && CANDIDATES+=("$d")
  fi
done < "$LIST1"

# ٢) نسخ كود مؤقتة على /tmp.
find /tmp -maxdepth 1 \( -name 'dz-src-*' -o -name 'prodtree' \) -type d -mmin +"$AGE_MIN" 2>/dev/null | sort > "$LIST2"
while IFS= read -r d; do
  [ -n "$d" ] || continue
  safe_target "$d" && CANDIDATES+=("$d")
done < "$LIST2"

# ٣) أرشيفات الشجرة قبل النشر: الاحتفاظ بالأحدث + أرشيف الران الحالي (هدف الرجوع).
ARCHIVES=()
# الأحدث بالأثر الزمني، ولو اتساوى (نفس الثانية) الأكبر اسمًا — أسماء الأرشيفات فيها وقت UTC فترتيبها بيفصل.
NEWEST_ARCH="$(for f in "$TREEBK_DIR"/pre-deploy-tree-*.tar.gz; do [ -f "$f" ] || continue; printf '%s\t%s\n' "$(stat -c %Y "$f" 2>/dev/null || echo 0)" "$f"; done | sort -k1,1nr -k2,2r | head -1 | cut -f2)"
for f in $(ls -t "$TREEBK_DIR"/pre-deploy-tree-*.tar.gz 2>/dev/null); do
  [ -n "$f" ] || continue
  [ "$f" = "$NEWEST_ARCH" ] && continue
  [ -n "$KEEP_ARCHIVE" ] && [ "$f" = "$KEEP_ARCHIVE" ] && continue
  case "$f" in "$TREEBK_DIR"/pre-deploy-tree-*.tar.gz) ARCHIVES+=("$f") ;; esac
done

TOTAL=0
for p in "${CANDIDATES[@]:-}"; do
  [ -n "$p" ] || continue
  B=$(bytes_of "$p"); TOTAL=$((TOTAL + ${B:-0}))
  echo "CLEANUP_CANDIDATE dir=$p bytes=${B:-0}"
done
for f in "${ARCHIVES[@]:-}"; do
  [ -n "$f" ] || continue
  B=$(stat -c %s "$f" 2>/dev/null || echo 0); TOTAL=$((TOTAL + ${B:-0}))
  echo "CLEANUP_CANDIDATE file=$f bytes=$B"
done

if [ "$DRY" = "1" ]; then
  echo "CLEANUP_DRY_OK dirs=${#CANDIDATES[@]} archives=${#ARCHIVES[@]} bytes=$TOTAL"
  exit 0
fi

N=0
for p in "${CANDIDATES[@]:-}"; do
  [ -n "$p" ] || continue
  if safe_target "$p" && rm -rf "$p"; then N=$((N + 1)); else echo "CLEANUP_FAILED path=$p"; fi
done
for f in "${ARCHIVES[@]:-}"; do
  [ -n "$f" ] || continue
  if rm -f "$f"; then N=$((N + 1)); else echo "CLEANUP_FAILED path=$f"; fi
done
echo "CLEANUP_OK removed=$N bytes=$TOTAL"

# ٤) الرجوع: ران مخلصش بـDEPLOY_OK والشجرة اتحركت ⇒ ترجع للكوميت اللي كان شغّال.
RC=0
if [ "$DONE" != "1" ]; then
  if [ -z "$RUNNING_SHA" ]; then
    echo "RESTORE_SKIPPED_NO_RUNNING_SHA — مفيش كوميت شغّال مقروء، مش هخمّن"
    RC=1
  elif [ -z "$TREE" ] || [ ! -d "$TREE/.git" ]; then
    echo "RESTORE_SKIPPED_NO_TREE tree=${TREE:-<none>}"
    RC=1
  else
    FULL="$(git -C "$TREE" rev-parse --verify --quiet "${RUNNING_SHA}^{commit}" 2>/dev/null)"
    HEAD_NOW="$(git -C "$TREE" rev-parse HEAD 2>/dev/null)"
    DIRTY="$(git -C "$TREE" status --porcelain 2>/dev/null | head -5)"
    if [ -z "$FULL" ]; then
      echo "RESTORE_SKIPPED_UNKNOWN_SHA sha=$RUNNING_SHA — الكوميت مش موجود في المستودع"
      RC=1
    elif [ "$HEAD_NOW" = "$FULL" ]; then
      echo "RESTORE_NOOP sha=$FULL — الشجرة أصلًا على الكوميت الشغّال"
    elif [ -n "$DIRTY" ]; then
      echo "RESTORE_SKIPPED_DIRTY — الشجرة فيها تعديلات، ممنوع reset --hard على سيرفر شغّال (راجع النسخة الكاملة)"
      RC=1
    else
      if git -C "$TREE" reset --hard "$FULL" >/dev/null 2>&1; then
        echo "RESTORE_OK sha=$FULL was=$HEAD_NOW"
      else
        echo "RESTORE_FAILED sha=$FULL"
        RC=1
      fi
    fi
  fi
else
  echo "RESTORE_NOT_NEEDED done=1"
fi
exit "$RC"
