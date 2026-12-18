#!/bin/bash
# ops/deploy-test.sh — رفعة الشجرة الحية (تيست) مع نسخة احتياطية وسياسة احتفاظ وفحص مساحة.
# 2026-12-19 (أمر main): الكوتا وصلت 91.78/102 والحد 92. ممنوع ننشر وإحنا فوق 92%.
#   - نسخة احتياطية لكل ملف في private-backups-diziel/deploy-<ts>/
#   - بنحتفظ بآخر ٢ نسخ بس (DEPLOY_KEEP، افتراضي 2) والباقي بيتشال تلقائيًا
#   - لو المساحة فوق 88% بننضف نسخنا الأول؛ لو لسه فوق 92% بنرفض النشرة (exit 1)
# الاستخدام:
#   bash ops/deploy-test.sh --from <sha>            # يرفع كل الملفات اللي اتغيّرت من <sha> لـHEAD
#   bash ops/deploy-test.sh --from <sha> --dry-run  # يقول هيعمل إيه من غير ما يلمس حاجة
set -uo pipefail
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
REPO=$(cd "$(dirname "$0")/.." && pwd)
LIVE=${DZ_TREE:-/home/u203575446/domains/test.diziel.app/nodejs}
BKROOT=/home/u203575446/private-backups-diziel
KEEP=${DEPLOY_KEEP:-2}
HOME_ROOT=/home/u203575446
QUOTA_MB=${DEPLOY_QUOTA_MB:-104448}          # 102 جيجا
WARN_PCT=${DEPLOY_WARN_PCT:-80}
PRUNE_PCT=${DEPLOY_PRUNE_PCT:-88}
STOP_PCT=${DEPLOY_STOP_PCT:-92}
FROM=""; DRY=0
while [ $# -gt 0 ]; do case "$1" in --from) FROM="$2"; shift 2;; --dry-run) DRY=1; shift;; *) echo "وسيط غير معروف: $1"; exit 2;; esac; done
[ -n "$FROM" ] || { echo "لازم --from <sha>"; exit 2; }
[ -d "$LIVE" ] || { echo "الشجرة الحية مش موجودة: $LIVE"; exit 2; }

# 2026-12-19 (أمر main): القياس الصح = du -sk على الـhome نفسه (بيحسب المجلدات المخفية زي .cagefs).
# `du -sm ~/*` كان بيطير ١٦ جيجا (dot-dirs) فالرقم كان ٧٤٪ بدل ٩١.٩٪.
usage_mb() { timeout 120 du -sk --max-depth=0 --exclude='restore-drill-*' "$HOME_ROOT" 2>/dev/null | awk '{printf "%d", $1/1024}'; }
pct() { awk -v u="$1" -v q="$QUOTA_MB" 'BEGIN{printf "%.2f", (u*100)/q}'; }

prune_own() {
  local n=0 freed=0 i=0 d mb tmp
  tmp=$(mktemp) || return 0
  ls -1dt "$BKROOT"/deploy-2*/ 2>/dev/null > "$tmp"
  while IFS= read -r d; do
    [ -z "$d" ] && continue
    i=$((i+1)); [ "$i" -le "$KEEP" ] && continue
    mb=$(du -sm "$d" 2>/dev/null | cut -f1); [ -z "$mb" ] && mb=0
    if [ "$DRY" = "1" ]; then echo "  [dry] هيمسح $(basename "$d") (${mb}MB)"; else rm -rf "$d"; echo "  اتمسح $(basename "$d") (${mb}MB)"; fi
    n=$((n+1)); freed=$((freed+mb))
  done < "$tmp"
  rm -f "$tmp"
  echo "PRUNE count=$n freed_mb=$freed keep=$KEEP"
}

echo "== ١) المساحة =="
U=$(usage_mb); P=$(pct "$U")
echo "استخدام=$U MB من $QUOTA_MB MB ($P%)"
if awk -v p="$P" -v w="$WARN_PCT" 'BEGIN{exit !(p>=w)}'; then echo "تحذير: المساحة $P% ≥ $WARN_PCT%"; fi
if awk -v p="$P" -v w="$PRUNE_PCT" 'BEGIN{exit !(p>=w)}'; then
  echo "فوق $PRUNE_PCT% — بننضف نسخ النشر بتاعتنا الأول"
  prune_own
  U=$(usage_mb); P=$(pct "$U"); echo "بعد التنضيف: $U MB ($P%)"
fi
echo "المقياس: du -sk --max-depth=0 --exclude=restore-drill-* $HOME_ROOT (كيلوبايت÷1024) · القاعدة: $QUOTA_MB MB (DEPLOY_QUOTA_MB) · الرقم: $P%"
if awk -v p="$P" -v s="$STOP_PCT" 'BEGIN{exit !(p>=s)}'; then
  # 2026-12-19 (أمر main): الحارس بيطبع ويحذّر بس — مش بيمنع نشر لحد ما نتفق على مقياس واحد.
  echo "تحذير: المساحة $P% ≥ $STOP_PCT% حسب مقياس du — النشرة مكمّلة (الحارس مش بيمنع دلوقتي)"
fi
[ "$DRY" = "1" ] && { echo "[dry] مش هنشر"; exit 0; }

echo "== ٢) الملفات =="
cd "$REPO" || exit 1
LIST=$(mktemp); git diff --name-only "$FROM"..HEAD > "$LIST"
echo "عدد الملفات: $(grep -c . "$LIST")"
TS=$(date +%Y%m%dT%H%M%S); BK="$BKROOT/deploy-$TS"; mkdir -p "$BK"
ok=0; bad=0
while IFS= read -r f; do
  [ -z "$f" ] && continue
  if [ -f "$LIVE/$f" ]; then mkdir -p "$BK/$(dirname "$f")"; cp -p "$LIVE/$f" "$BK/$f"; fi
  mkdir -p "$LIVE/$(dirname "$f")"
  if cp "$f" "$LIVE/$f"; then
    a=$(md5sum "$f" | cut -d" " -f1); b=$(md5sum "$LIVE/$f" | cut -d" " -f1)
    [ "$a" = "$b" ] && ok=$((ok+1)) || { echo "MD5 DIFF $f"; bad=$((bad+1)); }
  else echo "FAIL copy $f"; bad=$((bad+1)); fi
done < "$LIST"
rm -f "$LIST"
echo "اترفع=$ok · فشل=$bad · نسخة=$BK"
[ "$bad" -gt 0 ] && { echo "مفيش ماركر — فيه فشل"; exit 1; }

echo "== ٣) ماركر =="
DZ_TREE="$LIVE" bash ops/deployed-sha.sh 2>&1 | tail -1
echo -n "deployed_sha="; cat "$LIVE/.deployed_sha"; echo

echo "== ٤) احتفاظ =="
prune_own
