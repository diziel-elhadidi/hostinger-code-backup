'use strict';
// test/deliver-gate-sharp.test.js — DELIVER-GATE (دليل أحدّ)
// قرار محمد ٢٢ ديسمبر (سيناريو ٤): «فرد مادفعش الباقي عند التفريغ: البضاعة ماتتسلمش لحد ما الحساب يتقفل».
// الشركة بشروط آجل مابتتقفلش (الآجل معلومة مش منع)، و«مش عارف» = مقفول.
// الأب: 47718e5^ (مفيش بوابة على التسليم) · البناء: 47718e5.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-delivergate-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

let DG = null; try { DG = require('../delivergate'); } catch (e) { DG = null; }
ok(!!DG, 'بوابة التسليم (delivergate) موجودة');
if (!DG) { console.log('\nDELIVER-GATE: ' + pass + ' passed, ' + fail + ' failed'); try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} process.exit(1); }

// البوابة بتقرا فئة العميل من c_class (قرار ٢٢ ديسمبر: الآجل بيفتح التسليم للشركة/المصنع/المورد بس)
const op = (code, price, terms, status, cls) => ({ code, offer: 'OF-' + code, client_price: price, cinv: price, c_cur: 'جنيه', pay_terms: terms, c_class: cls || '', status: status || 'تم التسليم' });
const comp = { maps: { off: new Map(), ops: new Map([
  ['OP-OPEN', op('OP-OPEN', 10000, 'on_delivery')],
  ['OP-PAID', op('OP-PAID', 10000, 'on_delivery')],
  ['OP-CREDIT', op('OP-CREDIT', 10000, 'آجل', null, 'شركة')],
  ['OP-NOPRICE', op('OP-NOPRICE', 0, 'on_delivery')],
]) } };
const paid = { 'OP-OPEN': 4000, 'OP-PAID': 10000, 'OP-CREDIT': 0, 'OP-NOPRICE': 0 };
const deps = { comp, paidFor: (c, code) => ({ collected: paid[code] || 0 }) };

const open = DG.check('OP-OPEN', comp, deps);
ok(open.ok === false && open.why === 'BALANCE_OPEN', 'الحساب المفتوح = مقفول بسبب BALANCE_OPEN', open);
ok(open.missing === 6000, 'الناقص محسوب صح (١٠٠٠٠ − ٤٠٠٠ = ٦٠٠٠)', open.missing);

const paidOk = DG.check('OP-PAID', comp, deps);
ok(paidOk.ok === true, 'الحساب مقفول = التسليم بيمشي', paidOk);

const credit = DG.check('OP-CREDIT', comp, deps);
ok(credit.ok === true && credit.why === 'CREDIT_TERMS', 'شروط آجل مابتقفلش التسليم (الآجل معلومة مش منع)', credit);

const noprice = DG.check('OP-NOPRICE', comp, deps);
ok(noprice.why === 'NO_PRICE', 'نقلة بلا سعر = مفيش مبلغ يتقفل (why=NO_PRICE مش حساب وهمي)', noprice);

let threw = null;
try { DG.guard('OP-OPEN', { username: 'ops_sharp', role: 'operations' }, null, deps); } catch (e) { threw = e; }
ok(threw && threw.code === 'DELIVER_GATE', 'الحارس بيرمي DELIVER_GATE على الحساب المفتوح', threw && threw.code);

let noThrow = null;
try { DG.guard('OP-PAID', { username: 'ops_sharp', role: 'operations' }, null, deps); } catch (e) { noThrow = e; }
ok(!noThrow, 'الحارس مابيرميش على حساب مقفول', noThrow && noThrow.message);

console.log('\nDELIVER-GATE: ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
