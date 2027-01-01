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

const op = (code, price, terms, status) => ({ code, offer: 'OF-' + code, client_price: price, cinv: price, c_cur: 'جنيه', pay_terms: terms, status: status || 'تم التسليم' });
const comp = { maps: { off: new Map(), ops: new Map([
  ['OP-OPEN', op('OP-OPEN', 10000, 'on_delivery')],
  ['OP-PAID', op('OP-PAID', 10000, 'on_delivery')],
  ['OP-CREDIT', op('OP-CREDIT', 10000, 'آجل')],
  ['OP-NOPRICE', op('OP-NOPRICE', 0, 'on_delivery')],
]) } };
const paid = { 'OP-OPEN': 4000, 'OP-PAID': 10000, 'OP-CREDIT': 0, 'OP-NOPRICE': 0 };
const deps = { comp, paidFor: (c, code) => ({ collected: paid[code] || 0 }) };

const open = DG.check('OP-OPEN', comp, deps);
ok(open.ok === false && open.why === 'BALANCE_OPEN', 'الحساب المفتوح = مقفول بسبب BALANCE_OPEN', open);
ok(open.missing === 6000, 'الناقص محسوب صح (١٠٠٠٠ − ٤٠٠٠ = ٦٠٠٠)', open.missing);

const paidOk = DG.check('OP-PAID', comp, deps);
ok(paidOk.ok === true, 'الحساب مقفول = التسليم بيمشي', paidOk);

// ١ يناير ٢٠٢٧ — تحديث تيست (مش إصلاح عيب): القاعدة الحالية بتحصر «آجل» على فئات معيّنة.
// شركة/مصنع/مورد بآجل = التسليم مفتوح · فئة فاضية أو فرد = «آجل» نص على العرض مش سياسة ائتمان ⇒ البوابة تفضل تقيس التحصيل.
// المصدر: delivergate.js:50 (CREDIT_CLASSES) ومغطّى بـtest/deliver-credit-classes.test.js + test/uj-deliver-gate.test.js.
const credit = DG.check('OP-CREDIT', comp, deps);
ok(credit.ok === false && credit.why === 'BALANCE_OPEN' && credit.credit_text_only === true, 'آجل بفئة فاضية: البوابة بتقيس التحصيل (الآجل معلومة مش منع للشركة بس)', credit);
const _co = op('OP-CREDIT-CO', 10000, 'آجل'); _co.c_class = 'شركة';
comp.maps.ops.set('OP-CREDIT-CO', _co); paid['OP-CREDIT-CO'] = 0;
const creditCo = DG.check('OP-CREDIT-CO', comp, deps);
ok(creditCo.ok === true && creditCo.why === 'CREDIT_TERMS', 'شركة بآجل: التسليم مفتوح (الآجل معلومة مش منع)', creditCo);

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
