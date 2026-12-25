#!/bin/bash
# ops/gate-proof.sh — إثبات بوابة النشر (٢٣ ديسمبر ٢٠٢٦، أمر main)
#
# المشكلة الأصلية: ops/deploy-guarded.sh كان بيسأل على متغيّر بيئة (GATE_PASSED=1) قبل ما ينشر.
# أي حد يصدّر المتغيّر بيفتح البوابة — يعني البوابة كانت لافتة مش بوابة.
#
# المبدأ: الإثبات بيتولّد من **الران نفسه** (ops/test-gate.sh) مش يتكتب بالإيد، ومحتواه:
#   sha · head · porcelain قبل/بعد · sha256 للقايمتين · لكل ملف rc/الوقت/✓/✗ · وقت الران ·
#   وsha256 للملف كله في آخره (self_sha256). أي تعديل يدوي في الإثبات يبقى مكشوف.
#
#   gate-proof.sh write  <sha> <pass|fail> [detail-json]      # كتابة بسيطة (قديمة)
#   gate-proof.sh verify <sha> [max_age_hours] [tree]         # التحقق الكامل
#
# verify بيفشل (exit 1) لو:
#   - مفيش إثبات، أو sha مختلف، أو result != pass، أو الإثبات أقدم من max_age_hours
#   - self_sha256 مش مطابق (تعديل يدوي)
#   - ولو اتحدد tree: HEAD != sha · porcelain مش فاضي · sha256 القايمتين مختلف عن اللي في الشجرة
set -uo pipefail
PROOF="${GATE_PROOF_FILE:-/home/u203575446/private-backups-diziel/.gate-pass.json}"
CMD="${1:-}"; shift || true
PY="$(command -v python3 || true)"
# 2026-12-25 (أمر main): python3 مش على PATH الافتراضي على السيرفر (Hostinger بتحطه في /opt/alt).
# الفحص نفسه ما اتغيّرش — بس المسار بيتلاقى. مفيش skip ومفيش تليين.
# GATE_PROOF_PY_FALLBACK
if [ -z "$PY" ]; then
  for _c in /opt/alt/python311/bin/python3.11 /opt/alt/python38/bin/python3.8 /opt/alt/python37/bin/python3.7 /opt/cloudlinux/venv/bin/python3; do
    [ -x "$_c" ] && { PY="$_c"; break; }
  done
fi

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
    WANT="${1:-}"; MAXH="${2:-6}"; TREE="${3:-}"
    if [ -z "$WANT" ]; then echo "usage: gate-proof.sh verify <sha> [max_age_hours] [tree]"; exit 2; fi
    [ -z "$PY" ] && { echo "GATE_PROOF_NO_PYTHON"; exit 1; }
    "$PY" - "$PROOF" "$WANT" "$MAXH" "$TREE" <<'PYEOF'
import hashlib, json, os, subprocess, sys, datetime
p, want, maxh, tree = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]

def fail(msg):
    print(msg); sys.exit(1)

if not os.path.isfile(p):
    fail('GATE_PROOF_MISSING ' + p)
try:
    d = json.load(open(p, encoding='utf-8'))
except Exception as e:
    fail('GATE_PROOF_UNREADABLE ' + str(e))

# ---- ١) النتيجة والـsha ----
if str(d.get('result', '')) != 'pass':
    fail('GATE_PROOF_NOT_PASS result=%s' % d.get('result'))
if str(d.get('sha', '')) != want:
    fail('GATE_PROOF_SHA_MISMATCH proof=%s want=%s' % (d.get('sha'), want))
if str(d.get('head', '')) != want:
    fail('GATE_PROOF_HEAD_MISMATCH proof_head=%s want=%s' % (d.get('head'), want))

# ---- ٢) العمر ----
try:
    at = datetime.datetime.strptime(str(d.get('finished_at') or d.get('at')), '%Y-%m-%dT%H:%M:%SZ')
except Exception as e:
    fail('GATE_PROOF_BAD_TIME ' + str(e))
age_h = (datetime.datetime.utcnow() - at).total_seconds() / 3600.0
if age_h > maxh:
    fail('GATE_PROOF_STALE age_h=%.2f max=%.2f' % (age_h, maxh))
if age_h < -0.2:
    fail('GATE_PROOF_FUTURE age_h=%.2f' % age_h)

# ---- ٣) التوقيع الذاتي (أي تعديل يدوي يبان) ----
self_want = str(d.pop('self_sha256', '') or '')
files = d.get('files')
if not isinstance(files, list):
    fail('GATE_PROOF_NO_FILES (إثبات بلا قياس ملفات)')
if not self_want:
    fail('GATE_PROOF_NO_SELF_HASH')
canon = json.dumps(d, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
self_have = hashlib.sha256(canon).hexdigest()
if self_have != self_want:
    fail('GATE_PROOF_TAMPERED self=%s have=%s' % (self_want[:16], self_have[:16]))

# ---- ٤) الران نفسه ما غيّرش الشجرة (التعديلات الجديدة = صفر) ----
new_dirty = [x for x in (d.get('new_dirty') or []) if str(x).strip()]
if new_dirty:
    fail('GATE_PROOF_RUN_DIRTIED_TREE n=%d first=%s' % (len(new_dirty), new_dirty[0][:80]))
# ران جزئي (--only) مش إثبات نشر — لازم يتأكد منه صريح
if d.get('partial'):
    if os.environ.get('GATE_ALLOW_PARTIAL') != '1':
        fail('GATE_PROOF_PARTIAL (ران جزئي مش إثبات نشر كامل)')
    print('GATE_PROOF_PARTIAL_ALLOWED')

# ---- ٥) الشجرة اللي هتنشر: نفس الـsha، نضيفة، والقايمتين زي ما اتقاسوا ----
if tree:
    def sh(cmd):
        return subprocess.run(cmd, cwd=tree, capture_output=True, text=True).stdout.strip()
    head = sh(['git', 'rev-parse', 'HEAD'])
    if head != want:
        fail('GATE_PROOF_TREE_SHA_MISMATCH tree_head=%s want=%s' % (head[:12], want[:12]))
    dirty = [l for l in sh(['git', 'status', '--porcelain']).splitlines() if l.strip()]
    if dirty:
        fail('GATE_PROOF_TREE_DIRTY n=%d first=%s' % (len(dirty), dirty[0][:80]))
    for key, rel in (('known_fails_sha256', d.get('known_fails_path')), ('timeout_class_sha256', d.get('timeout_class_path')), ('env_unmeasurable_sha256', d.get('env_unmeasurable_path'))):
        if not rel:
            fail('GATE_PROOF_NO_PATH ' + key)
        fp = os.path.join(tree, rel)
        if not os.path.isfile(fp):
            fail('GATE_PROOF_LIST_MISSING ' + fp)
        h = hashlib.sha256(open(fp, 'rb').read()).hexdigest()
        if h != str(d.get(key, '')):
            fail('GATE_PROOF_LIST_CHANGED %s proof=%s tree=%s' % (rel, str(d.get(key, ''))[:16], h[:16]))

# ---- ٦) مفيش فئة غير مقاسة ولا فشل في القياس ----
bad = [f for f in files if f.get('status') in ('UNMEASURED', 'FAIL', 'FAIL_TIMEOUT_UNLISTED', 'MISSING', 'FAIL_ENVU_NO_EVIDENCE')]
if bad:
    fail('GATE_PROOF_HAS_BAD n=%d first=%s(%s)' % (len(bad), bad[0].get('file'), bad[0].get('status')))

envu = [f for f in files if f.get('status') == 'ENV_UNMEASURABLE']
if envu:
    print('GATE_PROOF_ENV_CONSTRAINT n=%d (مش مقاس — قيد بيئة، بالدليل في الإثبات)' % len(envu))
    for f in envu:
        print('  - %s :: %s' % (f.get('file'), f.get('note', '')))
print('GATE_PROOF_OK sha=%s age_h=%.2f files=%d self=%s' % (want[:12], age_h, len(files), self_want[:12]))
sys.exit(0)
PYEOF
    exit $?
    ;;
  *)
    echo "usage: gate-proof.sh write|verify"; exit 2;;
esac
