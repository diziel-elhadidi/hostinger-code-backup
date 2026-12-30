#!/bin/bash
# ops/verify-live.sh — تحقق حقيقي من النظام الحي (بند UJ-CI-01).
#
# القاعدة: «التحقق» لازم يكون أمر بيشتغل ويرجّع نتيجة — مش «بصّيت على الشاشة وطلعت تمام».
# السكربت ده بيضرب النظام الحي بطلبات GET قراءة بس (مفيش أي كتابة) وبيخرج:
#   0 = كل الفحوصات نجحت
#   1 = فحص واحد على الأقل فشل (ومطبوع اسمه ورمزه)
#   2 = استخدام غلط (مفيش BASE)
#
# 2026-12-30: التحويلات (302) بقت تتبع بـ-L، والحكم على الحالة **النهائية** والعنوان
# **النهائي**. تحويل لهوست تاني أو لصفحة دخول = فشل، لأن «302 لصفحة دخول» مش «شغال».
#
# الاستخدام:  bash ops/verify-live.sh https://dashboard.diziel.app
# متغيّرات:   TIMEOUT (افتراضي 10 ثواني لكل طلب)
set -u
BASE="${1:-${DZ_LIVE_BASE:-}}"
if [ -z "$BASE" ]; then echo "USAGE: ops/verify-live.sh <base-url>   (مثال: https://dashboard.diziel.app)" >&2; exit 2; fi
BASE="${BASE%/}"
TIMEOUT="${TIMEOUT:-10}"
pass=0; fail=0

# هوست العنوان من غير السكيم والمسار — للمقارنة بين BASE والعنوان النهائي بعد التحويل
host_of() { local u="$1"; u="${u#*://}"; u="${u%%/*}"; u="${u%%\?*}"; printf "%s" "$u"; }

check() {   # check <اسم> <مسار> <كود متوقع> [نص لازم يظهر]
  local name="$1" path="$2" want="$3" needle="${4:-}"
  local out code url hb hf body
  body="$(mktemp)"
  out=$(curl -sS -L -m "$TIMEOUT" -o "$body" -w '%{http_code} %{url_effective}' -H 'X-Requested-With: verify-live' "$BASE$path" 2>&1)
  code="${out%% *}"; url="${out#* }"
  hb="$(host_of "$BASE")"; hf="$(host_of "$url")"
  if [ "$code" != "$want" ]; then
    fail=$((fail+1)); echo "FAIL $name — $path رجّع $code (متوقع $want) · العنوان النهائي: $url"; rm -f "$body"; return 1
  fi
  if [ "$hf" != "$hb" ]; then
    fail=$((fail+1)); echo "FAIL $name — $path اتحوّل لهوست تاني: $url (الأصل: $hb)"; rm -f "$body"; return 1
  fi
  case "$url" in
    *"/login"*|*"/signin"*|*"/sign-in"*)
      fail=$((fail+1)); echo "FAIL $name — $path رجّع $code بس اتحوّل لصفحة دخول: $url"; rm -f "$body"; return 1 ;;
  esac
  if [ -n "$needle" ] && ! grep -q -- "$needle" "$body"; then
    fail=$((fail+1)); echo "FAIL $name — $path رجّع $code بس مفيش «$needle» في الرد · العنوان النهائي: $url"; rm -f "$body"; return 1
  fi
  pass=$((pass+1))
  if [ "$url" != "$BASE$path" ]; then echo "PASS $name — $path = $code → $url"; else echo "PASS $name — $path = $code"; fi
  rm -f "$body"
}

check "فحص الصحة"      "/api/health"   200 '"ok"'
check "الصفحة الرئيسية" "/"             200
check "تطبيق العميل"   "/app/client/"  200
check "تطبيق الموظفين" "/staff/"       200
echo "تحقق حي: $pass نجح · $fail فشل · $BASE"
[ "$fail" = 0 ]
