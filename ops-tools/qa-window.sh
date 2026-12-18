#!/bin/bash
# نافذة QA للتيست: فتح وقفل من قالب مرجعي واحد في الريبو — مش من الملف الحالي على السيرفر.
# الاستخدام: qa-window.sh open <دقائق> | qa-window.sh close
# الفتح: بيحط نسخة متجردة من Basic Auth، وبيشغّل مؤقت بيقفل لوحده.
# القفل: بيرجّع القالب المحمي، وبعدها يتحقق بـ~/.dz-security/htverify.sh (٥ محاولات، قراءة بس) قبل ما يحكم. لو مش متحقق يكتب QA_RESTORE_BAD.
set -u
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
APP=test
DOM=$HOME/domains/test.diziel.app
H=$DOM/public_html/.htaccess
TPL=$DOM/nodejs/ops/htaccess-protected.conf
MD5F=$DOM/nodejs/ops/htaccess-protected.md5
LOG=$HOME/private-backups-diziel/qa-window.log
URL=https://test.diziel.app/
log(){ echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$LOG"; }
code(){ curl -s -o /dev/null -w '%{http_code}' "$URL${1:-}"; }

case "${1:-}" in
  open)
    MINS=${2:-20}
    [ -f "$TPL" ] || { log "QA_OPEN_FAILED no_template $TPL"; exit 1; }
    cp "$H" "$HOME/private-backups-diziel/htaccess-test-$(date -u +%Y%m%dT%H%M%SZ)" 2>/dev/null || true
    python3 - "$H" <<'PY'
import sys
p=sys.argv[1]; s=open(p,encoding='utf-8',errors='replace').read()
out=[l for l in s.split('\n') if not l.strip().lower().startswith(("authtype","authname","authuserfile","require valid-user"))]
open(p,'w',encoding='utf-8').write('\n'.join(out))
PY
    chmod 644 "$H"
    # نفس مشكلة القفل بالعكس: السيرفر بياخد ثواني يطبّق الملف، فمش ناحية واحدة.
    # ٤٠ ثانية سقف، وبنقيس / و/staff/ الاتنين لازم 200.
    N=0; C=""; S=""; START=$(date -u +%s)
    while : ; do
      N=$((N+1)); C=$(code); S=$(code "/staff/")
      EL=$(( $(date -u +%s) - START ))
      log "QA_OPEN_TRY n=$N elapsed=${EL}s code=$C staff=$S"
      if [ "$C" = "200" ] && [ "$S" = "200" ]; then break; fi
      if [ "$EL" -ge 40 ]; then break; fi
      sleep 1
    done
    log "QA_WINDOW_OPEN dur=${MINS}min code=$C staff=$S tries=$N by=qa-window"
    if [ "$C" != "200" ] || [ "$S" != "200" ]; then log "QA_OPEN_BAD code=$C staff=$S tries=$N"; exit 1; fi
    # مؤقتات الفتح القديمة لازم تتقتل، وإلا مؤقت قديم يقفل النافذة قبل ميعادها
    # (حصل 2026-12-18: فتح 12 دقيقة اتقفل بعد دقيقتين بمؤقت فتح قديم).
    PIDF=$HOME/private-backups-diziel/qa-timer.pid
    [ -f "$PIDF" ] && kill "$(cat "$PIDF")" 2>/dev/null
    pkill -f "bash -c sleep .*qa-window" 2>/dev/null
    rm -f "$PIDF"; sleep 0.3
    nohup bash -c "sleep $((MINS*60)); bash \"$0\" close" >/dev/null 2>&1 &
    echo $! > "$PIDF"
    log "QA_TIMER_ARMED closes_in=$((MINS*60))s"
    ;;
  close)
    [ -f "$TPL" ] || { log "QA_RESTORE_BAD no_template"; exit 1; }
    cp "$TPL" "$H" && chmod 644 "$H"
    WANT=$(cat "$MD5F" 2>/dev/null | tr -d '[:space:]')
    HV=$HOME/.dz-security/htverify.sh
    if [ -x "$HV" ]; then
      # فحص وكيل الأمن (قراءة بس): / و/app/client/ و/staff/ لازم 401 و/api/health 200.
      OUT=$(bash "$HV" --want "$WANT" --tries 5 --gap 1 2>&1)
      printf '%s\n' "$OUT" | while IFS= read -r l; do log "HTVERIFY $l"; done
      case "$OUT" in
        *VERIFIED*) log "QA_WINDOW_CLOSED $(printf '%s' "$OUT" | grep VERIFIED | tail -1)"; exit 0;;
      esac
      # السيرفر ساعات بياخد ~١٧ ثانية يطبّق الملف — محاولة تانية أطول قبل الحكم بالفشل.
      OUT2=$(bash "$HV" --want "$WANT" --tries 12 --gap 2 2>&1)
      printf '%s\n' "$OUT2" | while IFS= read -r l; do log "HTVERIFY2 $l"; done
      case "$OUT2" in
        *VERIFIED*) log "QA_WINDOW_CLOSED $(printf '%s' "$OUT2" | grep VERIFIED | tail -1)"; exit 0;;
      esac
      log "QA_RESTORE_BAD $(printf '%s' "$OUT2" | tail -1) want=$WANT"
      exit 1
    fi
    # احتياطي لو htverify مش موجود: نفس الفحص جوه السكربت.
    START=$(date -u +%s); N=0; GOT=""; C=""
    while : ; do
      N=$((N+1)); GOT=$(md5sum "$H" | cut -d' ' -f1); C=$(code)
      EL=$(( $(date -u +%s) - START ))
      log "QA_RESTORE_TRY n=$N elapsed=${EL}s md5=$GOT want=$WANT code=$C"
      if [ "$GOT" = "$WANT" ] && [ "$C" = "401" ]; then
        log "QA_WINDOW_CLOSED md5=$GOT code=$C tries=$N elapsed=${EL}s"; exit 0
      fi
      if [ "$EL" -ge 45 ]; then break; fi
      if [ "$N" -lt 3 ]; then sleep 1; else sleep 2; fi
    done
    log "QA_RESTORE_BAD md5=$GOT want=$WANT code=$C tries=$N elapsed=$(( $(date -u +%s) - START ))s"
    exit 1
    ;;
  *)
    echo "usage: $0 open <minutes> | $0 close"; exit 2;;
esac
