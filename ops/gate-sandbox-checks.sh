#!/bin/bash
# ops/gate-sandbox-checks.sh — فحوص محتاجة loopback، بتتشغّل في الساندبوكس قبل النشر (أمر main 2026-12-24)
# الطريقة الموثّقة في ops/postdeploy-group.txt: قاعدة من schema.sql + unshare -rm + tmpfs على /home + bind.
# كل فحص بيطبع سطره بالاسم ومكانه ونتيجته. FAIL = خروج 1. UNKNOWN = خروج 1 (مش بيتحسب نجاح).
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
WORK="${SBX_WORK:-/tmp/dz-sbx}"
PROOF=""; [ "${1:-}" = "--proof" ] && PROOF="${2:-}"
FAILED=0; UNKNOWN=0; PASSED=0
PROOF_LINES=()
say() { echo "SANDBOX_CHECK: $1 = $2 ($3)"; PROOF_LINES+=("$1|$2|$3"); }
command -v unshare >/dev/null 2>&1 || { say all UNKNOWN "unshare مش متاح على الجهاز ده"; exit 1; }
mkdir -p "$WORK" || exit 1
for spec in "regression:ops/postdeploy/regression.test.js" "qa-tester-265:ops/postdeploy/qa-tester-265.test.cjs"; do
  name="${spec%%:*}"; rel="${spec#*:}"
  [ -f "$ROOT/$rel" ] || { say "$name" UNKNOWN "الملف مش موجود: $rel"; UNKNOWN=$((UNKNOWN+1)); continue; }
  D="$WORK/drill-$name-$$"; rm -rf "$D"; mkdir -p "$D" || { say "$name" UNKNOWN "مش قادر أعمل مجلد الدريل"; UNKNOWN=$((UNKNOWN+1)); continue; }
  : > "$D/.drill"
  if ! node -e "const {DatabaseSync}=require('node:sqlite');const fs=require('node:fs');new DatabaseSync('$D/app.db').exec(fs.readFileSync('$ROOT/schema.sql','utf8'))" 2>/dev/null; then
    say "$name" UNKNOWN "بناء القاعدة من schema.sql فشل"; UNKNOWN=$((UNKNOWN+1)); continue
  fi
  OUT="$WORK/$name.log"
  unshare -rm bash -c "mount -t tmpfs tmpfs /home && mkdir -p /home/runner/work/dz && mount --bind '$ROOT' /home/runner/work/dz && cd /home/runner/work/dz && DATA_DIR='$D' DZ_ENVGUARD_CI=1 TMPDIR='$WORK' RUNNER_TEMP='$WORK' GITHUB_WORKSPACE=/home/runner/work/dz timeout 300 node '$rel'" > "$OUT" 2>&1
  rc=$?
  if [ "$rc" = "0" ]; then say "$name" PASS "ساندبوكس · loopback"; PASSED=$((PASSED+1))
  elif grep -qE '^SKIP' "$OUT"; then say "$name" UNKNOWN "ساندبوكس · $(grep -m1 -E '^SKIP' "$OUT" | cut -c1-90)"; UNKNOWN=$((UNKNOWN+1))
  else say "$name" FAIL "ساندبوكس · rc=$rc · $(grep -m1 -E '✗|Error|FAIL' "$OUT" | cut -c1-90)"; FAILED=$((FAILED+1)); fi
  rm -rf "$D"
done
echo "SANDBOX_TOTAL: pass=$PASSED fail=$FAILED unknown=$UNKNOWN"
if [ -n "$PROOF" ]; then
  mkdir -p "$(dirname "$PROOF")"
  { echo "# إثبات فحوص الساندبوكس — ops/gate-sandbox-checks.sh"
    echo "commit=$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
    echo "ran_at=$(date -u +%FT%TZ)"
    echo "host=$(hostname)"
    echo "command=bash ops/gate-sandbox-checks.sh --proof <هذا الملف>"
    echo "totals=pass:$PASSED fail:$FAILED unknown:$UNKNOWN"
    for l in "${PROOF_LINES[@]:-}"; do [ -n "$l" ] && echo "check=$l"; done
  } > "$PROOF"
  echo "PROOF_WRITTEN: $PROOF"
fi
[ "$FAILED" = "0" ] && [ "$UNKNOWN" = "0" ] && exit 0
exit 1
