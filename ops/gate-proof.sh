#!/bin/bash
# ops/gate-proof.sh — إثبات بوابة النشر (٢٣ ديسمبر ٢٠٢٦، أمر main)
#
# المشكلة: ops/deploy-guarded.sh كان بيسأل على متغيّر بيئة (GATE_PASSED=1) قبل ما ينشر.
# أي حد يصدّر المتغيّر بيفتح البوابة — يعني البوابة كانت لافتة مش بوابة، وآخر نشرتين
# (أمر-١٩٠ وأمر-١٩٧) عدّوا كده من غير تشغيل run-all.
#
# الحل: البوابة نفسها بتكتب إثبات فيه الـsha اللي اتفحص ونتيجة الران؛ والغلاف بيرفض
# من غير إثبات مطابق لنفس الـsha. GATE_PASSED أقصى ما بيعمله إنه يمنع إعادة تشغيل
# البوابة لو الإثبات موجود — مش بيفتح حاجة.
#
#   gate-proof.sh write <sha> <pass|fail> [detail-json]
#   gate-proof.sh verify <sha> [max_age_hours]
set -uo pipefail
PROOF="${GATE_PROOF_FILE:-/home/u203575446/private-backups-diziel/.gate-pass.json}"
CMD="${1:-}"; shift || true
PY="$(command -v python3 || true)"

case "$CMD" in
  write)
    SHA="${1:-}"; RES="${2:-}"; DET="${3:-null}"
    if [ -z "$SHA" ] || [ -z "$RES" ]; then echo "usage: gate-proof.sh write <sha> <pass|fail> [detail-json]"; exit 2; fi
    TMP="$PROOF.tmp.$$"
    printf '{"sha":"%s","result":"%s","at":"%s","detail":%s}\n' \
      "$SHA" "$RES" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$DET" > "$TMP" || { echo "GATE_PROOF_WRITE_FAILED"; exit 2; }
    chmod 644 "$TMP" 2>/dev/null || true
    mv -f "$TMP" "$PROOF" || { echo "GATE_PROOF_WRITE_FAILED"; exit 2; }
    echo "GATE_PROOF_WRITTEN sha=$SHA result=$RES"
    exit 0
    ;;
  verify)
    WANT="${1:-}"; MAXH="${2:-6}"
    if [ -z "$WANT" ]; then echo "usage: gate-proof.sh verify <sha> [max_age_hours]"; exit 2; fi
    if [ ! -f "$PROOF" ]; then echo "GATE_PROOF_MISSING $PROOF"; exit 1; fi
    if [ -z "$PY" ]; then echo "GATE_PROOF_NO_PYTHON"; exit 1; fi
    "$PY" - "$PROOF" "$WANT" "$MAXH" <<'PYEOF'
import json, sys, datetime
p, want, maxh = sys.argv[1], sys.argv[2], float(sys.argv[3])
try:
    d = json.load(open(p, encoding='utf-8'))
except Exception as e:
    print('GATE_PROOF_UNREADABLE ' + str(e)); sys.exit(1)
if str(d.get('sha', '')) != want:
    print('GATE_PROOF_SHA_MISMATCH proof=%s want=%s' % (d.get('sha'), want)); sys.exit(1)
if str(d.get('result', '')) != 'pass':
    print('GATE_PROOF_NOT_PASS result=%s' % d.get('result')); sys.exit(1)
try:
    at = datetime.datetime.strptime(str(d['at']), '%Y-%m-%dT%H:%M:%SZ')
except Exception as e:
    print('GATE_PROOF_BAD_TIME ' + str(e)); sys.exit(1)
age = (datetime.datetime.utcnow() - at).total_seconds() / 3600.0
if age > maxh:
    print('GATE_PROOF_STALE age_h=%.1f max=%.1f' % (age, maxh)); sys.exit(1)
print('GATE_PROOF_OK sha=%s age_h=%.2f' % (want, age)); sys.exit(0)
PYEOF
    exit $?
    ;;
  *)
    echo "usage: gate-proof.sh write|verify"; exit 2;;
esac
