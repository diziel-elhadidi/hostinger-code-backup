#!/bin/bash
# استرجاع .htaccess من نسخة محددة بالاسم + تحقق md5 قبل وبعد + فحص الموقع + رجوع تلقائي
# 2026-12-15: ممنوع اختيار النسخة بالـmtime — الاسم لازم يكون فيه التوقيت، والـmd5 لازم يتطابق.
set -u
HT=$HOME/domains/dashboard.diziel.app/public_html/.htaccess
code(){ curl -s -o /dev/null -w '%{http_code}' -m 15 "$1"; }
health(){ curl -s -m 15 https://dashboard.diziel.app/api/health | head -c 40; }

DRY=0
if [ "${1:-}" = "--dry-run" ]; then DRY=1; shift; fi
BAK=${1:-}; EXP=${2:-}
if [ -z "$BAK" ] || [ -z "$EXP" ]; then echo "usage: htaccess-restore.sh [--dry-run] <backup-file> <expected-md5>"; exit 64; fi
[ -f "$BAK" ] || { echo "REFUSE: backup not found: $BAK"; exit 65; }
case "$(basename "$BAK")" in
  htaccess-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z*.bak) ;;
  *) echo "REFUSE: backup name carries no timestamp: $(basename "$BAK")"; exit 65;;
esac
GOT=$(md5sum "$BAK" | cut -d' ' -f1)
[ "$GOT" = "$EXP" ] || { echo "REFUSE: md5 mismatch on $BAK (got $GOT, expected $EXP)"; exit 65; }
if [ "$DRY" = 1 ]; then echo "DRY_OK name=ok md5=ok bytes=$(stat -c %s "$BAK")"; exit 0; fi

TS=$(date -u +%Y%m%dT%H%M%SZ)
SAFE=$HOME/private-backups-diziel/htaccess-$TS-pre-restore.bak
cp "$HT" "$SAFE"; chmod 600 "$SAFE"
echo "pre_restore_copy=$SAFE md5=$(md5sum "$SAFE" | cut -d' ' -f1)"

cp "$BAK" "$HT"; chmod 644 "$HT"
NOW=$(md5sum "$HT" | cut -d' ' -f1)
if [ "$NOW" != "$EXP" ]; then
  echo "FAIL: on-disk md5 $NOW != $EXP — reverting"
  cp "$SAFE" "$HT"; chmod 644 "$HT"; exit 66
fi
sleep 8
H=$(code https://dashboard.diziel.app/); L=$(code https://dashboard.diziel.app/staff/); HL=$(health)
echo "verify: home=$H login=$L health=$HL"
OK=1
[ "$H" = "200" ] || OK=0
case "$L" in 200|302) ;; *) OK=0;; esac
case "$HL" in *'"ok":true'*) ;; *) OK=0;; esac
if [ "$OK" = 0 ]; then
  cp "$SAFE" "$HT"; chmod 644 "$HT"; sleep 6
  echo "RESTORE_FAILED reverted to pre_restore_copy; home_now=$(code https://dashboard.diziel.app/)"
  exit 67
fi
echo "RESTORED_OK md5=$NOW bytes=$(stat -c %s "$HT")"
