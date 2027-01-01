'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — دفعة «متفرقة ٧» (٢٥ قالب: مزامنة · أحمال ومحاور · نسخ احتياطي · استيراد)
//   node test/i18n-misc-batch7-sentences.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const byAr = new Map(); for (const v of Object.values(CAT.entries)) if (v && v.ar) byAr.set(v.ar, v);
const EN = {}; for (const [ar, v] of byAr) EN[ar] = v.en || ar;
const m = APP.match(/function trf\(tpl, vars\) \{[\s\S]*?\n\}/);
const make = (dict) => (m ? new Function('tr', m[0] + '\nreturn trf;')((s) => (dict[s] === undefined ? s : dict[s])) : null);
const trfEn = make(EN), trfAr = make((s) => s);
const vars = (t) => (String(t).match(/\{\w+\}/g) || []).join(',');
const TPL = [
  [' — آخر مزامنة ناجحة {v1}'],
  [' · توقفت {v1}'],
  [' الرقم مؤقت — الصف فيه تعارض في المصدر (المطبوع {v1}، ومجموع المحاور {v2}).'],
  ['الوزن {v1} طن: زيادة {v2}% — فوق ٥٪ وحتى ٢٥٪: مسموح بغرامة.'],
  [' · تصعيد: {v1}'],
  [' · اتحسم بواسطة {v1}'],
  [' · الموافقة التانية {v1}{v2}'],
  ['وثيقة {v1}'],
  ['مستحيل — الفارغ {v1} طن'],
  ['لديها حمولة مسجلة: {v1} من {v2}{v3}'],
  ['شاحنات مسجّلة بتكوين محاور: {v1} من {v2}. ما ليس له تكوين محاور بياخد الحد الافتراضي من الإعدادات، وبيتسجل تحذير في التدقيق بدل الرفض.'],
  ['أدمن من غير تطبيق توثيق (البديل الآمن لو الإيميل وقع): {v1}'],
  ['تم النسخ{v1}'],
  ['نسخة الأمان قبل الاسترجاع: {v1}'],
  ['آخر نسخة ناجحة: {v1}.'],
  ['حساب المالك الحالي: {v1} — النسخ الاحتياطي متاح له فقط.'],
  ['⏸ غير مفعّل. {v1}'],
  ['ظاهر {v1} من {v2} — مرتبة بالنقلات الفعلية أولاً'],
  ['الحد المتوقع للنوع: {v1} كجم{v2}{v3}'],
  ['الناقص: {v1}'],
  ['مطابق {v1} · سيُحدَّث {v2} · موجود أصلاً {v3} · مش موجود {v4} · لوحة مكررة {v5} · خطأ {v6}{v7}'],
  ['إجمالي {v1} · تحتاج مراجعة {v2}{v3}'],
  [' • أعمدة قديمة ستُوضع في الملاحظات: {v1}'],
  ['مسح للقراءة فقط: مفيش أي كتابة ولا تعديل في القديمة ولا في الجديدة. المسار: {v1}'],
  ['خطأ: {v1}'],
];
for (const [tpl] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  if (!e) continue;
  ok(vars(e.en) === vars(tpl), 'نفس المتغيّرات: ' + tpl, vars(e.en));
  const got = trfEn ? trfEn(tpl, { v1: 'X1', v2: 'X2', v3: 'X3', v4: 'X4', v5: 'X5', v6: 'X6', v7: 'X7' }) : '';
  ok(got.indexOf('X1') > -1 && got.indexOf('{') === -1, 'إنجليزي: القيم اتحقنت: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, { v1: 'X1', v2: 'X2', v3: 'X3', v4: 'X4', v5: 'X5', v6: 'X6', v7: 'X7' }) : '';
  ok(ar.indexOf('X1') > -1 && ar.indexOf('{') === -1, 'عربي: القيم اتحقنت: ' + tpl, ar);
}
for (const o of ["'وثيقة ' +", "'مستحيل — الفارغ ' +", "'أدمن من غير تطبيق توثيق (البديل الآمن لو الإيميل وقع): ' +", "'تم النسخ' +", "'نسخة الأمان قبل الاسترجاع: ' +", "'آخر نسخة ناجحة: ' +", "'حساب المالك الحالي: ' +", "'⏸ غير مفعّل. ' +", "'الحد المتوقع للنوع: ' +", "'مطابق ' +", "'إجمالي ' +", "'مسح للقراءة فقط: ' +", "'خطأ: ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
