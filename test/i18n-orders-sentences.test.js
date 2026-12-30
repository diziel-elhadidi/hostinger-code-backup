'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «الطلبات/الرحلات» في بوابة العميل
//
// ٨ جمل كانت بتتلزق في الكود: «اعتراضك المسجّل: » + نص، «تأكيد والدفع » + مبلغ،
// «القسط » + مبلغ، «أول قسط » + تاريخ، «طريقتك الحالية: » + طريقة، «ينتهي » + تاريخ،
// «المكان: » + مكان، «نسبة توثيق العربية » + رقم + «٪».
// القاعدة: تجميع في الكود عبر قالب واحد + ترجمة كاملة — مفيش قيمة مخزّنة اتغيّرت.
//
// التيست بيشغّل trf الحقيقية بقاموس مبني من i18n/catalog.json (يعني بيقيس الترجمة
// الفعلية اللي هتتعرض)، ويتأكد إن اللزق القديم مشي.
//   node test/i18n-orders-sentences.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));

const byAr = new Map();
for (const v of Object.values(CAT.entries)) if (v && v.ar) byAr.set(v.ar, v);
const EN = {};
for (const [ar, v] of byAr) EN[ar] = v.en || ar;

const m = APP.match(/function trf\(tpl, vars\) \{[\s\S]*?\n\}/);
ok(!!m, 'دالة trf موجودة');
const make = (dict) => (m ? new Function('tr', m[0] + '\nreturn trf;')((s) => (dict[s] === undefined ? s : dict[s])) : null);
const trfEn = make(EN), trfAr = make((s) => s);

const TPL = [
  ['اعتراضك المسجّل: {v}', { v: 'المبلغ مش مطابق' }, 'Your recorded objection: المبلغ مش مطابق'],
  ['تأكيد والدفع {amt}', { amt: '1,250 ج.م' }, 'Confirm and pay 1,250 ج.م'],
  ['القسط {amt}', { amt: '900 ج.م' }, 'Installment 900 ج.م'],
  ['أول قسط {d}', { d: '2027-01-05' }, 'First installment 2027-01-05'],
  ['طريقتك الحالية: {v}', { v: 'تحويل بنكي' }, 'Your current method: تحويل بنكي'],
  ['ينتهي {d}', { d: '2027-02-01' }, 'Ends 2027-02-01'],
  ['المكان: {v}', { v: 'الإسكندرية' }, 'Place: الإسكندرية'],
  ['نسبة توثيق العربية {p}٪', { p: '80' }, 'Truck documentation 80%'],
];

for (const [tpl, vars, want] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e, 'القالب في القاموس: ' + tpl);
  if (!e) { checks += 2; fails += 2; continue; }
  ok(!!e.en, 'له ترجمة إنجليزية: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي: القالب كامل والقيمة محقونة — ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1 && ar.indexOf(vars[Object.keys(vars)[0]]) > -1, 'عربي: القالب كامل والقيمة ظاهرة — ' + tpl, ar);
}

// اللزق القديم مشي
const OLD = [
  "'اعتراضك المسجّل: ' +",
  "'تأكيد والدفع ' +",
  "'القسط ' + pMoney",
  "'أول قسط ' + fmtDate",
  "'طريقتك الحالية: ' +",
  "'ينتهي ' + fmtDate",
  "'المكان: ' + d.place",
  "'نسبة توثيق العربية '",
];
for (const o of OLD) ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);

// المخرج المولّد متزامن
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
ok(ENJS.indexOf('Truck documentation') > -1 && ENJS.indexOf('Confirm and pay') > -1, 'public/i18n-en.js فيه الترجمات الجديدة');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
