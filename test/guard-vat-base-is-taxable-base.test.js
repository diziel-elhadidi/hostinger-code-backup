'use strict';
// ============================================================================
// test/guard-vat-base-is-taxable-base.test.js — بند الضريبة (أمر main ١ يناير ٢٠٢٧)
// المشكلة: تقرير الضريبة كان بيطلع نسبة ١٤٫٤٪ بدل ١٤٪.
// السبب: tax.js كان بياخد الوعاء = client_price، والضريبة (compute.js:497) محسوبة على
//        vat_base_amt = سعر العميل + الإداري (٣٪) + مصاريف على العميل ⇒ 14% × 1.03 = 14.42% ≈ 14.4%.
// القاعدة المحمية: الوعاء المعروض = الوعاء اللي الضريبة اتحسبت عليه فعلاً، والمعدل المعروض
//        = settings.vat_rate (مش نسبة مشتقة). والتحكم السلبي: تغيير الإعداد ⇒ الضريبة والمعروض يتغيروا.
//   node test/guard-vat-base-is-taxable-base.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const H = require('./_evharness').boot('vatbase');
const D = H.D;
const K = require(path.join(__dirname, '..', 'compute'));
const TAX = require(path.join(__dirname, '..', 'tax'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const now = D.now();
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

D.setSetting('vat_rate', 0.14); D.setSetting('admin_fee_pct', 0.03); D.bump();
H.ins('parties', { code: 'CL-VB', type: 'عميل مباشر', name: 'عميل وعاء', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-VB', date: '2026-12-01', client: 'CL-VB', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
H.ins('operations', { code: 'OP-VB', offer: 'OF-VB', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0, c_cur: 'جنيه', s_cur: 'جنيه', c_vat: 'نعم' });

const op = () => (K.computeAll().maps.ops.get('OP-VB') || {});
let o = op();
ok(o.vat_base_amt != null && o.c_vat_amt != null, '(١) النقلة ليها وعاء ضريبي ومبلغ ضريبة', [o.vat_base_amt, o.c_vat_amt]);
ok(o.vat_base_amt > o.client_price, '(١) الوعاء الضريبي أوسع من سعر العميل (الإداري جوّه الوعاء)', 'base=' + o.vat_base_amt + ' client_price=' + o.client_price);
ok(Math.abs(o.c_vat_amt - r2(o.vat_base_amt * 0.14)) < 0.02, '(١) الضريبة = الوعاء × ١٤٪', 'vat=' + o.c_vat_amt + ' expected=' + r2(o.vat_base_amt * 0.14));

const item = (TAX.account('جنيه').items || []).find((x) => x.operation === 'OP-VB');
ok(!!item, '(٢) النقلة ظاهرة في تقرير الضريبة');
ok(item && Math.abs(item.base - o.vat_base_amt) < 0.02, '(٢) الوعاء المعروض = الوعاء اللي الضريبة اتحسبت عليه', item && 'shown=' + item.base + ' real=' + o.vat_base_amt);
ok(item && Math.abs(item.vat / item.base - 0.14) < 0.0005, '(٢) النسبة الفعلية (vat ÷ base) = ١٤٪ بالضبط — مش ١٤٫٤٪', item && item.vat / item.base);
ok(item && item.rate_text === '14٪', '(٢) والنسبة المعروضة «14٪»', item && item.rate_text);
ok(TAX.account('جنيه').rate_text === '14٪', '(٢) وإجمالي التقرير «14٪»', TAX.account('جنيه').rate_text);

// (٣) تحكم سلبي: غيّر الإعداد ⇒ الضريبة والمعروض يتغيروا (مفيش رقم ملزوق)
const vatBefore = o.c_vat_amt;
D.setSetting('vat_rate', 0.15); D.bump();
o = op();
ok(o.c_vat_amt !== vatBefore && Math.abs(o.c_vat_amt - r2(o.vat_base_amt * 0.15)) < 0.02, '(٣) تغيير vat_rate لـ١٥٪ غيّر الضريبة', 'before=' + vatBefore + ' after=' + o.c_vat_amt);
const item2 = (TAX.account('جنيه').items || []).find((x) => x.operation === 'OP-VB');
ok(item2 && item2.rate_text === '15٪' && TAX.account('جنيه').rate_text === '15٪', '(٣) والمعروض اتحرك لـ«15٪»', item2 && item2.rate_text);
D.setSetting('vat_rate', 0.14); D.bump();
o = op();
ok(Math.abs(o.c_vat_amt - vatBefore) < 0.02, '(٣) ورجوع الإعداد رجّع الضريبة زي ما كانت');

// (٤) مفيش معدل ملزوق في الكود
const src = fs.readFileSync(path.join(__dirname, '..', 'tax.js'), 'utf8');
const bad = (src.match(/(?<![\d.])0\.144(?![.\d])|14\.4/g) || []);
ok(bad.length === 0, '(٤) مفيش 0.144 ولا 14.4 في tax.js', bad.join(','));

console.log(fails ? '\nFAIL vatbase — ' + fails : '\nOK vatbase — كله أخضر');
process.exit(fails ? 1 : 0);
