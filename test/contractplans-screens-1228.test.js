'use strict';
// ============================================================================
// test/contractplans-screens-1228.test.js — شاشات خطط النقل المتعاقد عليها
// ٢٦٥٧ · ٢٦٥٨ · ٢٦٥٩ · ٢٦٦٠ · ٢٦٦١ · ٢٦٦٢ · ٢٦٦٤ — المواصفة docs/contractplans-screens.md
// الشاشات في public/contractplans.js والهوك في public/app.js.
//   node test/contractplans-screens-1228.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const APP = R('public/app.js'), HTML = R('public/index.html');
const RAW = R('public/contractplans.js');
// الكود من غير تعليقات: قواعد «مفيش كلمة كذا» و«مفيش أرقام عربي» بتتقاس على الكود اللي بيترسم،
// والتعليقات بتشرح القاعدة نفسها فبتوقّع الفحص غلط.
const UI = RAW.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

// ---------- ١) الهوك: الراوت والقايمة والتحميل ----------
ok(/<script src="\/contractplans\.js/.test(HTML), 'الملف متحمّل في index.html');
ok(APP.includes("k === 'contract-plans' && hm.kind === 'client'") && APP.includes('pageContractPlans(parts[1]'), 'راوت العميل #/contract-plans في portalRoute');
ok(APP.includes("items.push(['contract-plans', 'خطط النقل المتعاقدة'"), 'شاشة العميل في قايمة portalNav');
ok(APP.includes("k === 'contractplans'") && APP.includes('pageContractPlansStaff(main'), 'راوت الستاف #/contractplans');
ok(APP.includes("NAV.push(['contractplans', 'خطط النقل المتعاقدة'])"), 'شاشة الستاف في NAV');
ok(/\(k === 'contractplans'\) \? \[[^\]]+\]\.includes\(m\.user\.role\)/.test(APP), 'صلاحية شاشة الستاف مضبوطة في _allowedBase');
ok(/home\|shipment\|order\|account\|trucks\|drivers\|requests\|request\|quotes\|me\|offers\|contract-plans/.test(APP), 'هاش العميل مسموح في بوابة الدخول (مايترميش على #/home)');

// ---------- ٢) العميل: ٣ شاشات ----------
ok(/async function clientList\(/.test(UI), 'شاشة ٢.١ — قايمة خطط العميل');
ok(/function clientForm\(/.test(UI), 'شاشة ٢.٢ — خطة جديدة');
ok(/async function clientDetail\(/.test(UI), 'شاشة ٢.٣ — تفاصيل الخطة');
ok(UI.includes("'مفيش خطط نقل لسه — اعمل خطة جديدة'"), 'نص الحالة الفاضية بالحرف من المواصفة');
ok(UI.includes('موقوفة مؤقتًا'), 'شارة «موقوفة مؤقتًا» على الخطة الموقوفة');
// قاعدة الحسبة الواحدة (قرار محمد ٣:٣٨ م): الشاشة مابتحسبش قيمة الخطة — بتوري مجموع الجدول والسيرفر بيقارن.
// قديم: «قيمة الخطة: Y · مجموع الجدول: X» (كان بيتحسب ضرب كمية×سعر في الشاشة) ← جديد: مجموع الجدول + إحالة للسيرفر.
ok(UI.includes("'مجموع الجدول: '") && UI.includes('السيرفر بيقارنه بقيمة الخطة'), 'السطر الحي: مجموع الجدول، والمطابقة على السيرفر');
ok(!/Number\(qty\.value\) ?\* ?Number\(price\.value\)|Number\(rvQty\.value\) ?\* ?Number\(rvPrice\.value\)/.test(UI), 'مفيش ضرب كمية×سعر في الشاشة (قاعدة الحسبة الواحدة)');
// ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): رسالة ما بعد الحفظ اتحوّلت من «محتاجة اعتماد» لـ«تحتاج اعتماد». التيست بيدوّر على النص الظاهر، فاتحدّث المطلوب للنص الجديد. مفيش منطق اتغيّر.
ok(UI.includes('الخطة اتسجلت مسودة — تحتاج اعتماد ديزل قبل التشغيل'), 'رسالة ما بعد الحفظ');
ok(UI.includes('الاعتماد والتشغيل والتعديل من ديزل'), 'الملاحظة الثابتة في تفاصيل العميل');
ok(UI.includes("'الإصدارات'"), 'قايمة الإصدارات للقراءة فقط');

// ---------- ٣) الستاف: الستة ----------
ok(/async function staffList\(/.test(UI), 'شاشة ٣.١ — قايمة كل الخطط');
ok(UI.includes('مقاول موجود ونوعه متحدد') && UI.includes('جدول سداد فيه مواعيد وطرق'), 'شاشة ٣.٢ — شيك ليست الاعتماد');
ok(UI.includes("'الخطة معتمدة — جاهزة للتشغيل'"), 'رسالة نجاح الاعتماد');
ok(UI.includes("'توليد طلبات'") && UI.includes('المتبقي على الخطة'), 'شاشة ٣.٣ — توليد بمعاينة (المتبقي من السيرفر)');
ok(!/each ?\* ?cnt|want = Math\.round/.test(UI), 'توليد: مفيش حساب إجمالي في الشاشة');
ok(UI.includes('سبب التعديل') && UI.includes('هيتحفظ إصدار جديد'), 'شاشة ٣.٤ — تعديل بإصدار بسبب إلزامي');
ok(UI.includes('سبب الإيقاف') && UI.includes('التوليد بيقف'), 'شاشة ٣.٥ — إيقاف/استئناف بتحذيره');
ok(UI.includes('مطابقة السداد'), 'شاشة ٣.٦ — مطابقة السداد');

// ---------- ٤) الراوتات المستخدمة = اللي في الموديول ----------
const used = Array.from(new Set((UI.match(/'portal\/contract-plans[^']*'|'contract-plans[^']*'/g) || []).map((x) => x.slice(1, -1))));
ok(used.includes('portal/contract-plans'), 'العميل بيقرا/يكتب على portal/contract-plans');
ok(used.includes('contract-plans'), 'الستاف على contract-plans');
['/meter', '/payments', '/versions'].forEach((x) => ok(UI.includes("+ '" + x + "'"), 'العميل بيستخدم :id' + x + ' (موجود في serve)'));
['/approve', '/start', '/generate', '/revise', '/pause', '/resume'].forEach((x) => ok(used.includes('contract-plans/' + x) || used.some((u) => u === 'contract-plans/' + x) || UI.includes("act('" + x.slice(1) + "'"), 'الستاف بيستخدم :id' + x + ' (موجود في serveStaff)'));

// ---------- ٥) قاعدة العميل الحاكمة ----------
['سعر العربية', 'التأمين', 'تليفون السواق', 'هامش', 'عمولة'].forEach((w) => ok(!UI.includes(w), 'شاشة العميل مافيهاش «' + w + '»'));
ok(!/'portal\/contract-plans\/' \+ id \+ '\/pay'/.test(UI) && !UI.includes("act('pay'"), 'مفيش تسجيل سداد من شاشة العميل (قرار محمد لسه مفتوح)');
const genCall = (UI.match(/act\('generate', \{[^}]*\}/) || [''])[0];
ok(genCall && !/price/.test(genCall), 'توليد الطلبات مابيبعتش سعر (السعر من الخطة)', genCall);
ok(/inputmode: 'decimal'/.test(UI), 'خانات الأرقام رقمية');

// ---------- ٦) لغة واحدة وأرقام لاتينية ----------
ok(!/[٠-٩]/.test(UI), 'مفيش أرقام عربي-هندي في الشاشات');
ok(/toLocaleString\('en-US'/.test(UI), 'الأرقام بتتطبع en-US');
ok(/const dmy = /.test(UI) && UI.includes("a[2] + '/' + a[1] + '/' + a[0]"), 'التاريخ dd/mm/yyyy مش أمريكي');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
