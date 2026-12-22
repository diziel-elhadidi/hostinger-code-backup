'use strict';
// ============================================================================
// test/uj-deliver-gate.test.js — سيناريو ٤: البضاعة ماتتسلمش والحساب مفتوح
//
// قرار محمد ٢٢ ديسمبر ٢٠٢٦ (نقلات الإثبات، سيناريو ٤):
//   «فرد مادفعش الباقي عند التفريغ: البضاعة ماتتسلمش لحد ما الحساب يتقفل».
// قبل: مرحلة ١٣ (تم التسليم) مالهاش أي بوابة — التسليم عدّى ٢٠٠ والباقي لسه مستحق.
// بعد: بوابة على التسليم. والشركة بشروط آجل مابتتقفلش — الآجل معلومة مش منع (سيناريو ٥).
//   node test/uj-deliver-gate.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let DG = null; try { DG = require('../delivergate'); } catch (e) { DG = null; }
ok(!!DG, 'موديول delivergate موجود');
if (!DG) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

const mk = (code, price, terms, status) => ({ code, offer: 'OF-' + code.slice(-1), client_price: price, cinv: price, status: status || 'تم التسليم', c_cur: 'جنيه' });
const OFFS = new Map([
  ['OF-A', { code: 'OF-A', pay_terms: 'on_delivery' }],
  ['OF-B', { code: 'OF-B', pay_terms: 'credit30' }],
  ['OF-C', { code: 'OF-C', pay_terms: 'on_delivery' }],
  ['OF-D', { code: 'OF-D', pay_terms: 'on_delivery' }],
  ['OF-E', { code: 'OF-E', pay_terms: 'on_delivery' }],
  ['OF-F', { code: 'OF-F', pay_terms: '' }]
]);
const comp = { maps: { off: OFFS, ops: new Map([
  ['OP-A', mk('OP-A', 10000, 'on_delivery')],
  ['OP-B', mk('OP-B', 10000, 'credit30')],
  ['OP-C', mk('OP-C', 10000, 'immediate')],
  ['OP-D', mk('OP-D', 0, 'on_delivery')],
  ['OP-E', mk('OP-E', 10000, 'on_delivery', 'ملغاة')],
  ['OP-F', mk('OP-F', 10000, '')]
]) } };
const paidMap = { 'OP-A': 4000, 'OP-B': 0, 'OP-C': 10000, 'OP-D': 0, 'OP-E': 0, 'OP-F': 3000 };
const deps = { comp, paidFor: (c, code) => ({ collected: paidMap[code] || 0 }) };
const chk = (code) => DG.check(code, comp, deps);

// ---------- ١) سيناريو ٤: الباقي مستحق → ممنوع ----------
const a = chk('OP-A');
ok(a.ok === false && a.why === 'BALANCE_OPEN', 'سيناريو ٤: فرد دفع ٤٠٠٠ من ١٠٠٠٠ → التسليم ممنوع');
ok(a.due === 10000 && a.collected === 4000 && a.missing === 6000, 'الفرق محسوب بالظبط: ١٠٠٠٠ − ٤٠٠٠ = ٦٠٠٠');
ok(typeof a.message === 'string' && a.message.length > 30, 'الرسالة بتشرح المبلغ الناقص للموظف');
ok(chk('OP-C').ok === true, 'فوري ودافع كامل → التسليم يعدي');
ok(chk('OP-F').ok === false && chk('OP-F').why === 'BALANCE_OPEN', 'شرط دفع فاضي + دفع جزئي → ممنوع (مش بيتعامل كآجل)');

// ---------- ٢) سيناريو ٥: الآجل معلومة مش منع ----------
const b = chk('OP-B');
ok(b.ok === true && b.why === 'CREDIT_TERMS', 'سيناريو ٥: شركة آجل (credit30 من العرض) ومتحصّل صفر → التسليم يعدي');
ok(b.terms === 'credit30', 'الشروط اتقرأت من العرض مش من النقلة (النقلة مالهاش عمود pay_terms)');

// ---------- ٣) «مش عارف» ----------
ok(chk('OP-X').ok === false && chk('OP-X').why === 'NO_OP', 'نقلة مش مقروءة → مقفول');
ok(chk('OP-E').ok === false && chk('OP-E').why === 'CANCELED', 'نقلة ملغاة → مقفول');
ok(chk('OP-D').why === 'NO_PRICE', 'نقلة من غير سعر → مفيش مبلغ نقفله (معلومة)');
ok(DG.check('OP-A', comp, { comp, paidFor: () => null }).ok === false, 'المتحصّل مش معروف → مقفول');

// ---------- ٤) الوضع والاستثناء ----------
ok(DG.DEF_MODE === 'block', 'الوضع الافتراضي block — مفيش تسليم والحساب مفتوح');
ok(DG.KEY === 'deliver_pay_gate_mode', 'المفتاح deliver_pay_gate_mode (يتقفل صريح من الإعدادات)');

// ---------- ٥) الربط على مرحلة ١٣ ----------
const ST = fs.readFileSync(path.join(ROOT, 'stages.js'), 'utf8');
ok(/if \(st === 13\) require\('\.\/delivergate'\)\.guard\(o\.code, u, b\)/.test(ST), 'stages.js: مرحلة ١٣ (تم التسليم) بقت على البوابة');
ok(/DELIVER-GATE/.test(ST), 'stages.js: التعليق بيسّمى البند والسيناريو');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
