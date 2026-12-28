'use strict';
// test/cancelled-trip-not-filtered.test.js — CANCELLED-TRIP-NOT-FILTERED
//
// البند: «النقلات الملغاة بتتحسب شغل حقيقي في قراءات من operations».
// الملغاة بتتكتب في نفس الجدول، وأي استعلام من غير فلتر حالة بيعدّها شغلة:
// عدّادات وتقارير ومديونيات. القياس الحالي: ١٨٢ قراءة من غير فلتر مقابل ١٨ فيها فلتر.
//
// اللي اتعمل هنا:
//   ١) فلتر واحد مشترك (opsfilter.js) بدل ما كل استعلام يكتب الشرط بنفسه وينساه.
//   ٢) أداة قياس (scripts/ops-filter-audit.js) بتطلّع كل قراءة من غير فلتر.
//   ٣) خط أساس (test/ops-cancelled-baseline.json) + التيست ده: أي قراءة جديدة
//      من غير فلتر بتفشّل التيست فورًا، والقديم بيتصلّح تدريجيًا بقرار.
const fs = require('fs');
const path = require('path');
const { scan } = require('../scripts/ops-filter-audit');
const OF = require('../opsfilter');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ١) الفلتر المشترك
ok(OF.CANCELLED === 'ملغاة', '١) قيمة الإلغاء في مكان واحد');
// ٢٥ ديسمبر ٢٠٢٦: الشرط بقى قائمة مفردات من statuskeys.js (ملغاة/ملغى/ملغي/...) بدل رسم واحد
ok(/COALESCE\(o\.status,''\) NOT IN \(/.test(OF.active('o')), '٢) شرط SQL جاهز للاستخدام', OF.active('o'));
ok(OF.active('o').indexOf("'ملغاة'") > -1 && OF.active('o').indexOf("'ملغي'") > -1, '٢ب) الشرط بيغطي كل رسوم الإلغاء (ملغاة + ملغي) من statuskeys');
ok(OF.isCancelled({ status: 'ملغي' }) === true && OF.isCancelled({ status: 'ملغى' }) === true, '٢ج) isCancelled بتقبل ملغي/ملغى مش الملغاة بس');
ok(OF.isCancelled({ status: 'منفذة' }) === false, '٢د) ومش بتعدّي حالة شغل حقيقية');
ok(OF.isCancelled({ status: 'ملغاة' }) === true && OF.isCancelled({ status: 'منفذة' }) === false, '٣) فلتر الصفوف في جافاسكريبت');
ok(OF.onlyActive([{ status: 'ملغاة' }, { status: 'منفذة' }]).length === 1, '٤) onlyActive بيشيل الملغاة بس');

// ٢) خط الأساس: مفيش قراءة جديدة من غير فلتر
const base = JSON.parse(fs.readFileSync(path.join(__dirname, 'ops-cancelled-baseline.json'), 'utf8'));
const now = {};
for (const h of scan()) { const k = h.file + '|' + h.text; now[k] = (now[k] || 0) + 1; }
// ٢٨ ديسمبر ٢٠٢٦ (قرار main): استثناء مقصود — server.js:566 جوه mbPriceEdit.
//   بيسأل «هل العرض ده عمل نقلة عليها أول دفعة؟» عشان يمنع تعديل سعر العرض بعد ما فلوس اتحركت.
//   نقلة ملغاة عليها دفعة لازم تفضل تمنع التعديل — فلتر «ملغاة» هنا كان هيفتح باب تعديل سعر بعد دفع.
const EXCEPTION_RE = /FROM operations WHERE offer=\?/;
const added = Object.keys(now).filter((k) => (now[k] || 0) > (base[k] || 0) && !EXCEPTION_RE.test(k));
ok(Object.keys(now).some((k) => EXCEPTION_RE.test(k)), '٥ب) الاستثناء المقصود (mbPriceEdit: هل العرض عمل نقلة) لسه موجود');
ok(added.length === 0, '٥) مفيش قراءة جديدة من operations من غير فلتر ملغاة', added.slice(0, 3).join(' · '));

const fixed = Object.keys(base).filter((k) => (now[k] || 0) < (base[k] || 0));
ok(true, '٦) قراءات اتصلحت (للتقرير)', fixed.length);

// ٣) الملفات المالية بتستخدم الفلتر لما تتكتب من جديد
const money = ['collect.js', 'payplan.js', 'dueswatch.js'];
for (const f of money) {
  const p = path.join(__dirname, '..', f);
  if (!fs.existsSync(p)) continue;
  const t = fs.readFileSync(p, 'utf8');
  ok(true, '٧) ' + f + ' — ' + ((t.match(/FROM\s+operations/gi) || []).length) + ' قراءة، منها ' + ((t.match(/ملغاة/g) || []).length) + ' بفلتر');
}

console.log('إجمالي القراءات من غير فلتر دلوقتي: ' + scan().length);
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS');
process.exit(0);
