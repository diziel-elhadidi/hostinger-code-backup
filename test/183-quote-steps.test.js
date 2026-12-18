'use strict';
// ============================================================================
// بند ١٨٣ (FM-12) — طلب نقل أونلاين بخطوات مرقمة + خطوة التأمين الإجبارية
//   node test/183-quote-steps.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'quote.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'quote.js'), 'utf8');
const LEAD = fs.readFileSync(path.join(ROOT, 'leadform.js'), 'utf8');

// الخطوات المرقمة
ok((HTML.match(/class="step-h"/g) || []).length === 3, 'تلات خطوات مرقمة في الفورم', String((HTML.match(/class="step-h"/g) || []).length));
for (const n of ['١', '٢', '٣']) ok(HTML.indexOf('<b>' + n + '</b>') > 0, 'الخطوة ' + n + ' مرقمة');
ok(HTML.indexOf('بيانات الشحنة') > 0, 'الخطوة ١: بيانات الشحنة');
ok(HTML.indexOf('بيانات التواصل') > 0, 'الخطوة ٢: بيانات التواصل');
ok(HTML.indexOf('التأمين على البضاعة') > 0, 'الخطوة ٣: التأمين على البضاعة');

// التأمين إجباري
ok(/role="radiogroup"[^>]*aria-label="التأمين على البضاعة"/.test(HTML), 'مجموعة اختيار للتأمين');
ok((HTML.match(/name="ins"/g) || []).length === 2, 'اختيارين: مؤمنة / غير مؤمنة');
ok(HTML.indexOf('value="مؤمنة"') > 0 && HTML.indexOf('value="غير مؤمنة"') > 0, 'القيمتين موجودين');
ok((HTML.match(/name="ins"[^>]*required/g) || []).length === 2, 'الاختيار مطلوب (required)');

// الفاليديشن والإرسال
ok(/querySelector\('input\[name="ins"\]:checked'\)/.test(JS), 'الفاليديشن بيقرا الاختيار');
ok(JS.indexOf('اختار حالة التأمين على البضاعة') > 0, 'رسالة خطأ لو مش مختار');
ok(JS.indexOf('body.ins = insEl.value') > 0, 'الاختيار بيتبعت مع الطلب');
ok(JS.indexOf('if (!insEl)') > 0, 'الإرسال بيتوقف لحد ما يختار');

// السيرفر بيحفظه
ok(LEAD.indexOf("['التأمين', f('ins', 20)]") > 0, 'السيرفر بيسجل التأمين في ملاحظات العميل المحتمل');

console.log(fails ? '\nFAILED 183 — ' + fails + '/' + checks : '\nOK 183 — ' + checks + '/' + checks + ' فحص: خطوات مرقمة + تأمين إجباري من الفورم للـCRM');
process.exit(fails ? 1 : 0);
