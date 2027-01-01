#!/usr/bin/env bash
# ops/deploy-lock.sh — قفل النشر الواحد (UJ-IT-7 · DEPLOY-NO-LOCK).
# السبب: رفعتين متزامنتين على نفس الشجرة وقّعوا الموقع ٥٠٣ أربع دقايق.
# الاستخدام: ops/deploy-guarded.sh بيعمل source للملف ده وينادي deploy_lock_acquire
# قبل بوابة الأمر وقبل أي لمس للشجرة. القفل على الـfd وبيتمسك لحد خروج العملية،
# فمفيش تحرير يدوي ومفيش قفل بيتنسى. ملف القفل بره الشجرة (private-backups-diziel)
# عشان checkout/reset ما يمسحهوش.
# متغيّرات للاختبار والتشغيل: DEPLOY_LOCK_FILE (المسار) · DEPLOY_LOCK_FD (افتراضي 9)
set -u

deploy_lock_file() { printf '%s' "${DEPLOY_LOCK_FILE:-/home/u203575446/private-backups-diziel/.deploy.lock}"; }

deploy_lock_acquire() {
  local file fd holder
  file="$(deploy_lock_file)"
  fd="${DEPLOY_LOCK_FD:-9}"
  mkdir -p "$(dirname "$file")" 2>/dev/null || true
  # فتح بلا truncate: العملية التانية ما بتمسحش pid اللي ماسك القفل
  eval "exec ${fd}>>\"\$file\"" 2>/dev/null || {
    echo "DEPLOY_REFUSED_NO_LOCKFILE: مش قادر أفتح ملف القفل: $file"
    return 9
  }
  if ! flock -n "$fd"; then
    holder="$(head -1 "$file" 2>/dev/null | tr -d '[:space:]')"
    echo "DEPLOY_REFUSED_LOCKED: فيه رفعة شغالة دلوقتي${holder:+ (pid=$holder)} — مفيش رفعتين على نفس الشجرة"
    return 9
  fi
  printf '%s\n' "$$" > "$file"
  export DEPLOY_LOCK_HELD="$file"
  return 0
}
