'use strict';
// DUPLICATE-FUNCTION-DEFINITIONS — إثبات سلوكي على الموديول الحقيقي (مش مسح نص).
// العيب: refundrule.js كان فيه تعريفين لـruleOf في نفس الملف؛ التعريف القديم (بيفرض رسوم
// بمجرد وجود رقم على النقلة) كان بيتلغي بصمت لصالح الجديد (بيحكم بحركة العربية).
// الفحص: نطلب الموديول الحقيقي ونديله نقلة **متحركتش** وفيها cancel_fee=500 ومدفوع 1000:
//   - لو التعريف القديم هو اللي شغال ⇒ رسوم 500 واسترداد 500
//   - لو التعريف الصح شغال ⇒ رسوم 0 واسترداد 1000
// الاثنين مش ممكن يكونوا صح في نفس الوقت، فده بيثبت إن مفيش تعريف بيلغي التاني بصمت.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const mem = new DatabaseSync(':memory:');
mem.exec('CREATE TABLE operations(code TEXT PRIMARY KEY, cancel_fee REAL, cancel_fee_state TEXT, status TEXT, c_cur TEXT)');
mem.exec('CREATE TABLE deposit_receipts(operation TEXT, amount REAL, status TEXT, void_reason TEXT)');
mem.exec('CREATE TABLE invoice_payments(invoice_no TEXT, amount REAL, voided_at TEXT)');
mem.exec('CREATE TABLE invoices(invoice_no TEXT, op_code TEXT)');
mem.exec('CREATE TABLE op_stage_events(op TEXT, event_at TEXT, void INTEGER)');
mem.exec('CREATE TABLE drv_sessions(op TEXT, id INTEGER, moving_sec INTEGER)');
mem.exec('CREATE TABLE pods(op_code TEXT)');
const row = { code: 'OP-DUP-1', cancel_fee: 500, cancel_fee_state: '', status: 'جديد', c_cur: 'جنيه' };
const stub = (mod, exports) => { const p = require.resolve(path.join(ROOT, mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db', {
  db: mem,
  getRow: (t, code) => (t === 'operations' && code === 'OP-DUP-1' ? row : null),
  audit: () => {}, now: () => '2026-12-31T00:00:00Z',
});
const RR = require(path.join(ROOT, 'refundrule'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const r = RR.ruleOf({ code: 'OP-DUP-1', cancel_fee: 500, _paid: 1000, _moved: false });
ok(typeof RR.ruleOf === 'function', 'ruleOf مصدّرة من الموديول الحقيقي');
ok(r.moved === false, 'الحكم: العربية متحركتش', r);
ok(r.refund === 1000 && r.fee_kept === 0, 'متحركتش ⇒ استرداد كامل 1000 ورسوم 0 (مش التعريف القديم اللي كان هيخصم 500)', r);
ok(r.cancel_fee === 500, 'الرقم المسجّل على النقلة بيتقرا زي ما هو (مش بيتغير)', r);
const r2 = RR.ruleOf({ code: 'OP-DUP-1', cancel_fee: 500, _paid: 1000, _moved: true });
ok(r2.mode === 'balance' && r2.fee_kept === 500 && r2.refund === 500, 'اتحركت ⇒ الرسوم بتتخصم (نفس التعريف بيفرّق بالحركة)', r2);

console.log('DUPLICATE-FUNCTION-DEFINITIONS: ' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
