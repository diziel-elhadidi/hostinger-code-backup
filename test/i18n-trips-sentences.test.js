'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «الرحلات» (بوابة العميل)
//
// ٨ لزقات حقيقية اتحوّلت لقالب واحد بمتغيّرات: رقم الطلب · تأكيد البوليصة ·
// الأدوار المطلوبة · سطر ملخّص النقلات · المقطورة · شروط الدفع (مقدم/آجل).
// الـ«تسميات» اللي وراها عنصر غامق (زي «سعر اليوم: ») **مش** جزء من الشغل —
// دي تنسيق مقصود ومش بتتفصل في الترجمة.
//
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-trips-sentences.test.js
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
const make = (dict) => (m ? new Function('tr', m[0] + '\nreturn trf;')((s) => (dict[s] === undefined ? s : dict[s])) : null);
const trfEn = make(EN), trfAr = make((s) => s);
ok(!!trfEn && !!trfAr, 'trf الحقيقية اتحمّلت من الملف');

const TPL = [
  ['طلب رقم {code}', { code: 'REQ-77' }, 'Request REQ-77'],
  ['تأكيد الموافقة على البوليصة {no} (إصدار {v})؟', { no: 'DZL-9', v: '3' }, 'Confirm approval of waybill DZL-9 (version 3)?'],
  ['الأدوار المطلوبة: {v}', { v: 'سواق، مشرف' }, 'Required roles: سواق، مشرف'],
  ['نقلات {t} • اتسلمت {d} • شغالة {a}', { t: 12, d: 9, a: 3 }, 'Trips 12 • delivered 9 • active 3'],
  [' • محسوب {i} • باقي {b}', { i: '5,000', b: '1,200' }, ' • invoiced 5,000 • balance 1,200'],
  ['مقطورة {t}', { t: 'TR-1' }, 'Trailer TR-1'],
  ['مقدم {p}٪ والباقي عند التسليم', { p: '40' }, '40% advance, rest on delivery'],
  ['آجل {n} يوم', { n: '30' }, 'Credit 30 days'],
];

for (const [tpl, vars, want] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس متغيّرات: ' + tpl, ar);
}

// اللزق القديم مشي
for (const o of ["'طلب رقم ' + x.code", "'الأدوار المطلوبة: ' +", "x.trailer ? 'مقطورة ' + x.trailer", "'مقدم ' + (r.advance_pct", "'آجل ' + (r.pay_days"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}

// التسميات المقصودة ما اتلمستش (قرار main: تسيبها زي ما هي)
ok(APP.indexOf("'سعر اليوم: ', h('b'") > -1 || APP.indexOf("'سعر اليوم: '") > -1, 'تسمية «سعر اليوم: » سايبينها مع عنصرها الغامق');
ok(!/trf\('سعر اليوم/.test(APP), 'مفيش تحويل للتسميات — التنسيق زي ما هو');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
