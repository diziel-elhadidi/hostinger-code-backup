#!/bin/bash
# ops/verify-live.sh — تحقق حقيقي من النظام الحي (بند UJ-CI-01).
#
# القاعدة: «التحقق» لازم يكون أمر بيشتغل ويرجّع نتيجة — مش «بصّيت على الشاشة وطلعت تمام».
# السكربت ده بيضرب النظام الحي بطلبات GET قراءة بس (مفيش أي كتابة) وبيخرج:
#   0 = كل الفحوصات نجحت
#   1 = فحص واحد على الأقل فشل (ومطبوع اسمه ورمزه)
#   2 = استخدام غلط (مفيش BASE)
#
# الاستخدام:  bash ops/verify-live.sh https://dashboard.diziel.app
# متغيّرات:   TIMEOUT (افتراضي 10 ثواني لكل طلب) · EXPECT_HEALTH (نص لازم يظهر في /api/health)
set -u
BASE="${1:-${DZ_LIVE_BASE:-}}"
if [ -z "$BASE" ]; then echo "USAGE: ops/verify-live.sh <base-url>   (مثال: https://dashboard.diziel.app)" >&2; exit 2; fi
BASE="${BASE%/}"
TIMEOUT="${TIMEOUT:-10}"
pass=0; fail=0
check() {   # check <اسم> <مسار> <كود متوقع> [نص لازم يظهر]
  local name="$1" path="$2" want="$3" needle="${4:-}"
  local body code
  body=$(curl -sS -m "$TIMEOUT" -o - -w '\n%{http_code}' -H 'X-Requested-With: verify-live' "$BASE$path" 2>&1)
  code=$(printf '%s' "$body" | tail -n1)
  if [ "$code" != "$want" ]; then fail=$((fail+1)); echo "FAIL $name — $path رجّع $code (متوقع $want)"; return 1; fi
  if [ -n "$needle" ] && ! printf '%s' "$body" | grep -q -- "$needle"; then fail=$((fail+1)); echo "FAIL $name — $path رجّع $code بس مفيش «$needle» في الرد"; return 1; fi
  pass=$((pass+1)); echo "PASS $name — $path = $code"
}
check "فحص الصحة"      "/api/health"   200 '"ok"'
check "الصفحة الرئيسية" "/"             200
check "تطبيق العميل"   "/app/client/"  200
check "تطبيق الموظفين" "/staff/"       200
echo "تحقق حي: $pass نجح · $fail فشل · $BASE"
[ "$fail" = 0 ]
