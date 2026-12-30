#!/bin/bash
# ops/verify-live.sh — تحقق حقيقي من النظام الحي (بند UJ-CI-01).
#
# القاعدة: «التحقق» لازم يكون أمر بيشتغل ويرجّع نتيجة — مش «بصّيت على الشاشة وطلعت تمام».
# السكربت ده بيضرب النظام الحي بطلبات GET قراءة بس (مفيش أي كتابة) وبيخرج:
#   0 = كل الفحوصات نجحت
#   1 = فحص واحد على الأقل فشل (ومطبوع اسمه ورمزه)
#   2 = استخدام غلط (مفيش BASE)
#
# 2026-12-30: التحويلات بتتبع بـ-L، والحكم على الحالة والعنوان **النهائيين**.
# وللمسارات المحمية (/app/client/ و /staff/) الحالة المقبولة مش «200» بس:
#   200 بعد التحويل            = شغال
#   302/401 على صفحة الدخول    = محمي — بيفتح على الدخول (مش فشل ومش «شغال للعامة»)
#   أي حاجة تانية (500 · 404 · 000 · تحويل لمكان مش صفحة دخول · هوست تاني) = فشل
# و/api/health و / هما الوحيدين اللي لازم يرجّعوا 200 نضيف.
#
# الاستخدام:  bash ops/verify-live.sh https://dashboard.diziel.app
# متغيّرات:   TIMEOUT (افتراضي 10 ثواني لكل طلب)
set -u
BASE="${1:-${DZ_LIVE_BASE:-}}"
if [ -z "$BASE" ]; then echo "USAGE: ops/verify-live.sh <base-url>   (مثال: https://dashboard.diziel.app)" >&2; exit 2; fi
BASE="${BASE%/}"
TIMEOUT="${TIMEOUT:-10}"
pass=0; fail=0; prot=0

# هوست العنوان من غير السكيم والمسار — للمقارنة بين BASE والعنوان النهائي بعد التحويل
host_of() { local u="$1"; u="${u#*://}"; u="${u%%/*}"; u="${u%%\?*}"; printf "%s" "$u"; }

# صفحة دخول؟ (مسارها /login أو /signin، أو تحويل بيشيل next= للرجوع بعد الدخول)
is_login() { case "$1" in *"/login"*|*"/signin"*|*"/sign-in"*|*"next="*) return 0 ;; *) return 1 ;; esac; }

check() {   # check <اسم> <مسار> <strict|protected> [نص لازم يظهر]
  local name="$1" path="$2" mode="$3" needle="${4:-}"
  local out code url hb hf body
  body="$(mktemp)"
  out=$(curl -sS -L -m "$TIMEOUT" -o "$body" -w '%{http_code} %{url_effective}' -H 'X-Requested-With: verify-live' "$BASE$path" 2>&1)
  code="${out%% *}"; url="${out#* }"
  hb="$(host_of "$BASE")"; hf="$(host_of "$url")"

  # هوست مختلف = فشل دايمًا
  if [ "$hf" != "$hb" ]; then
    fail=$((fail+1)); echo "FAIL $name — $path اتحوّل لهوست تاني: $url (الأصل: $hb)"; rm -f "$body"; return 1
  fi

  if [ "$mode" = "protected" ]; then
    if is_login "$url"; then
      if [ "$code" = "200" ] || [ "$code" = "302" ] || [ "$code" = "401" ]; then
        prot=$((prot+1)); echo "محمي $name — $path بيفتح على الدخول ($code → $url)"; rm -f "$body"; return 0
      fi
      fail=$((fail+1)); echo "FAIL $name — $path اتحوّل لصفحة دخول بس بكود $code (متوقع 200/302/401) · $url"; rm -f "$body"; return 1
    fi
    if [ "$code" = "200" ]; then
      pass=$((pass+1))
      if [ "$url" != "$BASE$path" ]; then echo "PASS $name — $path = $code → $url"; else echo "PASS $name — $path = $code"; fi
      rm -f "$body"; return 0
    fi
    fail=$((fail+1)); echo "FAIL $name — $path رجّع $code (متوقع 200 أو تحويل لصفحة دخول) · $url"; rm -f "$body"; return 1
  fi

  # strict: لازم 200 نضيف ومن غير تحويل لدخول
  if [ "$code" != "200" ]; then
    fail=$((fail+1)); echo "FAIL $name — $path رجّع $code (متوقع 200) · العنوان النهائي: $url"; rm -f "$body"; return 1
  fi
  if is_login "$url"; then
    fail=$((fail+1)); echo "FAIL $name — $path رجّع 200 بس على صفحة دخول: $url"; rm -f "$body"; return 1
  fi
  if [ -n "$needle" ] && ! grep -q -- "$needle" "$body"; then
    fail=$((fail+1)); echo "FAIL $name — $path رجّع $code بس مفيش «$needle» في الرد · العنوان النهائي: $url"; rm -f "$body"; return 1
  fi
  pass=$((pass+1))
  if [ "$url" != "$BASE$path" ]; then echo "PASS $name — $path = $code → $url"; else echo "PASS $name — $path = $code"; fi
  rm -f "$body"
}

check "فحص الصحة"      "/api/health"   strict    '"ok"'
check "الصفحة الرئيسية" "/"             strict
check "تطبيق العميل"   "/app/client/"  protected
check "تطبيق الموظفين" "/staff/"       protected
echo "تحقق حي: $pass نجح · $fail فشل · $prot محمي · $BASE"
[ "$fail" = 0 ]
