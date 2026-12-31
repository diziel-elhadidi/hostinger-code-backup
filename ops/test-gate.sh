#!/bin/bash
# ops/test-gate.sh — بوابة التيست (٢٣ ديسمبر ٢٠٢٦، أمر main)
#
# العيبين اللي البوابة دي بتقفلهم:
#  ١) التايم أوت كان ١٥ ثانية ثابتة لكل ملف. ملفات سليمة بتاخد ٢٠–٤٥ ثانية كانت بتبان «معلّقة»،
#     فـ rc=124 كان بيخلط عطل حقيقي بقياس قصير. (TIMEOUT-15S-FIXED-BUDGET)
#  ٢) test/known-fails.txt كان مكتوب ومفيش أي حاجة في الريبو بتقراه — القايمة كانت توثيق مش بوابة.
#
# القواعد:
#  A) known-fails.txt = فشل فحص حقيقي مستقر. البوابة بتسمح بيه (دين قديم). القايمة بتنقص بس.
#  B) timeout-class.txt = فئة غير مقاسة (rc=124). **مش مسموح تتعدى كنجاح.**
#     - ملف فيها رجّع rc=0  ⇒ اتقاس وبقى ناجح ⇒ بيتشال منها تلقائيًا.
#     - ملف فيها رجّع rc=124 ⇒ UNMEASURED ⇒ البوابة تقفل.
#  C) ملف مش في أي قايمة رجّع rc=124 ⇒ FAIL. التعليق مش نجاح.
#  D) أي rc تاني غير صفر ⇒ FAIL، إلا لو الملف في known-fails.
#
# الإثبات (.gate-pass.json) بيتولّد من الران نفسه، ومحتواه:
#  sha · head · porcelain قبل/بعد · sha256 للقايمتين · لكل ملف rc/الوقت/✓/✗ · وقت الران ·
#  وsha256 للملف كله في آخره. أي تعديل يدوي في الإثبات يبقى مكشوف.
#
# الاستخدام: ops/test-gate.sh [--budget 60] [--no-removals] [--only a.test.js] [--no-proof] [--dry-run]
# الخروج: 0 = عدّت، 1 = مقفولة، 2 = خطأ استخدام/بيئة.
set -uo pipefail

BUDGET=60
REMOVALS=1
PROOF=1
ONLY=""
DRY=0
PROOF_FILE="${GATE_PROOF_FILE:-/home/u203575446/private-backups-diziel/.gate-pass.json}"
LOG="${GATE_LOG:-/home/u203575446/private-backups-diziel/test-gate.log}"

while [ $# -gt 0 ]; do
  case "$1" in
    --budget) BUDGET="${2:-60}"; shift 2 ;;
    --no-removals) REMOVALS=0; shift ;;
    --no-proof) PROOF=0; shift ;;
    --proof-file) PROOF_FILE="${2:?}"; shift 2 ;;
    --only) ONLY="${2:-}"; shift 2 ;;
    --dry-run) DRY=1; shift ;;   # TIMEOUT-15S-FIXED-BUDGET: يطبع ميزانية كل ملف من غير تشغيل
    -h|--help) sed -n '2,25p' "$0"; exit 0 ;;
    *) echo "UNKNOWN_ARG $1"; exit 2 ;;
  esac
done
case "$BUDGET" in ''|*[!0-9]*) echo "BAD_BUDGET $BUDGET"; exit 2 ;; esac
[ "$BUDGET" -ge 15 ] || { echo "BAD_BUDGET_TOO_SMALL $BUDGET"; exit 2; }
# 2026-12-25 (أمر main): python3 مش على PATH على السيرفر (Hostinger بتحطه في /opt/alt).
# بنعمل shim اسمه python3 في /tmp وبنحطه أول الـPATH — مفيش فحص اتغيّر ومفيش skip.
if ! command -v python3 >/dev/null 2>&1; then
  for _p in /opt/alt/python311/bin/python3.11 /opt/alt/python38/bin/python3.8 /opt/alt/python37/bin/python3.7 /opt/cloudlinux/venv/bin/python3; do
    [ -x "$_p" ] || continue
    mkdir -p /tmp/dz-pyshim && ln -sfn "$_p" /tmp/dz-pyshim/python3
    PATH="/tmp/dz-pyshim:$PATH"; export PATH
    echo "PYTHON3_SHIM $_p"
    break
  done
fi
command -v python3 >/dev/null || { echo "NO_PYTHON3"; exit 2; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)" || exit 2
cd "$ROOT" || exit 2
[ -d test ] || { echo "NO_TEST_DIR $ROOT/test"; exit 2; }
[ -f server.js ] || { echo "NOT_A_DIZIEL_TREE $ROOT"; exit 2; }
KNOWN="test/known-fails.txt"; TOC="test/timeout-class.txt"; ENVU="test/env-unmeasurable.txt"
[ -f "$KNOWN" ] || { echo "MISSING $KNOWN"; exit 2; }
[ -f "$TOC" ]   || { echo "MISSING $TOC"; exit 2; }
[ -f "$ENVU" ] || { echo "MISSING $ENVU"; exit 2; }

# 2026-12-23 (أمر-٢٤٥، موافقة محمد 230327450): البوابة بتشغّل التيستات من نسخة جوه test.diziel.app،
# والنسخة بلا .git — فالكوميت بييجي من GATE_SHA اللي بيمرّره deploy-guarded.sh من الشجرة الحقيقية.
SHA="${GATE_SHA:-$(git rev-parse HEAD 2>/dev/null || echo nogit)}"
git status --porcelain 2>/dev/null | sed "s/^...//" | sort > /tmp/tg-pending.txt || true
DIRTY_BEFORE=$(git status --porcelain 2>/dev/null | wc -l)
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
TMPD=$(mktemp -d) || exit 2
# 2026-12-23 (أمر-٢٤٦، موافقة محمد 230339354): قالب السكيما اللي db.js بياخده للتيستات.
# المشكلة: db.js بيعمل existsSync على /tmp/dz-schema-template.db وبينسخه — وملف **فاضي ٠ بايت**
# بيعدّي الفحص، فالتيستات تقرا قاعدة فاضية وتعدّي أو تفشل غلط. ده بيسقط مصداقية البوابة كلها.
# الحل: القالب بيتولّد من schema.sql في كل ران، وعدد جدوله لازم يساوي عدد CREATE TABLE في
# schema.sql. لو التوليد فشل أو العدد مش مطابق ⇒ البوابة **ترفض** الران (مفيش ران على قالب مش موثوق).
SCHEMA_TPL="${DZ_SCHEMA_TEMPLATE:-/tmp/dz-schema-template.db}"
if ! node "$ROOT/ops/schema-template.js" "$ROOT/schema.sql" "$TMPD/template.db" > "$TMPD/tpl.out" 2>&1; then
  echo "GATE_REFUSED_SCHEMA_TEMPLATE (توليد القالب فشل أو عدد الجداول مش مطابق لـschema.sql)"
  tail -3 "$TMPD/tpl.out"; exit 1
fi
TPL_LINE=$(tail -1 "$TMPD/tpl.out")
cp -f "$TMPD/template.db" "$SCHEMA_TPL.tmp.$$" && mv -f "$SCHEMA_TPL.tmp.$$" "$SCHEMA_TPL" \
  || { echo "GATE_REFUSED_SCHEMA_TEMPLATE (مش قادر أكتب $SCHEMA_TPL)"; exit 1; }
echo "GATE_SCHEMA_TEMPLATE=$SCHEMA_TPL $TPL_LINE"

trap 'rm -rf "$TMPD"' EXIT
log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >> "$LOG" 2>/dev/null || true; }

names_of() { sed -e 's/#.*//' -e 's/[[:space:]]//g' "$1" | grep -v '^$' | sort -u; }
names_of "$KNOWN" > "$TMPD/known" || true
names_of "$TOC"   > "$TMPD/toc"   || true
# env-unmeasurable.txt: سطر بصيغة  file|REASON_CODE|الدليل — السبب والدليل إلزاميين
awk -F"|" '!/^#/ && NF>=2 {gsub(/^[ \t]+|[ \t]+$/,"",$1); if ($1!="") print $1"\t"$2"\t"$3}' "$ENVU" > "$TMPD/envu" || true

if [ -n "$ONLY" ]; then
  printf '%s\n' "$ONLY" | tr ',' '\n' | sed 's/[[:space:]]//g' | grep -v '^$' | sort -u > "$TMPD/run"
else
  ( cd test && ls -1 2>/dev/null ) | grep -E '\.(test|check)\.(js|cjs)$' | sort -u > "$TMPD/run"
fi
TOTAL=$(wc -l < "$TMPD/run")
[ "$TOTAL" -gt 0 ] || { echo "NO_TEST_FILES_IN $ROOT/test"; exit 2; }

echo "GATE_ROOT=$ROOT"
echo "GATE_SHA=$SHA"
echo "GATE_BUDGET=${BUDGET}s"
echo "GATE_FILES=$TOTAL"
echo "GATE_DIRTY_BEFORE=$DIRTY_BEFORE"

# TIMEOUT-15S-FIXED-BUDGET (٢٨ ديسمبر ٢٠٢٦): الميزانية بتتحسب لكل ملف من مكان واحد.
# الافتراضي = --budget، والملفات البطيئة بطبعها ليها سطر في test/slow-tests.txt بسبب مكتوب.
budget_for() {
  local f="$1" b="$BUDGET" sb
  if [ -f test/slow-tests.txt ]; then
    sb=$(awk -v f="$f" '$1==f && $1 !~ /^#/ {print $2; exit}' test/slow-tests.txt)
    case "${sb:-}" in ''|*[!0-9]*) ;; *) b="$sb" ;; esac
  fi
  printf '%s' "$b"
}

if [ "$DRY" -eq 1 ]; then
  while IFS= read -r f; do [ -z "$f" ] && continue; printf 'BUDGET\t%s\t%s\n' "$f" "$(budget_for "$f")"; done < "$TMPD/run"
  exit 0
fi

log "START sha=$SHA files=$TOTAL budget=$BUDGET dirty=$DIRTY_BEFORE"

: > "$TMPD/out"; : > "$TMPD/removed"
PASS=0; DEBT=0; FAILS=0; UNMEASURED=0; REMOVED=0; ENVCNT=0

while IFS= read -r f; do
  [ -z "$f" ] && continue
  if [ ! -f "test/$f" ]; then printf '%s\tMISSING\t0\t-\n' "$f" >> "$TMPD/out"; FAILS=$((FAILS+1)); continue; fi
  # ميزانية لكل ملف: بعض الملفات بطيئة بطبعها (سويب صياغة على ~٩٠٠ ملف) مش معلّقة.
  # test/slow-tests.txt = "<اسم الملف> <ثواني>". من غيره: الميزانية العامة.
  b=$(budget_for "$f")
  t0=$(date +%s)
  o="$TMPD/o.$$"
  timeout "$b" node "test/$f" > "$o" 2>&1 < /dev/null
  rc=$?
  dt=$(( $(date +%s) - t0 ))
  # HARNESS-ENGLISH-OK-MARKERS (٢٥ ديسمبر ٢٠٢٦): ok/x الإنجليزي كمان — ٥٤ ملف بيطبعوا بالصيغة دي
  oks=$(grep -cE '✓|^ok[[:space:]]' "$o" 2>/dev/null || true)
  xks=$(grep -cE '✗|^x[[:space:]]' "$o" 2>/dev/null || true)
  rm -f "$o"

  in_known=0; grep -qxF "$f" "$TMPD/known" && in_known=1
  in_toc=0;   grep -qxF "$f" "$TMPD/toc"   && in_toc=1
  envu_line=$(awk -F'\t' -v f="$f" '$1==f {print; exit}' "$TMPD/envu" 2>/dev/null)
  in_envu=0; [ -n "$envu_line" ] && in_envu=1

  if [ "$in_envu" -eq 1 ]; then
    # قيد بيئة: مسموح بس بسبب ودليل مكتوبين. غير كده = فشل.
    ecode=$(printf '%s' "$envu_line" | cut -f2)
    edev=$(printf '%s' "$envu_line" | cut -f3-)
    if [ -z "$ecode" ] || [ -z "$edev" ]; then
      printf '%s\tFAIL_ENVU_NO_EVIDENCE\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out"; FAILS=$((FAILS+1))
    else
      printf '%s\tENV_UNMEASURABLE\t%s\t%s/%s\trc=%s\t%s :: %s\n' "$f" "$dt" "$oks" "$xks" "$rc" "$ecode" "$edev" >> "$TMPD/out"
      ENVCNT=$((ENVCNT+1))
    fi
  elif [ "$rc" -eq 0 ]; then
    if [ "$in_toc" -eq 1 ]; then
      printf '%s\tMEASURED_PASS\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out"
      printf '%s\n' "$f" >> "$TMPD/removed"; REMOVED=$((REMOVED+1)); PASS=$((PASS+1))
    elif [ "$in_known" -eq 1 ]; then
      printf '%s\tPASS_STILL_LISTED\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out"; PASS=$((PASS+1))
    else
      printf '%s\tPASS\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out"; PASS=$((PASS+1))
    fi
  elif [ "$rc" -eq 124 ]; then
    if [ "$in_toc" -eq 1 ]; then
      printf '%s\tUNMEASURED\t%s\t%s/%s\tbudget=%s\n' "$f" "$dt" "$oks" "$xks" "$b" >> "$TMPD/out"; UNMEASURED=$((UNMEASURED+1))
    else
      printf '%s\tFAIL_TIMEOUT_UNLISTED\t%s\t%s/%s\trc=124 budget=%s\n' "$f" "$dt" "$oks" "$xks" "$b" >> "$TMPD/out"; FAILS=$((FAILS+1))
    fi
  else
    if [ "$in_known" -eq 1 ]; then
      printf '%s\tDEBT\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out"; DEBT=$((DEBT+1))
    else
      printf '%s\tFAIL\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out"; FAILS=$((FAILS+1))
    fi
  fi
done < "$TMPD/run"

echo "--- الملفات اللي مش PASS ---"
grep -v -E '	(PASS|PASS_STILL_LISTED|DEBT|ENV_UNMEASURABLE)	' "$TMPD/out" || true
echo "--- ملخص ---"
echo "PASS=$PASS DEBT=$DEBT FAIL=$FAILS UNMEASURED=$UNMEASURED ENV_CONSTRAINT=$ENVCNT REMOVED=$REMOVED TOTAL=$TOTAL"
if [ "$ENVCNT" -gt 0 ]; then
  echo "--- مش مقاس — قيد بيئة ---"
  awk -F'\t' '$2=="ENV_UNMEASURABLE" {print "  " $1 " | " $6}' "$TMPD/out"
fi

if [ "$REMOVALS" -eq 1 ] && [ -s "$TMPD/removed" ]; then
  cp "$TOC" "$TMPD/toc-new"
  while IFS= read -r n; do
    [ -z "$n" ] && continue
    grep -vxF "$n" "$TMPD/toc-new" > "$TMPD/toc-new2" || true
    mv -f "$TMPD/toc-new2" "$TMPD/toc-new"
    echo "REMOVED_FROM_TIMEOUT_CLASS $n"; log "REMOVED_FROM_TIMEOUT_CLASS $n sha=$SHA"
  done < "$TMPD/removed"
  mv -f "$TMPD/toc-new" "$TOC" && echo "TIMEOUT_CLASS_UPDATED"
fi

BLOCKED=0
[ "$FAILS" -gt 0 ] && { echo "GATE_BLOCKED fail=$FAILS"; BLOCKED=1; }
[ "$UNMEASURED" -gt 0 ] && { echo "GATE_BLOCKED_UNMEASURED unmeasured=$UNMEASURED — فئة غير مقاسة، مش مسموح تتعدى كنجاح"; BLOCKED=1; }
RESULT=pass; [ "$BLOCKED" -eq 1 ] && RESULT=fail

DIRTY_AFTER=$(git status --porcelain 2>/dev/null | wc -l)
git status --porcelain 2>/dev/null | sed "s/^...//" | sort > "$TMPD/dirty_after" || true
comm -13 /tmp/tg-pending.txt "$TMPD/dirty_after" > "$TMPD/new_dirty" 2>/dev/null || true
NEW_DIRTY=$(wc -l < "$TMPD/new_dirty")
echo "GATE_NEW_DIRTY=$NEW_DIRTY"
[ "$NEW_DIRTY" -gt 0 ] && { echo "GATE_BLOCKED_DIRTY_RUN — الران عدّل الشجرة:"; cat "$TMPD/new_dirty"; BLOCKED=1; RESULT=fail; }
HEAD_AFTER="$(git rev-parse HEAD 2>/dev/null || echo "$SHA")"
FINISHED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "GATE_DIRTY_AFTER=$DIRTY_AFTER"

if [ "$PROOF" -eq 1 ]; then
  if false; then :; else
    GATE_ENVU_FILE="$ENVU" python3 - "$PROOF_FILE" "$SHA" "$HEAD_AFTER" "$DIRTY_BEFORE" "$DIRTY_AFTER" \
      "$KNOWN" "$TOC" "$BUDGET" "$RESULT" "$STARTED" "$FINISHED" "$ROOT" "$TMPD/out" \
      "$TMPD/new_dirty" "$([ -n "$ONLY" ] && echo 1 || echo 0)" <<'PYEOF'
import hashlib, json, os, sys
(proof, sha, head, db, da, known, toc, budget, result, started, finished, root, out,
 new_dirty, partial) = sys.argv[1:16]
envu = os.environ.get('GATE_ENVU_FILE', '')
def sha256_file(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()
files = []
with open(out, encoding='utf-8') as f:
    for line in f:
        parts = line.rstrip('\n').split('\t')
        if len(parts) < 3:
            continue
        rec = {'file': parts[0], 'status': parts[1], 'seconds': parts[2], 'pass_fail': parts[3] if len(parts) > 3 else ''}
        if len(parts) > 4:
            rec['note'] = parts[4]
        files.append(rec)
body = {
    'sha': sha, 'head': head, 'tree': root,
    'porcelain_before': int(db), 'porcelain_after': int(da),
    'budget_seconds': int(budget),
    'known_fails_sha256': sha256_file(known), 'timeout_class_sha256': sha256_file(toc),
    'env_unmeasurable_sha256': sha256_file(envu),
    'known_fails_path': os.path.relpath(known, root), 'timeout_class_path': os.path.relpath(toc, root),
    'env_unmeasurable_path': os.path.relpath(envu, root),
    'started_at': started, 'finished_at': finished, 'result': result, 'files': files,
    'partial': partial == '1',
    'new_dirty': [l for l in open(new_dirty, encoding='utf-8').read().splitlines() if l.strip()],
}
canon = json.dumps(body, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
body['self_sha256'] = hashlib.sha256(canon).hexdigest()
tmp = proof + '.tmp.%d' % os.getpid()
with open(tmp, 'w', encoding='utf-8') as f:
    json.dump(body, f, ensure_ascii=False, indent=1, sort_keys=True)
    f.write('\n')
os.chmod(tmp, 0o644)
os.replace(tmp, proof)
print('GATE_PROOF_WRITTEN %s result=%s self=%s files=%d' % (proof, result, body['self_sha256'][:16], len(files)))
PYEOF
    PRC=$?
    [ "$PRC" -eq 0 ] || { echo "GATE_PROOF_WRITE_FAILED rc=$PRC"; BLOCKED=1; RESULT=fail; }
  fi
fi

log "END sha=$SHA pass=$PASS debt=$DEBT fail=$FAILS unmeasured=$UNMEASURED removed=$REMOVED blocked=$BLOCKED"
if [ "$BLOCKED" -eq 1 ]; then echo "GATE_RESULT=FAIL"; exit 1; fi
echo "GATE_RESULT=PASS"
exit 0

#!/bin/bash
# ops/test-gate.sh — بوابة التيست (٢٣ ديسمبر ٢٠٢٦، أمر main)
#
# العيبين اللي البوابة دي بتقفلهم:
#  ١) التايم أوت كان ١٥ ثانية ثابتة لكل ملف. ملفات سليمة بتاخد ٢٠–٤٥ ثانية كانت بتبان «معلّقة»،
#     فـ rc=124 كان بيخلط عطل حقيقي بقياس قصير. (TIMEOUT-15S-FIXED-BUDGET)
#  ٢) test/known-fails.txt كان مكتوب ومفيش أي حاجة في الريبو بتقراه — القايمة كانت توثيق مش بوابة.
#
# القواعد:
#  A) known-fails.txt = فشل فحص حقيقي مستقر. البوابة بتسمح بيه (دين قديم). القايمة بتنقص بس.
#  B) timeout-class.txt = فئة غير مقاسة (rc=124). **مش مسموح تتعدى كنجاح.**
#     - ملف فيها رجّع rc=0  ⇒ اتقاس وبقى ناجح ⇒ بيتشال منها تلقائيًا.
#     - ملف فيها رجّع rc=124 ⇒ UNMEASURED ⇒ البوابة تقفل.
#  C) ملف مش في أي قايمة رجّع rc=124 ⇒ FAIL. التعليق مش نجاح.
#  D) أي rc تاني غير صفر ⇒ FAIL، إلا لو الملف في known-fails.
#
# الإثبات (.gate-pass.json) بيتولّد من الران نفسه، ومحتواه:
#  sha · head · porcelain قبل/بعد · sha256 للقايمتين · لكل ملف rc/الوقت/✓/✗ · وقت الران ·
#  وsha256 للملف كله في آخره. أي تعديل يدوي في الإثبات يبقى مكشوف.
#
# الاستخدام: ops/test-gate.sh [--budget 60] [--no-removals] [--only a.test.js] [--no-proof]
# الخروج: 0 = عدّت، 1 = مقفولة، 2 = خطأ استخدام/بيئة.
set -uo pipefail

BUDGET=60
REMOVALS=1
PROOF=1
ONLY=""
PROOF_FILE="${GATE_PROOF_FILE:-/home/u203575446/private-backups-diziel/.gate-pass.json}"
LOG="${GATE_LOG:-/home/u203575446/private-backups-diziel/test-gate.log}"

while [ $# -gt 0 ]; do
  case "$1" in
    --budget) BUDGET="${2:-60}"; shift 2 ;;
    --no-removals) REMOVALS=0; shift ;;
    --no-proof) PROOF=0; shift ;;
    --proof-file) PROOF_FILE="${2:?}"; shift 2 ;;
    --only) ONLY="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,25p' "$0"; exit 0 ;;
    *) echo "UNKNOWN_ARG $1"; exit 2 ;;
  esac
done
case "$BUDGET" in ''|*[!0-9]*) echo "BAD_BUDGET $BUDGET"; exit 2 ;; esac
[ "$BUDGET" -ge 15 ] || { echo "BAD_BUDGET_TOO_SMALL $BUDGET"; exit 2; }
command -v python3 >/dev/null || { echo "NO_PYTHON3"; exit 2; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)" || exit 2
cd "$ROOT" || exit 2
[ -d test ] || { echo "NO_TEST_DIR $ROOT/test"; exit 2; }
[ -f server.js ] || { echo "NOT_A_DIZIEL_TREE $ROOT"; exit 2; }
KNOWN="test/known-fails.txt"; TOC="test/timeout-class.txt"; ENVU="test/env-unmeasurable.txt"
[ -f "$KNOWN" ] || { echo "MISSING $KNOWN"; exit 2; }
[ -f "$TOC" ]   || { echo "MISSING $TOC"; exit 2; }
[ -f "$ENVU" ] || { echo "MISSING $ENVU"; exit 2; }

SHA="$(git rev-parse HEAD 2>/dev/null || echo nogit)"
git status --porcelain 2>/dev/null | sed "s/^...//" | sort > /tmp/tg-pending.txt || true
DIRTY_BEFORE=$(git status --porcelain 2>/dev/null | wc -l)
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
TMPD=$(mktemp -d) || exit 2
trap 'rm -rf "$TMPD"' EXIT
log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >> "$LOG" 2>/dev/null || true; }

names_of() { sed -e 's/#.*//' -e 's/[[:space:]]//g' "$1" | grep -v '^$' | sort -u; }
names_of "$KNOWN" > "$TMPD/known" || true
names_of "$TOC"   > "$TMPD/toc"   || true
# env-unmeasurable.txt: سطر بصيغة  file|REASON_CODE|الدليل — السبب والدليل إلزاميين
awk -F"|" '!/^#/ && NF>=2 {gsub(/^[ \t]+|[ \t]+$/,"",$1); if ($1!="") print $1"\t"$2"\t"$3}' "$ENVU" > "$TMPD/envu" || true

if [ -n "$ONLY" ]; then
  printf '%s\n' "$ONLY" | tr ',' '\n' | sed 's/[[:space:]]//g' | grep -v '^$' | sort -u > "$TMPD/run"
else
  ( cd test && ls -1 2>/dev/null ) | grep -E '\.(test|check)\.(js|cjs)$' | sort -u > "$TMPD/run"
fi
TOTAL=$(wc -l < "$TMPD/run")
[ "$TOTAL" -gt 0 ] || { echo "NO_TEST_FILES_IN $ROOT/test"; exit 2; }

echo "GATE_ROOT=$ROOT"
echo "GATE_SHA=$SHA"
echo "GATE_BUDGET=${BUDGET}s"
echo "GATE_FILES=$TOTAL"
echo "GATE_DIRTY_BEFORE=$DIRTY_BEFORE"
log "START sha=$SHA files=$TOTAL budget=$BUDGET dirty=$DIRTY_BEFORE"

: > "$TMPD/out"; : > "$TMPD/removed"
PASS=0; DEBT=0; FAILS=0; UNMEASURED=0; REMOVED=0; ENVCNT=0

while IFS= read -r f; do
  [ -z "$f" ] && continue
  if [ ! -f "test/$f" ]; then printf '%s\tMISSING\t0\t-\n' "$f" >> "$TMPD/out"; FAILS=$((FAILS+1)); continue; fi
  # ميزانية لكل ملف: بعض الملفات بطيئة بطبعها (سويب صياغة على ~٩٠٠ ملف) مش معلّقة.
  # test/slow-tests.txt = "<اسم الملف> <ثواني>". من غيره: الميزانية العامة.
  b="$BUDGET"
  if [ -f test/slow-tests.txt ]; then
    sb=$(awk -v f="$f" '$1==f {print $2; exit}' test/slow-tests.txt)
    case "${sb:-}" in ''|*[!0-9]*) ;; *) b="$sb" ;; esac
  fi
  t0=$(date +%s)
  o="$TMPD/o.$$"
  timeout "$b" node "test/$f" > "$o" 2>&1 < /dev/null
  rc=$?
  dt=$(( $(date +%s) - t0 ))
  oks=$(grep -c '✓' "$o" 2>/dev/null || true)
  xks=$(grep -c '✗' "$o" 2>/dev/null || true)
  rm -f "$o"

  in_known=0; grep -qxF "$f" "$TMPD/known" && in_known=1
  in_toc=0;   grep -qxF "$f" "$TMPD/toc"   && in_toc=1
  envu_line=$(awk -F'\t' -v f="$f" '$1==f {print; exit}' "$TMPD/envu" 2>/dev/null)
  in_envu=0; [ -n "$envu_line" ] && in_envu=1

  if [ "$in_envu" -eq 1 ]; then
    # قيد بيئة: مسموح بس بسبب ودليل مكتوبين. غير كده = فشل.
    ecode=$(printf '%s' "$envu_line" | cut -f2)
    edev=$(printf '%s' "$envu_line" | cut -f3-)
    if [ -z "$ecode" ] || [ -z "$edev" ]; then
      printf '%s\tFAIL_ENVU_NO_EVIDENCE\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out"; FAILS=$((FAILS+1))
    else
      printf '%s\tENV_UNMEASURABLE\t%s\t%s/%s\trc=%s\t%s :: %s\n' "$f" "$dt" "$oks" "$xks" "$rc" "$ecode" "$edev" >> "$TMPD/out"
      ENVCNT=$((ENVCNT+1))
    fi
  elif [ "$rc" -eq 0 ]; then
    if [ "$in_toc" -eq 1 ]; then
      printf '%s\tMEASURED_PASS\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out"
      printf '%s\n' "$f" >> "$TMPD/removed"; REMOVED=$((REMOVED+1)); PASS=$((PASS+1))
    elif [ "$in_known" -eq 1 ]; then
      printf '%s\tPASS_STILL_LISTED\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out"; PASS=$((PASS+1))
    else
      printf '%s\tPASS\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out"; PASS=$((PASS+1))
    fi
  elif [ "$rc" -eq 124 ]; then
    if [ "$in_toc" -eq 1 ]; then
      printf '%s\tUNMEASURED\t%s\t%s/%s\tbudget=%s\n' "$f" "$dt" "$oks" "$xks" "$b" >> "$TMPD/out"; UNMEASURED=$((UNMEASURED+1))
    else
      printf '%s\tFAIL_TIMEOUT_UNLISTED\t%s\t%s/%s\trc=124 budget=%s\n' "$f" "$dt" "$oks" "$xks" "$b" >> "$TMPD/out"; FAILS=$((FAILS+1))
    fi
  else
    if [ "$in_known" -eq 1 ]; then
      printf '%s\tDEBT\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out"; DEBT=$((DEBT+1))
    else
      printf '%s\tFAIL\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out"; FAILS=$((FAILS+1))
    fi
  fi
done < "$TMPD/run"

echo "--- الملفات اللي مش PASS ---"
grep -v -E '	(PASS|PASS_STILL_LISTED|DEBT|ENV_UNMEASURABLE)	' "$TMPD/out" || true
echo "--- ملخص ---"
echo "PASS=$PASS DEBT=$DEBT FAIL=$FAILS UNMEASURED=$UNMEASURED ENV_CONSTRAINT=$ENVCNT REMOVED=$REMOVED TOTAL=$TOTAL"
if [ "$ENVCNT" -gt 0 ]; then
  echo "--- مش مقاس — قيد بيئة ---"
  awk -F'\t' '$2=="ENV_UNMEASURABLE" {print "  " $1 " | " $6}' "$TMPD/out"
fi

if [ "$REMOVALS" -eq 1 ] && [ -s "$TMPD/removed" ]; then
  cp "$TOC" "$TMPD/toc-new"
  while IFS= read -r n; do
    [ -z "$n" ] && continue
    grep -vxF "$n" "$TMPD/toc-new" > "$TMPD/toc-new2" || true
    mv -f "$TMPD/toc-new2" "$TMPD/toc-new"
    echo "REMOVED_FROM_TIMEOUT_CLASS $n"; log "REMOVED_FROM_TIMEOUT_CLASS $n sha=$SHA"
  done < "$TMPD/removed"
  mv -f "$TMPD/toc-new" "$TOC" && echo "TIMEOUT_CLASS_UPDATED"
fi

BLOCKED=0
[ "$FAILS" -gt 0 ] && { echo "GATE_BLOCKED fail=$FAILS"; BLOCKED=1; }
[ "$UNMEASURED" -gt 0 ] && { echo "GATE_BLOCKED_UNMEASURED unmeasured=$UNMEASURED — فئة غير مقاسة، مش مسموح تتعدى كنجاح"; BLOCKED=1; }
RESULT=pass; [ "$BLOCKED" -eq 1 ] && RESULT=fail

DIRTY_AFTER=$(git status --porcelain 2>/dev/null | wc -l)
git status --porcelain 2>/dev/null | sed "s/^...//" | sort > "$TMPD/dirty_after" || true
comm -13 /tmp/tg-pending.txt "$TMPD/dirty_after" > "$TMPD/new_dirty" 2>/dev/null || true
NEW_DIRTY=$(wc -l < "$TMPD/new_dirty")
echo "GATE_NEW_DIRTY=$NEW_DIRTY"
[ "$NEW_DIRTY" -gt 0 ] && { echo "GATE_BLOCKED_DIRTY_RUN — الران عدّل الشجرة:"; cat "$TMPD/new_dirty"; BLOCKED=1; RESULT=fail; }
FINISHED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "GATE_DIRTY_AFTER=$DIRTY_AFTER"

if [ "$PROOF" -eq 1 ]; then
  if false; then :; else
    GATE_ENVU_FILE="$ENVU" python3 - "$PROOF_FILE" "$SHA" "$(git rev-parse HEAD)" "$DIRTY_BEFORE" "$DIRTY_AFTER" \
      "$KNOWN" "$TOC" "$BUDGET" "$RESULT" "$STARTED" "$FINISHED" "$ROOT" "$TMPD/out" \
      "$TMPD/new_dirty" "$([ -n "$ONLY" ] && echo 1 || echo 0)" <<'PYEOF'
import hashlib, json, os, sys
(proof, sha, head, db, da, known, toc, budget, result, started, finished, root, out,
 new_dirty, partial) = sys.argv[1:16]
envu = os.environ.get('GATE_ENVU_FILE', '')
def sha256_file(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()
files = []
with open(out, encoding='utf-8') as f:
    for line in f:
        parts = line.rstrip('\n').split('\t')
        if len(parts) < 3:
            continue
        rec = {'file': parts[0], 'status': parts[1], 'seconds': parts[2], 'pass_fail': parts[3] if len(parts) > 3 else ''}
        if len(parts) > 4:
            rec['note'] = parts[4]
        files.append(rec)
body = {
    'sha': sha, 'head': head, 'tree': root,
    'porcelain_before': int(db), 'porcelain_after': int(da),
    'budget_seconds': int(budget),
    'known_fails_sha256': sha256_file(known), 'timeout_class_sha256': sha256_file(toc),
    'env_unmeasurable_sha256': sha256_file(envu),
    'known_fails_path': os.path.relpath(known, root), 'timeout_class_path': os.path.relpath(toc, root),
    'env_unmeasurable_path': os.path.relpath(envu, root),
    'started_at': started, 'finished_at': finished, 'result': result, 'files': files,
    'partial': partial == '1',
    'new_dirty': [l for l in open(new_dirty, encoding='utf-8').read().splitlines() if l.strip()],
}
canon = json.dumps(body, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
body['self_sha256'] = hashlib.sha256(canon).hexdigest()
tmp = proof + '.tmp.%d' % os.getpid()
with open(tmp, 'w', encoding='utf-8') as f:
    json.dump(body, f, ensure_ascii=False, indent=1, sort_keys=True)
    f.write('\n')
os.chmod(tmp, 0o644)
os.replace(tmp, proof)
print('GATE_PROOF_WRITTEN %s result=%s self=%s files=%d' % (proof, result, body['self_sha256'][:16], len(files)))
PYEOF
    PRC=$?
    [ "$PRC" -eq 0 ] || { echo "GATE_PROOF_WRITE_FAILED rc=$PRC"; BLOCKED=1; RESULT=fail; }
  fi
fi

log "END sha=$SHA pass=$PASS debt=$DEBT fail=$FAILS unmeasured=$UNMEASURED removed=$REMOVED blocked=$BLOCKED"
if [ "$BLOCKED" -eq 1 ]; then echo "GATE_RESULT=FAIL"; exit 1; fi
echo "GATE_RESULT=PASS"
exit 0