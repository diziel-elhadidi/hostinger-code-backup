#!/usr/bin/env bash
# scripts/local-smoke.sh — تشغيل السيرفر محليًا وضرب الـAPI، بدل ما تدفع دورة CI لكل خطأ.
# الوصفة (main، 2026-12-20): DATA_DIR + PORT + DIZIEL_TEST_FAST_LOGIN=1 + DIZIEL_BREAKGLASS=1 + COOKIE_SECURE=0
# الاستخدام:  scripts/local-smoke.sh ['/api/portal/projects' ...]
# مجلد البيانات لازم يكون «دريل» يعرفه envguard: تحت domains/test.diziel.app باسم restore-drill* مع .drill،
# أو تحت os.tmpdir() باسم dz-test-* مع .drill.
# لو curl رجّع 000 والسيرفر شغال، فالساندبوكس بيمنع الـloopback — ده مش خطأ في السيرفر.
set -u
PORT="${PORT:-3111}"
CODE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DATA_DIR="${DATA_DIR:-/home/u203575446/domains/test.diziel.app/restore-drill-smoke}"
mkdir -p "$DATA_DIR"; : > "$DATA_DIR/.drill"
LOG="${LOG:-/tmp/local-smoke-$PORT.log}"
cd "$CODE_DIR" || exit 1
DATA_DIR="$DATA_DIR" PORT="$PORT" DIZIEL_TEST_FAST_LOGIN=1 DIZIEL_BREAKGLASS=1 COOKIE_SECURE=0 nohup node server.js > "$LOG" 2>&1 &
PID=$!
cleanup() { kill "$PID" 2>/dev/null; }
trap cleanup EXIT
UP=0
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "http://127.0.0.1:$PORT/api/health" 2>/dev/null || echo 000)
  if [ "$code" = "200" ]; then UP=1; echo "UP after $((i*2))s"; break; fi
  sleep 2
done
if [ "$UP" != "1" ]; then
  echo "السيرفر مافتحش على $PORT — آخر سطور اللوج ($LOG):"
  tail -15 "$LOG"
  grep -q "ENV GUARD" "$LOG" && echo "→ المشكلة في مجلد البيانات (envguard)، مش في الكود."
  exit 1
fi
for p in "$@"; do echo "== GET $p"; curl -s -i --max-time 5 "http://127.0.0.1:$PORT$p" | head -20; done
echo "== سطور مهمة من اللوج"; grep -E "ENV GUARD|SCHEMA|Error" "$LOG" | head -10
