#!/bin/bash
# بوابة عقود البنود المقفولة: فحص إن أي بند اتقفل وأكدنا دليله فعليًا لسه موجود في الشجرة
# قبل أي push على prod-master-20261217. لو أي فحص فشل، الاسكريبت بيطلع exit code != 0
# ويطبع "GATE: FAIL"، وده معناه: متدفعش.
set -u
cd "$(dirname "$0")"
FAIL=0
check() {
  local desc="$1" expect="$2" actual="$3"
  if [ "$actual" -eq "$expect" ]; then
    echo "  OK   $desc ($actual)"
  else
    echo "  FAIL $desc (متوقع $expect، لقيت $actual)"
    FAIL=1
  fi
}

echo "== بوابة عقود البنود المقفولة =="
check "بند 449: casual_leave_cap في server.js (KNOWN array + handler)" 2 "$(grep -c "casual_leave_cap" server.js)"
check "بند 449: hr.js casualLeaveCap()" 1 "$(grep -c "const casualLeaveCap" hr.js)"
check "بند 449: public/app.js clCap field" 1 "$(grep -c "clCap = h('input'" public/app.js)"
check "بند 452: PH-04 POD gate (2 مكان في server.js)" 2 "$(grep -c "PH-04" server.js)"
check "بند 18: REQ-1161 في compute.js" 1 "$(grep -c "REQ-1161" compute.js)"
check "بند 18: REQ-1161 في meta.js" 1 "$(grep -c "REQ-1161" meta.js)"
check "بند 450/464: ownerconfirm.js موجود" 1 "$([ -f ownerconfirm.js ] && echo 1 || echo 0)"
check "بند 450/464: moneyconfirm.js threshold:50000" 1 "$(grep -c "threshold: 50000" moneyconfirm.js)"
check "بند 450/464: paytransfer.js CONFIRM_HOURS/expireConfirms" 1 "$([ "$(grep -c "CONFIRM_HOURS\|expireConfirms" paytransfer.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 432: bkkeypair.js موجود" 1 "$([ -f bkkeypair.js ] && echo 1 || echo 0)"
check "بند 432: keypair_generate في server.js" 1 "$([ "$(grep -c "keypair_generate" server.js)" -ge 2 ] && echo 1 || echo 0)"
check "بند 432: landing-pw.js موجود" 1 "$([ -f landing-pw.js ] && echo 1 || echo 0)"
check "بند 433: fintestkey.js موجود" 1 "$([ -f fintestkey.js ] && echo 1 || echo 0)"
check "بند 433: fintestkey في server.js (meta+route+cachekey)" 1 "$([ "$(grep -c "fintestkey" server.js)" -ge 3 ] && echo 1 || echo 0)"

echo
check "بند 443: bkconfirm.js موجود" 1 "$([ -f bkconfirm.js ] && echo 1 || echo 0)"
check "بند 443: bkconfirm في server.js (confirm route + verifyCode استدعاءات)" 1 "$([ "$(grep -c "bkconfirm" server.js)" -ge 3 ] && echo 1 || echo 0)"
check "بند 454: تسمية جهاز الوكيل في devices.js" 1 "$([ "$(grep -c "جهاز الوكيل" devices.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 454: isAgent ممرّر لـownerGate في server.js (مرتين: دخول عادي + جوجل)" 1 "$([ "$(grep -c "ownerGate(u, did, req.headers\['user-agent'\], ip, String((b && b.device_code) || ''), String(req.headers\['x-actor'\]" server.js)" -ge 2 ] && echo 1 || echo 0)"
check "بند 455: وسيط شحن بري في وصف صفحة الهبوط (seo.js homeHtml)" 1 "$([ "$(grep -c "وسيط شحن بري" seo.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 460: selfDriverLink + راوت links/driver/self موجودين (linking.js)" 1 "$([ "$(grep -c "selfDriverLink" linking.js)" -ge 2 ] && echo 1 || echo 0)"
check "بند 461: canSee في agent.js مقصورة على admin/executive بس" 1 "$([ "$(grep -c "u.role === 'admin' || u.role === 'executive'" agent.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 453: DEC-051/DEC-054 مسجّلين جنب staffGoogle في server.js" 1 "$([ "$(grep -c "بند 453" server.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 437: تحقق الهاشات الثلاثي في ops-tools/deploy.sh" 1 "$([ "$(grep -c "بند 437" ops-tools/deploy.sh)" -ge 1 ] && echo 1 || echo 0)"
check "بند 438/439: صفوف p54h18/p54h19 موثّقة في sysdec.js" 1 "$([ "$(grep -c "بند 438/439" sysdec.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 448: ترقيم باتشات الترجمة موثّق في sysdec.js" 1 "$([ "$(grep -c "بند 448" sysdec.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 448: نفس التوثيق في public/app.js جنب p54h22" 1 "$([ "$(grep -c "بند 448" public/app.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 123: _emgOK + شريط تنبيهات أمان (sec-alerts) موثقين" 1 "$([ "$(grep -c "بند 123" server.js)" -ge 2 ] && [ "$(grep -c "sec-alerts" server.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 150: استثناء المالك بس (_isOwner/_highNoEmail) في server.js" 1 "$([ "$(grep -c "بند 150" server.js)" -ge 1 ] && [ "$(grep -c "_highNoEmail" server.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 489: waybill_terms/agreement_terms هو المصدر وقت الطباعة (bol.js + meta.js)" 1 "$([ "$(grep -c "بند 489" bol.js)" -ge 1 ] && [ "$(grep -c "بند 489" meta.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 490: تنفيذ مدد الاحتفاظ (retention.js) موثّق" 1 "$([ "$(grep -c "بند 490" retention.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 496: /privacy و/en/privacy منشورين فعليًا" 1 "$([ "$(grep -c "بند 496" server.js)" -ge 1 ] && [ -f public/privacy.html ] && [ -f public/en/privacy.html ] && echo 1 || echo 0)"
check "بند 338: PRIV_ROLES تفعيل فوري في otp.js" 1 "$([ "$(grep -c "بند 338" otp.js)" -ge 1 ] && [ "$(grep -c "PRIV_ROLES" otp.js)" -ge 2 ] && echo 1 || echo 0)"
check "بند 339: بوابة إيميل غير متحقق في server.js + channels.js" 1 "$([ "$(grep -c "بند 339" server.js)" -ge 1 ] && [ "$(grep -c "بند 339" channels.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 340: مفتاح otp_breakglass_until مؤقت" 1 "$([ "$(grep -c "بند 340" server.js)" -ge 1 ] && [ "$(grep -c "otp_breakglass_until" public/app.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 341: موثّق (مبني على 338 + TTL=5د الموجود)" 1 "$([ "$(grep -c "بند 341" patches/trace-338-339-340-341.js)" -ge 1 ] && echo 1 || echo 0)"
check "بنود 6/26: سطر تأمين منفصل + اعتماده في compute.js" 1 "$([ "$(grep -c "بنود 6/26" compute.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 512: حساب العربية الخاص (caracct.js) موثّق" 1 "$([ "$(grep -c "بند 512" caracct.js)" -ge 1 ] && echo 1 || echo 0)"
check "مراجعة الشروط (بند ١٥): رقم إصدار الشروط يتطبع على البوليصة" 1 "$([ "$(grep -c "إصدار الشروط الساري على هذه النقلة" bol.js)" -ge 1 ] && echo 1 || echo 0)"
check "مراجعة الشروط (بند ١٧): عنوان ديناميكي في صفحات site-preview" 1 "$([ "$(grep -c "نفس منطق الاستبدال الديناميكي" server.js)" -ge 1 ] && echo 1 || echo 0)"
check "ملفات site-preview خالية من العنوان القديم المطبوع حرفيًا" 1 "$([ "$(grep -rl "جامعة الدول العربية، المهندسين" public/site-preview public/site-preview-v1 2>/dev/null | wc -l)" -eq 0 ] && echo 1 || echo 0)"
check "بند 348: كود تأكيد أول جهاز للمالك (devices.js) موثّق" 1 "$([ "$(grep -c "بند 348 (الموانع" devices.js)" -ge 1 ] && echo 1 || echo 0)"
check "بنود 124/140 (backupx.js) موثّقة" 1 "$([ "$(grep -c "بند 124 (الموانع" backupx.js)" -ge 1 ] && echo 1 || echo 0)"
check "بنود 347/144/387 (nightly.js) موثّقة" 1 "$([ "$(grep -c "بند 347 (الموانع" nightly.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 495: REVIEW_DOCS تضيف رخصة/سجل/تأمين لشاشة اعتماد الموظفين" 1 "$([ "$(grep -c "بند 495 (الموانع" driver.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 384: فحص سجل/تأمين السواق في licgate.js (خلف docsgate.enforce)" 1 "$([ "$(grep -c "بند 384 (الموانع" licgate.js)" -ge 1 ] && echo 1 || echo 0)"
check "بند 384/495: تتبع منطقي (patches/trace-384-495.js) عدّى" 1 "$(node patches/trace-384-495.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 168: عمودي price_confirmed_at/by (migration) في portal.js" 2 "$(grep -c "price_confirmed_at\|price_confirmed_by" portal.js)"
check "بند 168: مسار العميل confirm-price في portal.js" 1 "$(grep -c "confirm-price" portal.js)"
check "بند 168: حارس offers-accept.js على price_confirm_enforce" 2 "$(grep -c "price_confirm_enforce" offers-accept.js)"
check "بند 168: الإعداد price_confirm_enforce مضاف لـ KNOWN في server.js" 1 "$(grep -c "price_confirm_enforce" server.js)"
check "بند 168: تتبع منطقي (patches/trace-168.js) عدّى" 1 "$(node patches/trace-168.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 408: عمودي data_confirmed_at/by (migration) في portal.js" 4 "$(grep -c "data_confirmed_at\|data_confirmed_by" portal.js)"
check "بند 408: مسار العميل confirm-data في portal.js" 1 "$(grep -c "confirm-data" portal.js)"
check "بند 408: حارس server.js على data_confirm_enforce" 3 "$(grep -c "data_confirm_enforce" server.js)"
check "بند 408: تتبع منطقي (patches/trace-408.js) عدّى" 1 "$(node patches/trace-408.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 419: special_terms مطبوعة في bol.js" 1 "$(grep -c "s.special_terms" bol.js)"
check "بند 419: special_terms ظاهرة للعميل في portal.js (عرض السعر)" 1 "$(grep -c "special_terms: f.special_terms" portal.js)"
check "بند 411: det_clause مطبوع في bol.js" 1 "$(grep -c "s.det_clause" bol.js)"
check "بند 419/411: تتبع منطقي (patches/trace-419-411.js) عدّى" 1 "$(node patches/trace-419-411.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 194 (FM-30): عمود safety_rules في cargo.js" 1 "$(grep -c "ADD COLUMN safety_rules" cargo.js)"
check "بند 194 (FM-30): القراءة للعميل تتضمن safety_rules في portal.js" 1 "$(grep -c "name,safety_rules FROM cargo_types" portal.js)"
check "بند 194 (FM-30): تتبع منطقي (patches/trace-194.js) عدّى" 1 "$(node patches/trace-194.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 9 (باتش 25): توثيق دليل قفل التسليم وأمر الشغل في server.js" 1 "$(grep -c "بند 9 (باتش 25" server.js)"
check "بند 62: توثيق دليل كانبان العمليات في public/app.js" 1 "$(grep -c "بند 62 (دليل ملف:سطر" public/app.js)"
check "بندين 510/511: توثيق دليل نص وسيط-مش-ناقل في meta.js" 1 "$(grep -c "بندين 510/511" meta.js)"
check "بند 465: eta-invoice-service.js متربط في invoices.js (require)" 1 "$(grep -c "require('./eta-invoice-service')" invoices.js)"
check "بند 465: القفل الرئيسي eta_enabled قبل أي بناء/تسجيل" 3 "$(grep -c "eta_enabled=false" invoices.js)"
check "بند 465: الأقفال التلاتة (eta_enabled/ETA_DRY_RUN/ETA_LIVE_SEND_CONFIRMED) مضافة لـ KNOWN في server.js" 2 "$(grep -c "'eta_enabled'\|'ETA_DRY_RUN'\|'ETA_LIVE_SEND_CONFIRMED'" server.js)"
check "بند 465: مفاتيح ETA_SELLER_*/ETA_MODE للمالك/الإدارة فقط في server.js" 1 "$(grep -c "وضع الفاتورة الإلكترونية (ETA) للمالك فقط" server.js)"
check "بند 465: تسجيل أسماء أسرار ETA في خزنة secrets.js (من غير قيمة)" 1 "$(grep -c "SEC.register('ETA_CLIENT" invoices.js)"
check "بند 465: فاتورة ملغاة توقف قبل أي بناء (حراسة دفاعية)" 1 "$(grep -c "invoice_cancelled" invoices.js)"
check "بند 465: تتبع منطقي (patches/trace-465.js) عدّى" 1 "$(node patches/trace-465.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 465: الموديول النقي eta-invoice-service.js self-test لسه عدّي (ما اتلمسش منطقه)" 1 "$(node eta-invoice-service.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 459: توثيق دليل منع عمولة الوكيل قبل إثبات التسليم في agent.js" 1 "$(grep -c "بند 459 (دليل ملف:سطر" agent.js)"
check "بند 30: توثيق دليل شاشة التحميل/CSS الحرج في public/app.js" 1 "$(grep -c "بند 30 (دليل ملف:سطر" public/app.js)"
check "بند 40: توثيق دليل إظهار سبب فشل الحفظ في public/app.js" 1 "$(grep -c "بند 40 (دليل ملف:سطر" public/app.js)"
check "بند 44: توثيق دليل رسالة صلاحية الموقع في public/app.js" 1 "$(grep -c "بند 44 (دليل ملف:سطر" public/app.js)"
check "بند 45: خيار «بدون مهلة» الوهمي اتشال من public/app.js" 0 "$(grep -c "\['', 'بدون مهلة'\]" public/app.js)"
check "بنود 30/40/44/45: تتبع منطقي (patches/trace-30-40-44-45.js) عدّى" 1 "$(node patches/trace-30-40-44-45.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 529: account بقى acctItem مستقل في portalNav (مش items.push)" 0 "$(grep -c "items\.push(\['account'" public/app.js)"
check "بند 529: portalShell بيفكّ {items, acctItem} من portalNav()" 1 "$(grep -c "const m = S.meta, hm = PORTAL.home, { items, acctItem } = portalNav()" public/app.js)"
check "بند 529: agNav بيفصل account عن صف الإدارات (AG_SECTIONS.filter)" 1 "$(grep -c "AG_SECTIONS.filter((\[k\]) => k !== 'account')" public/app.js)"
check "بند 530: روابط الصيانة/الطلبات/الأسطول جوه حساب الوكيل (agSecPanel)" 1 "$(grep -c "\['maint', 'الصيانة'\], \['join', 'الطلبات'\], \['fleet', 'الأسطول'\]" public/app.js)"
check "بند 530: روابط truckexp/requests/trucks/car جوه كشف حساب المالك (portalAccount)" 3 "$(grep -c "hm.kind !== 'client'" public/app.js)"
check "بندين 529/530: تتبع منطقي (patches/trace-529-530.js) عدّى" 1 "$(node patches/trace-529-530.js > /dev/null 2>&1 && echo 1 || echo 0)"
check "بند 500: gl_approve_limit مضاف لـ KNOWN whitelist" 1 "$(grep -c "'gl_approve_limit'\]" server.js)"
check "بند 500: gl_approve_limit مرجّع في GET /meta (عشان الشاشة تعرض القيمة المحفوظة)" 1 "$(grep -c "otp_breakglass_until: S.otp_breakglass_until || '', gl_approve_limit: S.gl_approve_limit }," server.js)"
check "بند 500: فالديتور gl_approve_limit (admin بس) في PUT /settings" 1 "$(grep -c "if ('gl_approve_limit' in b)" server.js)"
check "بند 500: حقل glCap في شاشة الإعدادات (public/app.js)" 1 "$(grep -c "const glCap = h('input'" public/app.js)"
check "بند 500: gl.js نفسه (منطق الاعتماد/الترحيل) ما اتلمسش" 1 "$(grep -c "const GL_APPROVE_LIMIT_DEFAULT = 5000;" gl.js)"
check "بند 500: تتبع منطقي (patches/trace-500.js) عدّى" 1 "$(node patches/trace-500.js > /dev/null 2>&1 && echo 1 || echo 0)"

check "بند 526: بوابة رخصة النقل البري مطبقة في الترشيح (recommend.js → licgate.carrier)" 1 "$(grep -c "LG.carrier(c.maps.par.get(spCode)" recommend.js)"
check "بند 526: بوابة رخصة النقل البري مطبقة في مرشحي النشر والسوق المفتوح (quotes.js)" 2 "$(grep -c "LG.carrier(sp)" quotes.js)"
check "بند 526: اختبار على قاعدة حقيقية (test/carrier-docs.test.cjs) عدّى" 1 "$(node test/carrier-docs.test.cjs > /dev/null 2>&1 && echo 1 || echo 0)"

echo "== node -c على كل الملفات المعدّلة/الجديدة =="
for f in server.js hr.js public/app.js compute.js meta.js bkkeypair.js bkcrypto.js nightly.js landing.js landing-pw.js fintestkey.js statements.js journal.js tax.js restore-nightly-dzbk2.js backupx.js devplan.js bkconfirm.js mail.js automation.js devices.js seo.js linking.js agent.js sysdec.js bol.js retention.js otp.js channels.js patches/trace-338-339-340-341.js caracct.js devices.js driver.js drvgate.js licgate.js patches/trace-384-495.js portal.js offers-accept.js patches/trace-168.js patches/trace-408.js patches/trace-419-411.js cargo.js patches/trace-194.js invoices.js eta-invoice-service.js patches/trace-465.js quotes.js patches/trace-30-40-44-45.js patches/trace-529-530.js gl.js patches/trace-500.js recommend.js test/carrier-docs.test.cjs; do
  if node -c "$f" >/dev/null 2>&1; then echo "  OK   node -c $f"; else echo "  FAIL node -c $f"; FAIL=1; fi
done
if bash -n ops-tools/deploy.sh >/dev/null 2>&1; then echo "  OK   bash -n ops-tools/deploy.sh"; else echo "  FAIL bash -n ops-tools/deploy.sh"; FAIL=1; fi

echo
if [ "$FAIL" -eq 0 ]; then echo "GATE: PASS"; exit 0; else echo "GATE: FAIL"; exit 1; fi
