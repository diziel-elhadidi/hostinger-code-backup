#!/bin/bash
# test/gate-exempt.test.sh — 2026-12-27 (أمر الأب 272979515)
#   بيثبت إن استثناء البوابة شغال على دالة step() نفسها، مش على الهيلبر بس:
#   خطوة فاشلة مستثناة → GATE_EXEMPT في اللوج وFAILED=0 · خطوة فاشلة مش مستثناة → FAILED=1.
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
GATE="$REPO/scripts/predeploy-gate.sh"
pass=0; fail=0
ok() { if [ "$1" = "1" ]; then pass=$((pass+1)); echo "ok $2"; else fail=$((fail+1)); echo "✗ $2"; fi; }
has() { if printf '%s' "$1" | grep -q -- "$2"; then echo 1; else echo 0; fi; }
T=$(mktemp -d)
sed -n '/^step() {/,/^}$/p' "$GATE" | sed "s|\$(dirname \"\$0\")|$REPO/scripts|g" > "$T/stepfn.sh"
ok "$(has "$(cat "$T/stepfn.sh")" 'GATE_EXEMPT')" "دالة step() فيها مسار الاستثناء"
printf '%s\n' 'sheet-guard | 2026-12-27 | سبب تجريبي | يُشال عند التشغيل | أمر تجريبي' > "$T/ex.txt"
run_case() {
  local name="$1" exfile="$2" out
  out=$(
    RUN="$T/run-$name"; mkdir -p "$RUN"
    FAILED=0; NAMES=(); RESULTS=(); TIMES=()
    GATE_EXEMPTIONS="$exfile"
    . "$T/stepfn.sh"
    step "$name" 5 bash -c "echo FAIL خطوة فاشلة; exit 1"
    echo "FAILED=$FAILED"
  )
  printf '%s' "$out"
}
o=$(run_case sheet-guard "$T/ex.txt")
ok "$(has "$o" 'GATE_EXEMPT sheet-guard')" "الخطوة المستثناة طبعت GATE_EXEMPT"
ok "$(has "$o" 'FAILED=0')" "الخطوة المستثناة مش بتفشل البوابة (FAILED=0)"
ok "$(has "$o" 'EXEMPT')" "النتيجة في جدول البوابة EXEMPT"
o2=$(run_case regression-sweep "$T/ex.txt")
ok "$(has "$o2" 'FAILED=1')" "خطوة مش مستثناة لسه بتفشل (FAILED=1)"
if [ "$(has "$o2" 'GATE_EXEMPT')" = "1" ]; then fail=$((fail+1)); echo "✗ مفيش GATE_EXEMPT لخطوة مش مستثناة"; else pass=$((pass+1)); echo "ok مفيش GATE_EXEMPT لخطوة مش مستثناة"; fi
echo "تيست استثناء البوابة: نجح $pass · فشل $fail"
rm -rf "$T"
exit $((fail ? 1 : 0))
