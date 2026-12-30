'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «خطة السداد والبوابة»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-payment-plan-sentences.test.js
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
const TPL = [
  ['اتفتح أمر {code}', { code: 'WO-1' }, 'Order opened WO-1'],
  [' · العربون المطلوب: {v}', { v: '2,000 ج.م' }, ' · Required deposit: 2,000 ج.م'],
  ['وضع البوابة: {v}', { v: 'live' }, 'Gateway mode: live'],
  ['جدول السداد المعتمد في النظام: {a}٪ / {b}٪ / {c}٪.', { a: 30, b: 50, c: 20 }, 'Approved payment schedule: 30% / 50% / 20%.'],
  ['محصّل {v}', { v: '500 ج.م' }, 'Collected 500 ج.م'],
  ['استحقاق {d}', { d: '01/02/2027' }, 'Due 01/02/2027'],
  ['بنود الخطة — {code}', { code: 'OP-9' }, 'Plan items — OP-9'],
  ['اتسجل القرار: {st}', { st: 'موافق' }, 'Decision recorded: موافق'],
  ['مفيش حسابات مسجلة لمالك السيارة {owner}.', { owner: 'OWN-1' }, 'No accounts recorded for truck owner OWN-1.'],
  ['سبب إيقاف حساب الصرف للمالك {owner}:', { owner: 'OWN-1' }, 'Reason for pausing the owner payout account OWN-1:'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
const miss = 'مفيش خطة سداد للنقلة {code} — يا إما الكود مش صح، يا إما النقلة لسه مالهاش إجمالي متفق عليه.';
ok(byAr.has(miss) && !!byAr.get(miss).en, 'قالب «مفيش خطة سداد» موجود بترجمته');
ok((trfEn ? trfEn(miss, { code: 'OP-9' }) : '').indexOf('OP-9') > 0, 'والكود بيظهر جوه الجملة الإنجليزية');
for (const o of ["'اتفتح أمر ' +", "'مفيش خطة سداد للنقلة ' +", "' · العربون المطلوب: ' +", "'وضع البوابة: ' +", "'جدول السداد المعتمد في النظام: ' +", "'محصّل ' +", "'استحقاق ' +", "'بنود الخطة — ' +", "'اتسجل القرار: ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
