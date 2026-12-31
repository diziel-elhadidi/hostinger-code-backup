'use strict';
// ============================================================================
// test/DEF-201-257-ops-triage.test.cjs — فرز بنود «إدارة التشغيل» (٣١ ديسمبر ٢٠٢٦)
//   لكل بند: إما موديول موجود (تأكيد إيجابي)، أو بحث في الشجرة بيرجّع صفر (ناقص موثّق).
//   الناقص بيتطبع بس ومابيفشّلش التيست — عشان لما يتبني يتحول لتأكيد إيجابي.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
const has = (name) => fs.existsSync(path.join(ROOT, name));
const blob = files.map((f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return ''; } }).join('\n');
const hit = (re) => re.test(blob);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + x : '')); } };
const missing = [];
const note = (code, what, why) => { missing.push(code + ' — ' + what + ' (' + why + ')'); console.log('ناقص: ' + code + ' — ' + what + ' [' + why + ']'); };

// ---------- كود موجود (تأكيد إيجابي) ----------
ok(has('incidentscen.js'), 'DEF-217: قائمة أنواع الحوادث موجودة (incidentscen.js)', 'file');
ok(has('approvalstate.js'), 'DEF-212: حالة الاعتماد (approvalstate.js) موجودة', 'file');
ok(has('profitdist.js'), 'DEF-253: توزيع الحصص (profitdist.js) موجود', 'file');
ok(has('creditnotes.js') && hit(/creditnote/i), 'DEF-167: إشعارات الدائن مربوطة بالعجز (creditnotes.js + claims)', 'module');
ok(hit(/close_reason/), 'DEF-254: سبب الإغلاق مخزّن (close_reason)', 'field');
ok(hit(/dwell_block/), 'DEF-246: العطلة بالبلوكات (dwell_block)', 'field');
ok(hit(/arrive-load/), 'DEF-222: علامة «وصلت للتحميل» (driver/arrive-load)', 'route');
ok(hit(/trip_type/), 'DEF-225: نوع النقلة مخزّن (trip_type)', 'field');
ok(hit(/trucks_needed/), 'DEF-225: عدد الشاحنات على الطلب (trucks_needed)', 'field');
ok(has('quotes.js') && hit(/اكتمال العدد/), 'DEF-226: اكتمال العدد في عروض الأسعار (quotes.js)', 'module');
ok(hit(/acct_approve/), 'DEF-221: اعتماد الحسابات (acct_approve) في السيرفر', 'field');
ok(has('landing-rfq.js'), 'DEF-210: طلب عروض (landing-rfq.js) موجود', 'file');
ok(has('claims.js') && hit(/shortage/), 'DEF-250: بلاغ العجز (claims.js)', 'module');

// ---------- ناقص (صفر كود — موثّق) ----------
if (!hit(/emission|انبعاث/i)) note('DEF-202', 'حساب انبعاثات لكل نقلة', 'صفر ذكر في كل موديولات السيرفر');
if (!hit(/backhaul|عودة فارغة/i)) note('DEF-203', 'تقليل رحلات العودة الفارغة', 'صفر ذكر');
if (!hit(/delay_forecast|تنبؤ بالتأخير|delayForecast/i)) note('DEF-204', 'التنبؤ بالتأخير', 'صفر ذكر');
if (!hit(/planned_route|المسار المخطط/i)) note('DEF-207', 'المسار المخطط مقابل الفعلي', 'صفر ذكر');
if (!hit(/جانب الخصم|deduction_side/i)) note('DEF-220', 'جانب الخصم في المصروفات', 'صفر ذكر');
if (!hit(/extra_details|تفاصيل إضافية/i)) note('DEF-257', 'تفاصيل إضافية على الطلب', 'صفر ذكر');
if (!hit(/net_tons|net_load/i)) note('DEF-192', 'المطابقة بالحمولة الصافية', 'صفر ذكر');
if (!hit(/urgent_market|سوق.*عاجل|market.*urgent/i)) note('DEF-201', 'سوق للرحلات العاجلة', 'tripproblems.js بيعلّم «عاجل» بس مفيش سوق/عرض');
note('DEF-196', 'مطابقة حسب التقييم', 'candrules.js بيرشّح بالمستندات/الموبايل/الإيميل — مفيش تقييم');
note('DEF-205', 'تجميع حمولات متعددة', 'الموجود تسعير نوع consolidated في pricelayer بس — مفيش تجميع فعلي');

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail + ' · ناقص موثّق ' + missing.length);
process.exit(fail ? 1 : 0);
