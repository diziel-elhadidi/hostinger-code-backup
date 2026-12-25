#!/bin/bash
# scripts/assert-warngate.sh — تأكيد قرار البوابات (محمد ٢٥ ديسمبر) بعد كل دمج. 0 = سليم، 1 = وقفة.
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
cd "$(dirname "$0")/.." || exit 2
fail=0
say(){ printf '%s\n' "$*"; }
chk(){ if [ "$1" = "1" ]; then say "OK   $2"; else say "FAIL $2"; fail=1; fi; }
W=warngate.js
[ -f "$W" ] || { say "FAIL warngate.js مش موجود"; exit 1; }
chk "$(grep -q "const DEF_MODE = 'block'" "$W" && echo 1 || echo 0)" "DEF_MODE = 'block'"
chk "$(grep -q "WARN_ONLY = { closedocs: 'warn', places_docs: 'warn' }" "$W" && echo 1 || echo 0)" "warn = closedocs + places_docs بس"
chk "$(grep -q "ALLOW_KEY = 'gate_override_allow'" "$W" && grep -q "OWNER_NAMES" "$W" && echo 1 || echo 0)" "قايمة الأسماء المصرّح لها موجودة"
chk "$(grep -q "canEditGateAllowlist" "$W" && grep -q "overrideAllowed" "$W" && echo 1 || echo 0)" "الفحص بالاسم (canEditGateAllowlist/overrideAllowed)"
chk "$(grep -q "isOwner" "$W" && echo 0 || echo 1)" "مفيش isOwner في warngate.js"
chk "$(grep -q "isOwner" gateoverride.js && echo 0 || echo 1)" "مفيش isOwner في gateoverride.js"
chk "$(ls test/*PAYMENT-GATES-13* test/*payment-gates-13* 2>/dev/null | grep -q . && echo 0 || echo 1)" "تيست PAYMENT-GATES-13-OF-15-WARN مش موجود (البند ملغي)"
chk "$(node -e "const W=require('./warngate');const bad=W.NAMES.filter(n=>W.WARN_ONLY[n]?false:(W.HARD[n]||W.DEF_MODE)!=='block');process.exit(bad.length?1:0)" >/dev/null 2>&1 && echo 1 || echo 0)" "كل بوابة مش warn_only = block (تشغيل حقيقي)"
if [ "$fail" = "0" ]; then say "WARNGATE_ASSERT ok"; exit 0; fi
say "WARNGATE_ASSERT failed — وقفة"; exit 1
