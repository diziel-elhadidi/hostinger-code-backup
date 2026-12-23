#!/usr/bin/env bash
# ============================================================================
# tools/rollback.sh — رجوع آمن لآخر نشر معتمد
#
# القاعدة: الشجرة الحية بتترجّع لكوميت **مسجّل في سجل النشر**، مش لأي حاجة تانية،
#         ومش بتترجّع أصلًا لو .deployed_sha مش مطابق لرأس الشجرة الحالية.
#
# الاستخدام:
#   tools/rollback.sh                 # يرجّع لآخر نشر ناجح في السجل
#   tools/rollback.sh --to <sha>      # يرجّع لكوميت معيّن (لازم يكون في السجل أو صريح)
#   tools/rollback.sh --dry-run       # يقول هيعمل إيه وبس
#
# متغيرات للاختبار (كلها ليها قيم افتراضية للإنتاج):
#   DZ_LIVE        الشجرة الحية        (افتراضي: مسار برود)
#   DZ_HB          مجلد hbuilds         (افتراضي: .../hbuilds)
#   DZ_DEPLOY_LOG  سجل النشر            (افتراضي: ~/private-backups-diziel/deploy.log)
#   DZ_HEALTH      رابط الفحص           (افتراضي: https://dashboard.diziel.app/api/health)
#   DZ_RESTART     أمر الريستارت       (افتراضي: ops/restart-guarded.sh لو موجود)
#   DZ_DRY=1       دراي رن
# ============================================================================
set -uo pipefail

LIVE="${DZ_LIVE:-/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs}"
HB="${DZ_HB:-/home/u203575446/domains/dashboard.diziel.app/hbuilds}"
DLOG="${DZ_DEPLOY_LOG:-/home/u203575446/private-backups-diziel/deploy.log}"
HEALTH="${DZ_HEALTH:-https://dashboard.diziel.app/api/health}"
DRY=0; TO=""

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --to) shift; TO="${1:-}" ;;
    -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
    *) echo "ROLLBACK_REFUSED bad_arg=$1"; exit 64 ;;
  esac
  shift
done
[ "${DZ_DRY:-0}" = "1" ] && DRY=1

say() { printf '%s\n' "$*"; }
refuse() { say "ROLLBACK_REFUSED $1"; exit 2; }

[ -d "$LIVE/.git" ] || refuse "live_tree_not_a_repo path=$LIVE"
[ -f "$HB/.deployed_sha" ] || refuse "deployed_sha_missing path=$HB/.deployed_sha"

CUR="$(tr -d '[:space:]' < "$HB/.deployed_sha")"
HEAD="$(git -C "$LIVE" rev-parse HEAD 2>/dev/null)"
[ -n "$HEAD" ] || refuse "live_head_unreadable"

# (١) الشرط اللي بيمنع الرجوع الغلط: السجل لازم يطابق الشجرة
if [ "$CUR" != "$HEAD" ]; then
  refuse "sha_mismatch deployed_sha=${CUR:0:10} live_head=${HEAD:0:10} — الشجرة اتغيّرت بره البوابة، الرجوع مش آمن"
fi

# (٢) الكوميت الهدف: من السجل الموثوق (آخر نشر بالغلاف المحروس)
if [ -z "$TO" ]; then
  [ -f "$DLOG" ] || refuse "deploy_log_missing path=$DLOG"
  TO="$(grep -F 'what=نشر بالغلاف المحروس' "$DLOG" 2>/dev/null | tail -1 | sed -n 's/.*commit=\([0-9a-f]\{7,40\}\).*/\1/p')"
  [ -n "$TO" ] || refuse "no_successful_deploy_in_log"
fi
git -C "$LIVE" rev-parse --verify --quiet "${TO}^{commit}" >/dev/null || refuse "target_not_in_repo target=$TO"
TARGET_FULL="$(git -C "$LIVE" rev-parse "${TO}^{commit}")"

if [ "$TARGET_FULL" = "$HEAD" ]; then
  say "ROLLBACK_NOOP head=${HEAD:0:10} — إنت أصلًا على الكوميت ده"
  exit 0
fi

if [ "$DRY" = "1" ]; then
  say "ROLLBACK_DRY from=${HEAD:0:10} to=${TARGET_FULL:0:10}"
  exit 0
fi

# (٣) الرجوع
git -C "$LIVE" checkout --quiet --detach "$TARGET_FULL" || refuse "checkout_failed target=${TARGET_FULL:0:10}"
NOW="$(git -C "$LIVE" rev-parse HEAD)"
[ "$NOW" = "$TARGET_FULL" ] || refuse "checkout_mismatch want=${TARGET_FULL:0:10} got=${NOW:0:10}"

# (٤) ريستارت + انتظار إقلاع + تحقق إن اللي شغال هو الهدف
RS=""
for c in "$LIVE/ops/restart-guarded.sh" "$LIVE/ops/restart.sh"; do [ -x "$c" ] && { RS="$c"; break; }; done
if [ -n "${DZ_RESTART:-}" ]; then RS="$DZ_RESTART"; fi
if [ -n "$RS" ]; then
  bash "$RS" >/tmp/rollback-restart.log 2>&1 || say "ROLLBACK_WARN restart_rc=$? (شوف /tmp/rollback-restart.log)"
else
  say "ROLLBACK_WARN no_restart_script — الشجرة اتغيّرت بس العملية لسه على الكود القديم"
fi

OK=0; for i in $(seq 1 60); do
  SHA="$(curl -s -m 3 "$HEALTH" 2>/dev/null | sed -n 's/.*"sha":"\([0-9a-f]*\)".*/\1/p')"
  [ -n "$SHA" ] && [ "${TARGET_FULL:0:${#SHA}}" = "$SHA" ] && { OK=1; break; }
  sleep 2
done
if [ "$OK" != "1" ]; then
  say "ROLLBACK_FAILED health_sha=${SHA:-none} want=${TARGET_FULL:0:10} — الشجرة رجعت بس العملية مش على الكوميت الصح"
  exit 3
fi

# (٥) تسجيل الرجوع
printf '%s\n' "$TARGET_FULL" > "$HB/.deployed_sha.tmp" && mv -f "$HB/.deployed_sha.tmp" "$HB/.deployed_sha"
say "DEPLOY_RECORD | $(date -u +%Y-%m-%dT%H:%M:%SZ) | commit=${TARGET_FULL:0:10} | base=${HEAD:0:10} | what=رجوع بأداة rollback | verify=health=${SHA}" >> "$DLOG" 2>/dev/null || true
say "ROLLBACK_OK from=${HEAD:0:10} to=${TARGET_FULL:0:10} health=${SHA}"
