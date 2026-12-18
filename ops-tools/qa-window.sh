#!/bin/bash
# نافذة QA للتيست: فتح وقفل من قالب مرجعي واحد في الريبو — مش من الملف الحالي على السيرفر.
# الاستخدام: qa-window.sh open <دقائق> | qa-window.sh close
# الفتح: بيحط نسخة متجردة من Basic Auth، وبيشغّل مؤقت بيقفل لوحده.
# القفل: بيرجّع القالب المحمي، ويتحقق من md5 ومن 401 في ٣ محاولات سريعة وبعدها لحد ٤٥ ثانية (السيرفر بيتأخر في قراية الملف)، ولو مش مطابق يكتب QA_RESTORE_BAD.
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
    C=$(code)
    log "QA_WINDOW_OPEN dur=${MINS}min code=$C by=qa-window"
    [ "$C" = "200" ] || { log "QA_OPEN_BAD code=$C"; exit 1; }
    nohup bash -c "sleep $((MINS*60)); bash \"$0\" close" >/dev/null 2>&1 &
    log "QA_TIMER_ARMED closes_in=$((MINS*60))s"
    ;;
  close)
    [ -f "$TPL" ] || { log "QA_RESTORE_BAD no_template"; exit 1; }
    cp "$TPL" "$H" && chmod 644 "$H"
    WANT=$(cat "$MD5F" 2>/dev/null | tr -d '[:space:]')
    START=$(date -u +%s); N=0; GOT=""; C=""
    # الـPassenger/LiteSpeed بياخد ثواني طويلة يقرا الـ.htaccess الجديد (مقاس 2026-12-18:
    # 200 عند +1/+2/+3 ثانية، و401 عند +17 ثانية). ٣ محاولات سريعة زي المطلوب،
    # وبعدها نكمل لحد ٤٥ ثانية بدل ما نسجّل فشل كاذب والملف مطابق.
    DEADLINE=45
    while : ; do
      N=$((N+1))
      GOT=$(md5sum "$H" | cut -d' ' -f1)
      C=$(code)
      EL=$(( $(date -u +%s) - START ))
      log "QA_RESTORE_TRY n=$N elapsed=${EL}s md5=$GOT want=$WANT code=$C"
      if [ "$GOT" = "$WANT" ] && [ "$C" = "401" ]; then
        log "QA_WINDOW_CLOSED md5=$GOT code=$C tries=$N elapsed=${EL}s"
        exit 0
      fi
      if [ "$EL" -ge "$DEADLINE" ]; then break; fi
      if [ "$N" -lt 3 ]; then sleep 1; else sleep 2; fi
    done
    CB=$(code "?dzqa=$(date -u +%s)")
    EL=$(( $(date -u +%s) - START ))
    log "QA_RESTORE_BAD md5=$GOT want=$WANT code=$C tries=$N elapsed=${EL}s nocache=$CB"
    exit 1
    ;;
  *)
    echo "usage: $0 open <minutes> | $0 close"; exit 2;;
esac
