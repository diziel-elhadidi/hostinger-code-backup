#!/bin/bash
# بوابة دليل الرفع (2026-12-18، أمر main): الرفعة تترفض إلا لو فيه دليل مكتمل.
# التحذير بيطبع، والبوابة بتمنع. أي نقص = ABORT_NO_EVIDENCE وكود خروج 1.
# الاستخدام: evidence-gate.sh <sha-المطلوب> <ملف-الدليل>
set -u
SHA_ARG="${1:-}"; EV="${2:-${DZ_EVIDENCE:-$HOME/private-backups-diziel/deploy-evidence.txt}}"
say() { printf '%s\n' "$*"; }
fail() { say "ABORT_NO_EVIDENCE — $*"; exit 1; }

[ -n "$SHA_ARG" ] || fail "مفيش SHA مطلوب"
[ -f "$EV" ] || fail "ملف الدليل مش موجود: $EV"

sha=$(grep -m1 '^SHA=' "$EV" | cut -d= -f2- | tr -d '[:space:]')
[ -n "$sha" ] || fail "الدليل مفيهوش SHA="
case "$SHA_ARG" in
  "$sha"|"$sha"*) : ;;
  *) fail "SHA في الدليل ($sha) مش اللي بيتنشر ($SHA_ARG)" ;;
esac

tests=$(grep -m1 '^TESTS=' "$EV" | cut -d= -f2- | tr -d '[:space:]')
[ -n "$tests" ] || fail "الدليل مفيهوش TESTS=X/Y/Z"
case "$tests" in
  */*/*) : ;;
  *) fail "TESTS لازم يكون بالشكل X/Y/Z (مثال 82/82/0)" ;;
esac
failcnt=$(printf '%s' "$tests" | awk -F/ '{print $3}')
case "$failcnt" in
  ''|*[!0-9]*) fail "عدد الفشل في TESTS مش رقم: $failcnt" ;;
  0) : ;;
  *) fail "المجموعة فيها فشل ($failcnt) — مفيش نشر" ;;
esac

files=$(grep -m1 '^FILES=' "$EV" | cut -d= -f2- | tr -d '[:space:]')
case "$files" in
  ''|*[!0-9]*) fail "الدليل مفيهوش FILES=<عدد>" ;;
  0) fail "قائمة الملفات فاضية" ;;
esac

by=$(grep -m1 '^BY=' "$EV" | cut -d= -f2- | tr -d '[:space:]')
[ -n "$by" ] || fail "الدليل مفيهوش BY= (مين نزّل)"
at=$(grep -m1 '^AT=' "$EV" | cut -d= -f2- | tr -d '[:space:]')
[ -n "$at" ] || fail "الدليل مفيهوش AT= (الوقت)"

say "EVIDENCE_OK sha=$sha tests=$tests files=$files by=$by at=$at"
exit 0
