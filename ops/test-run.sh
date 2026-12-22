#!/bin/bash
# ops/test-run.sh — تشغيل أي تيست على السيرفر من غير ما تلمس شجرة برود.
#
# المشكلة: ops/tmpguard.js:48 بيرفض «كود جوه شجرة برود + بيانات في /tmp» — وده مقصود
# (حادثة ٧ ديسمبر: برود كتب في قاعدة التيست ١١ دقيقة). فمينفعش تشغّل تيست من شجرة النشر نفسها.
#
# المسار المسموح موجود في envguard.js:
#   • أي شجرة كود فيها ملف .dz-test-env  → بيئة test
#   • أي DATA_DIR تحت /tmp               → drill (معزول)
#   • قاعدة «الكود ≠ البيانات» بتتخطى لما drill
# السكربت ده بيعمل التلاتة دول: نسخة من الكود في مجلد برّه domains/ + العلامة + مجلد بيانات في /tmp.
#
# الاستخدام:
#   ops/test-run.sh test/monitor.test.js
#   ops/test-run.sh --sync-only                 # تحديث النسخة بس
#   ops/test-run.sh --no-sync test/x.test.js    # تشغيل من غير ما يعيد النسخ (تكرار سريع)
#   DZ_TEST_RUN_DIR=~/my-run ops/test-run.sh test/x.test.js
#   DZ_TEST_SRC=/path/to/tree                   # مصدر تاني (للتيست بتاع السكربت نفسه)
#
# ملاحظة عن السرعة: الأصول الثقيلة في public/ مستثناة — التيستات بتقرا الكود وصفحات HTML.
set -u
# 2026-12-22: node على PATH — tools/sheet-guard/guard.mjs:342 بينادي node بالاسم مش process.execPath،
# فأي PATH من غير مجلد node بيخلي الابن يموت قبل ما يطبع والحارس يعدّ التيست السليم فاشل.
NODE_BIN=${DZ_NODE_BIN:-$(command -v node 2>/dev/null || echo /opt/alt/alt-nodejs22/root/bin/node)}
export PATH="$(dirname "$NODE_BIN"):$PATH"

SRC=${DZ_TEST_SRC:-$(cd "$(dirname "$0")/.." && pwd)}
RUN=${DZ_TEST_RUN_DIR:-$HOME/dz-test-run}

mkdir -p "$RUN" || { echo "TEST_RUN_MKDIR_FAIL $RUN"; exit 2; }

# الأصول الثقيلة اللي التيستات مش بتقراها (تحميلات ومعاينات وصور ~٤٦٠ ميجا) — نسخها الكامل
# كان بيخلي التشغيل دقايق. لو تيست محتاجها، شيل الاستثناء بتاعها وشغّله لوحده.
EXCLUDES=(--exclude .git --exclude node_modules --exclude ops-data --exclude data
          --exclude app-private --exclude downloads --exclude '*.db' --exclude '*.dzbk' --exclude '.env'
          --exclude 'public/download' --exclude 'public/app' --exclude 'public/partner-preview'
          --exclude 'public/staff-preview' --exclude 'public/site-preview' --exclude 'public/site-preview-v1'
          --exclude 'public/img' --exclude 'public/feature-proofs')

sync_tree() {
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete "${EXCLUDES[@]}" "$SRC"/ "$RUN"/ || return 1
  else
    ( cd "$SRC" && tar -cf - "${EXCLUDES[@]}" . ) | ( cd "$RUN" && tar -xf - ) || return 1
  fi
  : > "$RUN/.dz-test-env" || return 1
  return 0
}

NO_SYNC=0
if [ "${1:-}" = "--no-sync" ]; then NO_SYNC=1; shift; fi
if [ "$NO_SYNC" -eq 0 ]; then
  sync_tree || { echo "TEST_RUN_SYNC_FAIL $RUN"; exit 3; }
  echo "TEST_RUN_SYNCED src=$SRC run=$RUN"
fi

if [ "${1:-}" = "--sync-only" ]; then exit 0; fi
if [ $# -eq 0 ]; then echo "الاستخدام: ops/test-run.sh <ملف التيست> [وسائط]"; exit 2; fi

DATA_DIR=${DATA_DIR:-$(mktemp -d /tmp/dz-test-run-XXXXXX)}
# 2026-12-22 (تضييق envguard.envOfPath): مجلد عريان تحت /tmp مابقاش يتعرف كدريل —
# الاسم dz-test-* + ملف .drill هما اللي بيعرّفوه. من غير الملف ده الحارس بيرفض التشغيل.
: > "$DATA_DIR/.drill" 2>/dev/null || true
export DATA_DIR
echo "TEST_RUN data=$DATA_DIR"
cd "$RUN" || exit 2
exec node "$@"
