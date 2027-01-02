#!/bin/bash
# ops/cleanup.sh — المسار المعتمد الوحيد للحذف على السيرفر (أمر main 2026-12-20).
# السبب: مسح hbuilds/versions وقّع برود، ومسح نسخ القاعدة ضيّع ١٢ ملف.
# القاعدة: البوابة الأول، وبعدين الحذف. لو البوابة رفضت مسار، السكربت بيقف كله (exit 1) ومبيمسحش ولا حاجة.
# الاستخدام: bash ops/cleanup.sh <path> [<path> ...]        (بيطبع الخطة بس)
#            bash ops/cleanup.sh --apply <path> [...]       (بيمسح فعلاً، بس بعد ما البوابة تقبل الكل)
set -u
NODE_BIN=${NODE_BIN:-$(command -v node || true)}
if [ -z "${NODE_BIN:-}" ] || [ ! -x "$NODE_BIN" ]; then
  for c in /opt/alt/alt-nodejs22/root/bin/node /opt/alt/alt-nodejs20/root/usr/bin/node /opt/alt/alt-nodejs20/root/bin/node /usr/local/bin/node /usr/bin/node; do
    [ -x "$c" ] && NODE_BIN="$c" && break
  done
fi
if [ -z "${NODE_BIN:-}" ] || [ ! -x "$NODE_BIN" ]; then
  echo "STOP: مفيش node على السيرفر — البوابة مش هتشتغل، ومفيش أي حذف"; exit 2
fi
[ -n "$NODE_BIN" ] && [ -x "$NODE_BIN" ] || NODE_BIN=/opt/alt/alt-nodejs22/root/bin/node
HERE=$(cd "$(dirname "$0")" && pwd)
GUARD="$HERE/cleanup-guard.js"
APPLY=0
ARGS=()
for a in "$@"; do
  case "$a" in
    --apply) APPLY=1;;
    *) ARGS+=("$a");;
  esac
done
if [ ${#ARGS[@]} -eq 0 ]; then echo "الاستخدام: bash ops/cleanup.sh [--apply] <path> [...]"; exit 2; fi
if [ ! -f "$GUARD" ]; then echo "مفيش بوابة: $GUARD"; exit 2; fi

# SCRATCH-TMP-GUARD (٢ يناير ٢٠٢٧ · أمر main): مسارات /tmp المسموحة محدودة بالاسم، وصفر حذف لو بوابة شغالة.
for p in "${ARGS[@]}"; do
  case "$p" in
    /tmp/*) case "$p" in
             /tmp/tg-target.[0-9]*|/tmp/pkgwt|/tmp/msawt) : ;;
             *) echo "REFUSED $p — /tmp مسموح بس لـ tg-target.<pid> · pkgwt · msawt"; exit 1 ;;
           esac ;;
  esac
done
if pgrep -f "targeted_gate.sh" >/dev/null 2>&1; then echo "STOP: فيه بوابة شغالة دلوقتي (targeted_gate.sh) — مفيش حذف"; exit 1; fi
echo "=== البوابة"
if ! "$NODE_BIN" "$GUARD" "${ARGS[@]}"; then
  echo "STOP: البوابة رفضت — مفيش أي حذف"
  exit 1
fi
echo "=== الحجم قبل"
for p in "${ARGS[@]}"; do [ -e "$p" ] && echo "$(du -sm "$p" 2>/dev/null | cut -f1)M	$p"; done
if [ "$APPLY" -eq 0 ]; then echo "(تجربة — مفيش حذف. ضيف --apply للحذف)"; exit 0; fi

echo "=== الحذف"
F=0
for p in "${ARGS[@]}"; do
  [ -e "$p" ] || { echo "SKIP(missing)	$p"; continue; }
  sz=$(du -sm "$p" 2>/dev/null | cut -f1)
  if rm -rf "$p" && [ ! -e "$p" ]; then echo "DEL	$p	${sz}M"; F=$((F+sz)); else echo "FAIL	$p"; exit 1; fi
done
echo "=== الإجمالي المحرر: ${F}M"
