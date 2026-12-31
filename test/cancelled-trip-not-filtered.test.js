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
//   ٣) قايمة إعفاءات بالاسم والسبب (test/ops-cancelled-exemptions.json) + التيست ده: أي قراءة
//      جديدة من غير فلتر بتفشّل التيست فورًا، وأي إعفاء بايت بيفشّله كمان. (٢٨ ديسمبر: العدّاد اتشال)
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

// ٢) الإعفاءات بالاسم والسبب — مش عدّاد.
// ٢٨ ديسمبر ٢٠٢٦ (قرار main ١٠:١٤م): «خلي التيست يسمّي كل قراءة معفية وسبب الإعفاء، بدل ما
// يعدّ رقم سايب. تيست بيعدّ رقم هيكسر تاني أول ما حد يضيف سطر.» — الرقم اتشال، وبقى كل إعفاء
// له سطر باسمه وسببه في test/ops-cancelled-exemptions.json، وأي قراءة جديدة من غير فلتر بتفشّل
// التيست بالملف والنص، وكل إعفاء بايت (مش موجود في الكود) بيفشّل التيست كمان.
const EX = JSON.parse(fs.readFileSync(path.join(__dirname, 'ops-cancelled-exemptions.json'), 'utf8')).exemptions;
const now = {};
for (const h of scan()) { const k = h.file + '|' + String(h.text || '').replace(/\s+/g, ' ').slice(0, 160); (now[k] = now[k] || { file: h.file, count: 0 }).count++; }
const unlisted = Object.keys(now).filter((k) => !EX[k]);
ok(unlisted.length === 0, '٥) مفيش قراءة من operations من غير فلتر «ملغاة» برّه قايمة الإعفاءات', unlisted.slice(0, 3).map((k) => k.split('|')[0] + ' — ' + k.split('|')[1].slice(0, 80)).join(' · '));
const stale = Object.keys(EX).filter((k) => !now[k]);
ok(stale.length === 0, '٥ب) كل إعفاء مسجّل لسه موجود في الكود (مفيش إعفاء بايت)', stale.slice(0, 3).map((k) => k.split('|')[0]).join(' · '));
// كل إعفاء بيتطبع باسمه وسببه — القايمة دي هي العقد، مش عدّاد
let named = 0;
for (const k of Object.keys(now)) {
  const e = EX[k]; if (!e) continue;
  ok(!!e.reason && String(e.reason).trim().length > 3, '٦) إعفاء مسمّى: ' + now[k].file + ' — ' + e.reason);
  named++;
}
ok(named === Object.keys(now).length, '٦ب) كل قراءة موجودة ليها إعفاء بسبب مكتوب', named + '/' + Object.keys(now).length);

// ٣) الملفات المالية بتستخدم الفلتر لما تتكتب من جديد
const money = ['collect.js', 'payplan.js', 'dueswatch.js'];
for (const f of money) {
  const p = path.join(__dirname, '..', f);
  if (!fs.existsSync(p)) continue;
  const t = fs.readFileSync(p, 'utf8');
  const _reads = (t.match(/FROM\s+operations/gi) || []).length;
  const _unf = Object.keys(now).filter((k) => k.split('|')[0] === f).length;
  const _fil = _reads - _unf;
  ok(_unf === 0 || _fil > 0, '٧) ' + f + ': ' + _reads + ' قراءة · ' + _fil + ' مفلترة · ' + _unf + ' معفاة بالاسم', { reads: _reads, filtered: _fil, unfiltered: _unf });
}

console.log('إجمالي القراءات من غير فلتر دلوقتي: ' + scan().length);
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS');
process.exit(0);
