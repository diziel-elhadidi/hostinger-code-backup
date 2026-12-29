#!/usr/bin/env bash
# بوابة نشر برود — 2026-12-30 (أمر main): رقم الأمر لوحده مش كفاية.
#   المطلوب: DEPLOY_ORDER · DEPLOY_SHA · SCOPE_HASH · BACKUP_VERIFIED=1 · BACKUP_VERIFIED_AT · WORK_STARTED_AT
#   الرفض الموحّد: DEPLOY_REFUSED_NO_MATCHING_APPROVAL (مع سبب مفصّل في سطر السجل)
#   السجل: ~/private-backups-diziel/deploy-log.jsonl (سطر لكل محاولة، قبول أو رفض)
set -u
ORDER="${DEPLOY_ORDER:-}"; SHA="${DEPLOY_SHA:-}"; SCOPE="${SCOPE_HASH:-}"
BVER="${BACKUP_VERIFIED:-0}"; BAT="${BACKUP_VERIFIED_AT:-}"; WST="${WORK_STARTED_AT:-}"
FILE="${ORDER_FILE:-/home/u203575446/private-backups-diziel/approved-orders.txt}"
SCOPES="${SCOPE_FILE:-/home/u203575446/private-backups-diziel/deploy-scopes.txt}"
DLOG="${DEPLOY_LOG:-/home/u203575446/private-backups-diziel/deploy-log.jsonl}"
STAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
DID="dep-$(date -u +%Y%m%dT%H%M%SZ)-$$"

record() {  # record <verdict> <reason>
  printf '{"deploy_id":"%s","order_id":"%s","sha":"%s","scope_hash":"%s","deployed_at":"%s","backup_verified":%s,"backup_verified_at":"%s","work_started_at":"%s","verdict":"%s","reason":"%s"}\n' \
    "$DID" "$ORDER" "$SHA" "$SCOPE" "$STAMP" "$([ "$BVER" = "1" ] && echo true || echo false)" "$BAT" "$WST" "$1" "$2" >> "$DLOG" 2>/dev/null
  return 0
}
refuse() { echo "DEPLOY_REFUSED_NO_MATCHING_APPROVAL: $1"; record REFUSED "$1"; exit 1; }

[ -n "$ORDER" ] || refuse "مفيش DEPLOY_ORDER"
case "$ORDER" in ''|*[!0-9]*) refuse "رقم الأمر مش أرقام: $ORDER";; esac
[ -n "$SHA" ] || refuse "مفيش DEPLOY_SHA (البوابة مش بتقبل نشر من غير الـsha اللي هيتنشر)"
[ -r "$FILE" ] || refuse "ملف الأوامر مش مقروء: $FILE"
LINE="$(grep -E "^0*${ORDER}\|" "$FILE" | tail -1)"
[ -n "$LINE" ] || refuse "أمر-$ORDER مش في قائمة الأوامر المعتمدة"
ORDER_SHA="$(printf '%s' "$LINE" | cut -d'|' -f2)"
case "$ORDER_SHA" in ''|*[!0-9a-fA-F]*) refuse "سطر الأمر مالوش sha صالح: $ORDER_SHA";; esac
case "$SHA" in
  "$ORDER_SHA"|"$ORDER_SHA"*) : ;;
  *) refuse "الـsha المنشور ($SHA) ≠ الـsha في الأمر ($ORDER_SHA)";;
esac
[ "$BVER" = "1" ] || refuse "الباك أب مش متحقق"
[ -n "$BAT" ] || refuse "مفيش وقت تحقق للباك أب"
[ -n "$WST" ] || refuse "مفيش وقت بداية الشغل الخطر"
if [[ "$BAT" > "$WST" ]]; then refuse "الباك أب اتتحقق بعد بداية الشغل الخطر ($BAT > $WST)"; fi
[ -n "$SCOPE" ] || refuse "مفيش SCOPE_HASH (نطاق الدفعة مش محدد)"
if [ -r "$SCOPES" ]; then
  WANT="$(grep -E "^0*${ORDER}\|" "$SCOPES" | tail -1 | cut -d'|' -f2)"
  [ -n "$WANT" ] || refuse "أمر-$ORDER مالوش نطاق مسجل في $SCOPES"
  [ "$WANT" = "$SCOPE" ] || refuse "نطاق الدفعة مختلف (مسجل $WANT ≠ المطلوب $SCOPE)"
else
  refuse "ملف نطاقات الدفعات مش موجود: $SCOPES"
fi
echo "ORDER_GATE_OK order=$ORDER sha=$SHA scope=$SCOPE deploy_id=$DID"
record OK "كل الفحوص عدّت"
exit 0
