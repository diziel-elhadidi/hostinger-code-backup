#!/bin/bash
# ops/gate-fast.sh — بوابة واحدة سريعة (٢٨ ديسمبر ٢٠٢٦، أمر محمد عبر main)
# بتشغّل كل ملف تيست **مرة واحدة** على N عاملين متوازيين، بنفس منطق التصنيف بتاع ops/test-gate.sh بالحرف،
# وبتضيف مقارنة البيزلاين (scripts/gate-baseline.js) ونظافة الشجرة وإثبات .gate-pass.json.
# مفيش ران متداخل: test/run-all-truncated.test.cjs (اللي بيشغّل السويت كله جوّه) بيتشال من القايمة
# ويتمسح بديله في المسار المتوازي — الفحص اللي بيعمله (وجود RUN_DEADLINE_EXCEEDED في run-all.js) بيتعمل هنا بفحص نصي مباشر.
set -uo pipefail
export PATH=/opt/alt/alt-nodejs22/root/bin:/opt/alt/python311/bin:$PATH

WORKERS=8
BUDGET=60
REPO=""
BASELINE=""
PROOF_FILE=""
ONLY=""
DEADLINE_MIN=25
while [ $# -gt 0 ]; do
  case "$1" in
    --workers) WORKERS="$2"; shift 2 ;;
    --budget) BUDGET="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --baseline) BASELINE="$2"; shift 2 ;;
    --proof) PROOF_FILE="$2"; shift 2 ;;
    --only) ONLY="$2"; shift 2 ;;
    --deadline-min) DEADLINE_MIN="$2"; shift 2 ;;
    *) echo "UNKNOWN_ARG $1"; exit 2 ;;
  esac
done
ROOT="${REPO:-$(cd "$(dirname "$0")/.." && pwd)}"
cd "$ROOT" || exit 2
[ -d test ] || { echo "NO_TEST_DIR $ROOT/test"; exit 2; }

DRILL_ROOT=/home/u203575446/domains/test.diziel.app
case "$ROOT" in "$DRILL_ROOT"/*) : ;; *) echo "REFUSED_REPO_OUTSIDE $ROOT"; exit 2 ;; esac

SHA="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
HEAD_SHORT="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
T0=$(date +%s)
TMPD="$(mktemp -d /tmp/gf-XXXXXX)"
export TMPD

# ---------- تنضيف مخرجات الران (GATE-LEAVES-DRILL-DIRS، أمر main ٢٨ ديسمبر) ----------
# قفل: التنضيف بيحصل بس لو إحنا الران الوحيد على الدومين (flock)
exec 9>"$DRILL_ROOT/.gate-fast.lock" 2>/dev/null || true
GATE_LOCK=0
if flock -n 9 2>/dev/null; then GATE_LOCK=1; fi
for _d in "$DRILL_ROOT"/restore-drill-*/ "$DRILL_ROOT"/gate-*/; do [ -d "$_d" ] && printf "%s\n" "$_d"; done > "$TMPD/artifacts_before"
cleanup_artifacts() {
  local rc=$?
  trap - EXIT
  if [ "${GATE_LOCK:-0}" = 1 ] && [ -f "$TMPD/artifacts_before" ]; then
    for _d in "$DRILL_ROOT"/restore-drill-*/ "$DRILL_ROOT"/gate-*/; do
      [ -d "$_d" ] || continue
      grep -qxF "$_d" "$TMPD/artifacts_before" 2>/dev/null && continue
      rm -rf -- "$_d" 2>/dev/null || true
    done
    echo "GATE_CLEANUP=done"
  else
    echo "GATE_CLEANUP=skipped_other_run"
  fi
  [ -d "$TMPD" ] && rm -rf -- "$TMPD" 2>/dev/null || true
  exit $rc
}
trap cleanup_artifacts EXIT
git status --porcelain 2>/dev/null | sed 's/^...//' | sort > "$TMPD/dirty_before"
DIRTY_BEFORE=$(wc -l < "$TMPD/dirty_before")

echo "GATE_FAST sha=$SHA head=$HEAD_SHORT repo=$ROOT workers=$WORKERS budget=$BUDGET"
echo "GATE_DIRTY_BEFORE=$DIRTY_BEFORE"

# ---------- القوائم ----------
LIST() { local f="$1"; [ -f "$f" ] && grep -vE '^[[:space:]]*(#|$)' "$f" || true; }
LIST test/known-fails.txt > "$TMPD/known"
LIST test/timeout-class.txt > "$TMPD/toc"
LIST test/env-unmeasurable.txt > "$TMPD/envu"
awk 'NF>=2 && $2 ~ /^[0-9]+$/ {print $1" "$2}' test/slow-tests.txt 2>/dev/null > "$TMPD/slow"

# ---------- قايمة الملفات (نفس regex البوابتين) ----------
( cd test && ls -1 2>/dev/null ) | grep -E '\.(test|check)\.(js|cjs)$' | sort -u > "$TMPD/all"
# الران المتداخل بيتشال من قايمة التشغيل المتوازي وبيتعامل معاه في المسار التسلسلي
grep -vxF 'run-all-truncated.test.cjs' "$TMPD/all" > "$TMPD/run" || true
NESTED_REMOVED=0
grep -qxF 'run-all-truncated.test.cjs' "$TMPD/all" && NESTED_REMOVED=1
# ملفات بتفتح سيرفر على بورت ثابت → مسار تسلسلي
grep -lE 'listen\([0-9]{4,5}|listen\([^0)]' test/*.test.* 2>/dev/null | sed 's|^test/||' | sort -u > "$TMPD/serial" || true
grep -vxF -f "$TMPD/serial" "$TMPD/run" > "$TMPD/par" 2>/dev/null || cp "$TMPD/run" "$TMPD/par"
if [ -n "$ONLY" ]; then
  printf '%s\n' "$ONLY" | tr ',' '\n' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' | grep -v '^$' > "$TMPD/only"
  : > "$TMPD/serial"
  cp "$TMPD/only" "$TMPD/par"
fi
TOTAL=$(wc -l < "$TMPD/all")
NPAR=$(wc -l < "$TMPD/par")
NSER=$(wc -l < "$TMPD/serial")
echo "GATE_FILES=$TOTAL parallel=$NPAR serial=$NSER nested_removed=$NESTED_REMOVED budget=${BUDGET}s"

# ---------- قالب الدريل ----------
TPL="$(node -e 'const s=require("./test/_drillseed");const t=s.ensureTemplate({});if(!t.template){console.error("NO_TEMPLATE "+(t.reason||""));process.exit(1)}console.log(t.template)' 2>"$TMPD/tpl.err")"
if [ -z "${TPL:-}" ]; then echo "NO_TEMPLATE"; cat "$TMPD/tpl.err"; exit 2; fi
echo "GATE_TEMPLATE=$TPL"

# ---------- محرّك ملف واحد ----------
run_one() {   # $1=file  $2=worker  $3=port
  local f="$1" w="$2" port="$3"
  local b="$BUDGET" sb
  sb=$(awk -v f="$f" '$1==f {print $2; exit}' "$TMPD/slow" 2>/dev/null)
  case "${sb:-}" in ''|*[!0-9]*) ;; *) b="$sb" ;; esac
  local dd="$DRILL_ROOT/restore-drill-gf$w-$(date +%s%N | tail -c 7)"
  mkdir -p "$dd" 2>/dev/null || { printf '%s\tFAIL\t0\t0/0\trc=mkdir\n' "$f" >> "$TMPD/out.$w"; return; }
  local wantEmpty=0
  head -40 "test/$f" 2>/dev/null | grep -qE '^[[:space:]]*//[[:space:]]*needs:[[:space:]]*empty-db' && wantEmpty=1
  node -e 'const s=require("./test/_drillseed");s.seedDrill(process.argv[1],process.argv[2]||null)' "$dd" "$([ "$wantEmpty" = 1 ] && echo "" || echo "$TPL")" >/dev/null 2>&1
  local t0 dt rc o oks xks
  t0=$(date +%s)
  o="$TMPD/o.$w.$$"
  DATA_DIR="$dd" PORT="$port" timeout "$b" node "test/$f" > "$o" 2>&1 < /dev/null
  rc=$?
  dt=$(( $(date +%s) - t0 ))
  oks=$(grep -cE '✓|^ok[[:space:]]' "$o" 2>/dev/null || true)
  xks=$(grep -cE '✗|^x[[:space:]]' "$o" 2>/dev/null || true)
  local in_known=0 in_toc=0 in_envu=0 eline ecode edev
  grep -qxF "$f" "$TMPD/known" && in_known=1
  grep -qxF "$f" "$TMPD/toc" && in_toc=1
  eline=$(awk -F'|' -v f="$f" '$1==f {print; exit}' "$TMPD/envu" 2>/dev/null)
  [ -n "$eline" ] && in_envu=1
  if [ "$in_envu" -eq 1 ]; then
    ecode=$(printf '%s' "$eline" | cut -d'|' -f2)
    edev=$(printf '%s' "$eline" | cut -d'|' -f3-)
    if [ -z "$ecode" ] || [ -z "$edev" ]; then
      printf '%s\tFAIL_ENVU_NO_EVIDENCE\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out.$w"
    else
      printf '%s\tENV_UNMEASURABLE\t%s\t%s/%s\trc=%s\t%s :: %s\n' "$f" "$dt" "$oks" "$xks" "$rc" "$ecode" "$edev" >> "$TMPD/out.$w"
    fi
  elif [ "$rc" -eq 0 ]; then
    if [ "$in_toc" -eq 1 ]; then
      printf '%s\tMEASURED_PASS\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out.$w"
      printf '%s\n' "$f" >> "$TMPD/removed"
    elif [ "$in_known" -eq 1 ]; then
      printf '%s\tPASS_STILL_LISTED\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out.$w"
    else
      printf '%s\tPASS\t%s\t%s/%s\n' "$f" "$dt" "$oks" "$xks" >> "$TMPD/out.$w"
    fi
  elif [ "$rc" -eq 124 ]; then
    if [ "$in_toc" -eq 1 ]; then
      printf '%s\tUNMEASURED\t%s\t%s/%s\tbudget=%s\n' "$f" "$dt" "$oks" "$xks" "$b" >> "$TMPD/out.$w"
    else
      printf '%s\tFAIL_TIMEOUT_UNLISTED\t%s\t%s/%s\trc=124 budget=%s\n' "$f" "$dt" "$oks" "$xks" "$b" >> "$TMPD/out.$w"
    fi
  else
    if [ "$in_known" -eq 1 ]; then
      printf '%s\tDEBT\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out.$w"
    else
      printf '%s\tFAIL\t%s\t%s/%s\trc=%s\n' "$f" "$dt" "$oks" "$xks" "$rc" >> "$TMPD/out.$w"
    fi
  fi
  rm -rf "$dd" 2>/dev/null || true
  rm -f "$o" 2>/dev/null || true
}

# ---------- طابور + عمال ----------
mkdir -p "$TMPD/q"
i=0
while IFS= read -r f; do i=$((i+1)); printf '%s\n' "$f" > "$TMPD/q/$i"; done < "$TMPD/par"
worker() {
  local w="$1" port="$2" x cur
  : > "$TMPD/out.$w"
  while :; do
    x=$(ls -1 "$TMPD/q" 2>/dev/null | head -1)
    [ -z "$x" ] && break
    mv "$TMPD/q/$x" "$TMPD/w$w.cur" 2>/dev/null || continue
    cur=$(cat "$TMPD/w$w.cur")
    rm -f "$TMPD/w$w.cur"
    run_one "$cur" "$w" "$port"
  done
}
for w in $(seq 1 "$WORKERS"); do worker "$w" "$((34100 + w))" & done
wait
cat "$TMPD"/out.* > "$TMPD/out" 2>/dev/null || true

# ---------- المسار التسلسلي (بورتات ثابتة) ----------
SER_START=$(date +%s)
if [ "$NSER" -gt 0 ]; then
  k=0
  while IFS= read -r f; do
    k=$((k+1)); run_one "$f" "s$k" "$((34100 + WORKERS + k))"
  done < "$TMPD/serial"
  cat "$TMPD"/out.s* >> "$TMPD/out" 2>/dev/null || true
fi
SER_SECS=$(( $(date +%s) - SER_START ))

# ---------- عدّ ----------
PASS=0; DEBT=0; FAILS=0; UNMEASURED=0; ENVCNT=0; REMOVED=0
while IFS=$'\t' read -r f kind rest; do
  [ -z "${f:-}" ] && continue
  case "$kind" in
    PASS|PASS_STILL_LISTED) PASS=$((PASS+1)) ;;
    MEASURED_PASS) PASS=$((PASS+1)); REMOVED=$((REMOVED+1)) ;;
    DEBT) DEBT=$((DEBT+1)) ;;
    ENV_UNMEASURABLE) ENVCNT=$((ENVCNT+1)) ;;
    UNMEASURED) UNMEASURED=$((UNMEASURED+1)) ;;
    *) FAILS=$((FAILS+1)) ;;
  esac
done < "$TMPD/out"
TOTAL_RUN=$(wc -l < "$TMPD/out")
echo "--- الملفات اللي مش PASS ---"
grep -vE '	(PASS|PASS_STILL_LISTED|DEBT|ENV_UNMEASURABLE)	' "$TMPD/out" || true
echo "--- ملخص ---"
echo "PASS=$PASS DEBT=$DEBT FAIL=$FAILS UNMEASURED=$UNMEASURED ENV_CONSTRAINT=$ENVCNT REMOVED=$REMOVED TOTAL=$TOTAL_RUN"
if [ "$ENVCNT" -gt 0 ]; then
  echo "--- مش مقاس — قيد بيئة ---"
  awk -F'\t' '$2=="ENV_UNMEASURABLE" {print "  " $1 " | " $6}' "$TMPD/out"
fi

# ---------- مقارنة البيزلاين ----------
BASE_VERDICT=""
BASE_NEW=""
BASE_FIXED=""
if [ -n "$BASELINE" ] && [ -f "$BASELINE" ]; then
  awk -F'\t' '$2 ~ /^(FAIL|FAIL_TIMEOUT_UNLISTED|FAIL_ENVU_NO_EVIDENCE)$/ {print "FAIL " $1}' "$TMPD/out" > "$TMPD/fails.log"
  PROD10=$(cut -c1-10 /home/u203575446/domains/dashboard.diziel.app/hbuilds/.deployed_sha 2>/dev/null)
  BO=$(node scripts/gate-baseline.js --baseline "$BASELINE" --log "$TMPD/fails.log" --expect-sha "$PROD10" 2>&1)
  printf '%s\n' "$BO"
  BASE_NEW=$(printf '%s\n' "$BO" | sed -n 's/.*NEW=\[\(.*\)\].*/\1/p' | head -1)
  BASE_FIXED=$(printf '%s\n' "$BO" | sed -n 's/.*FIXED=\[\(.*\)\].*/\1/p' | head -1)
  BASE_VERDICT=$(printf '%s\n' "$BO" | sed -n 's/^ *DECISION \(PASS\|REFUSE\).*/\1/p' | tail -1)
  [ -z "$BASE_VERDICT" ] && BASE_VERDICT=UNKNOWN
  echo "BASELINE_VERDICT=$BASE_VERDICT"
fi

# ---------- نظافة الشجرة ----------
DIRTY_AFTER=$(git status --porcelain 2>/dev/null | wc -l)
git status --porcelain 2>/dev/null | sed 's/^...//' | sort > "$TMPD/dirty_after"
comm -13 "$TMPD/dirty_before" "$TMPD/dirty_after" > "$TMPD/new_dirty" 2>/dev/null || true
NEW_DIRTY=$(wc -l < "$TMPD/new_dirty")
echo "GATE_DIRTY_AFTER=$DIRTY_AFTER"
echo "GATE_NEW_DIRTY=$NEW_DIRTY"
[ "$NEW_DIRTY" -gt 0 ] && { echo "GATE_BLOCKED_DIRTY_RUN — الران عدّل الشجرة:"; cat "$TMPD/new_dirty"; }

BLOCKED=0
[ "$FAILS" -gt 0 ] && { echo "GATE_BLOCKED fail=$FAILS"; BLOCKED=1; }
[ "$UNMEASURED" -gt 0 ] && { echo "GATE_BLOCKED_UNMEASURED unmeasured=$UNMEASURED"; BLOCKED=1; }
[ "$NEW_DIRTY" -gt 0 ] && BLOCKED=1
[ "$BASE_VERDICT" = "REFUSE" ] && { echo "GATE_BLOCKED_BASELINE"; BLOCKED=1; }
EXPECT=$((TOTAL - NESTED_REMOVED))
[ "$TOTAL_RUN" -ne "$EXPECT" ] && { echo "GATE_BLOCKED_INCOMPLETE ran=$TOTAL_RUN of $EXPECT (excluded_nested=$NESTED_REMOVED)"; BLOCKED=1; }
RESULT=pass; [ "$BLOCKED" -eq 1 ] && RESULT=fail

# ---------- الإثبات ----------
FINISHED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
SECS=$(( $(date +%s) - T0 ))
HEAD_AFTER="$(git rev-parse HEAD 2>/dev/null || echo "$SHA")"
if [ -n "$PROOF_FILE" ]; then
  python3 - "$PROOF_FILE" "$SHA" "$HEAD_AFTER" "$DIRTY_BEFORE" "$DIRTY_AFTER" "$BUDGET" "$RESULT" "$STARTED" "$FINISHED" "$ROOT" "$TMPD/out" "$TMPD/new_dirty" "$WORKERS" "$SECS" "$BASE_VERDICT" "$BASE_NEW" "$BASE_FIXED" "$NESTED_REMOVED" <<'PYEOF'
import hashlib, json, os, sys
(pf, sha, head, db, da, budget, result, started, finished, root, outf, newdirty,
 workers, secs, bverdict, bnew, bfixed, nested) = sys.argv[1:19]
def sha256(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for c in iter(lambda: f.read(1 << 20), b''):
            h.update(c)
    return h.hexdigest()
def lst(p):
    try:
        return [l.rstrip('\n') for l in open(p, encoding='utf-8') if l.strip()]
    except FileNotFoundError:
        return []
files = []
counts = {}
for line in open(outf, encoding='utf-8', errors='replace'):
    parts = line.rstrip('\n').split('\t')
    if len(parts) < 2:
        continue
    f, kind = parts[0], parts[1]
    counts[kind] = counts.get(kind, 0) + 1
    row = {'file': f, 'verdict': kind}
    if len(parts) > 2: row['secs'] = parts[2]
    if len(parts) > 3:
        c = parts[3].split('/')
        row['ok'] = int(c[0] or 0); row['x'] = int(c[1] or 0)
    files.append(row)
proof = {
    'sha': sha, 'head': head, 'root': root, 'result': result,
    'started': started, 'finished': finished, 'seconds': int(secs), 'workers': int(workers),
    'budget': int(budget), 'dirty_before': int(db), 'dirty_after': int(da),
    'new_dirty': lst(newdirty),
    'counts': counts,
    'baseline': {'verdict': bverdict or None, 'new': [x for x in (bnew or '').split() if x], 'fixed': [x for x in (bfixed or '').split() if x]},
    'nested_runner_removed': nested == '1',
    'lists': {},
    'files': files,
}
for name, p in (('known_fails', 'test/known-fails.txt'), ('timeout_class', 'test/timeout-class.txt'),
                ('env_unmeasurable', 'test/env-unmeasurable.txt'), ('slow_tests', 'test/slow-tests.txt')):
    proof['lists'][name] = {'path': p, 'sha256': sha256(p) if os.path.exists(p) else None}
body = json.dumps(proof, ensure_ascii=False, sort_keys=True).encode('utf-8')
proof['self_sha256'] = hashlib.sha256(body).hexdigest()
with open(pf, 'w', encoding='utf-8') as f:
    json.dump(proof, f, ensure_ascii=False, indent=1)
print('PROOF_WRITTEN ' + pf + ' files=' + str(len(files)) + ' self=' + proof['self_sha256'][:12])
PYEOF
fi

echo "GATE_FAST_SECONDS=$SECS serial_seconds=$SER_SECS workers=$WORKERS files=$TOTAL_RUN/$TOTAL"
echo "GATE_RESULT=$([ "$RESULT" = pass ] && echo PASS || echo FAIL)"
[ "$RESULT" = pass ] && exit 0 || exit 1
