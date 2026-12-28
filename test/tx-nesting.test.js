'use strict';
// test/tx-nesting.test.js — تداخل المعاملات (٢٨ ديسمبر ٢٠٢٦، main ٥:٢٥م)
// الحادثة: `paymentreceipts.create()` جوه سياق طلب بيرجّع null والعداد بيزيد والصف مش بيتكتب.
// السبب المقيس: `D.tx` مكانش بيدعم التداخل — نداء جوه معاملة خارجية كان بيعمل BEGIN تاني،
// SQLite بيرمي «cannot start a transaction within a transaction»، والكاتش ينفّذ ROLLBACK على
// المعاملة **الخارجية** ⇒ شغل الطلب كله بيضيع.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-txnest-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const D = require('../db');
const PR = require('../paymentreceipts');
const put = (code) => D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,'client')").run(code, code);
const has = (code) => !!D.db.prepare('SELECT 1 AS x FROM parties WHERE code=?').get(code);

test('١) الاتنين نجحوا ⇒ كل حاجة محفوظة (الداخلي مش بيلغي الخارجي)', () => {
  put('TX-A');
  D.tx(() => { put('TX-B'); D.tx(() => { put('TX-C'); }); });
  assert.ok(has('TX-A') && has('TX-B') && has('TX-C'), 'التلاتة لازم يكونوا محفوظين');
});

test('٢) الداخلي فشل ⇒ الداخلي بس بيرجع، والخارجي بيكمّل ويكمّل معاملة سليمة', () => {
  put('TX-D');
  let inner = null;
  D.tx(() => {
    put('TX-E');
    try { D.tx(() => { put('TX-F'); throw new Error('فشل داخلي'); }); } catch (e) { inner = e.message; }
    put('TX-G');
  });
  assert.strictEqual(inner, 'فشل داخلي', 'الخطأ الداخلي لازم يرجع للداخل');
  assert.ok(has('TX-D') && has('TX-E') && has('TX-G'), 'شغل الخارجي لازم يفضل محفوظ');
  assert.ok(!has('TX-F'), 'شغل الداخلي الفاشل لازم يرجع');
  // المعاملة الخارجية لسه شغالة: كتابة بعدها بتتحفظ
  D.tx(() => { put('TX-H'); });
  assert.ok(has('TX-H'), 'المعاملة الخارجية بعد الفشل الداخلي لازم تفضل صالحة');
});

test('٣) الخارجي فشل ⇒ الكل بيرجع (الداخلي الناجح كمان)', () => {
  put('TX-I');
  assert.throws(() => {
    D.tx(() => { put('TX-J'); D.tx(() => { put('TX-K'); }); throw new Error('فشل خارجي'); });
  }, /فشل خارجي/);
  assert.ok(!has('TX-J') && !has('TX-K'), 'مفيش حاجة تتحفظ لما الخارجي يفشل');
});

// قرار main ٢٨ ديسمبر ٥:٢٥م: إعادة قياس `paymentreceipts.create()` جوه سياق طلب (معاملة خارجية).
test('٤) paymentreceipts.create جوه معاملة خارجية: بترجّع الصف، والصف موجود، والعداد متقدم', () => {
  put('TX-PR');
  let out = null;
  D.tx(() => { out = PR.create({ client_id: 'TX-PR', amount: 250, method: 'cash' }, { username: 'tx' }); });
  assert.ok(out && out.receipt_no, 'create لازم ترجّع الإيصال مش null');
  const row = D.db.prepare('SELECT receipt_no,amount,is_test FROM payment_receipts WHERE receipt_no=?').get(out.receipt_no);
  assert.ok(row, 'الصف لازم يكون مكتوب فعلًا');
  assert.strictEqual(+row.amount, 250);
  assert.strictEqual(+row.is_test, 0, 'مفيش وسم بيئة في التشغيل ده');
  const c = D.db.prepare('SELECT seq FROM payment_receipt_counters WHERE year=?').get(String(out.receipt_no).slice(3, 7));
  assert.ok(c && +c.seq >= 1, 'العداد متقدم');
});

test('٥) الداخلي الفاشل مش بيسيب عدّاد زايد على صف مش موجود', () => {
  put('TX-PR2');
  const before = D.db.prepare('SELECT seq FROM payment_receipt_counters').get();
  assert.throws(() => {
    D.tx(() => { D.tx(() => { PR.create({ client_id: 'TX-PR2', amount: 10, method: 'cash' }, { username: 'tx' }); throw new Error('تراجع'); }); });
  }, /تراجع/);
  assert.strictEqual(D.db.prepare('SELECT count(*) n FROM payment_receipts WHERE client_id=?').get('TX-PR2').n, 0, 'الصف اترجع');
  const after = D.db.prepare('SELECT seq FROM payment_receipt_counters').get();
  assert.deepStrictEqual(after, before, 'العداد زي ما كان (الكل رجع)');
});

// main ٥:٢٧م: الـROLLBACK المتلفّف في try مش لازم يبلع الخطأ الأصلي.
test('٦) لو ROLLBACK نفسه فشل، الخطأ الأصلي بيطلع زي ما هو', () => {
  put('TX-R');
  let seen = null;
  try {
    D.tx(() => {
      put('TX-S');
      D.db.exec('COMMIT');          // المعاملة اتقفلت من جوه ⇒ ROLLBACK بتاع tx هيفشل
      throw new Error('الخطأ الأصلي');
    });
  } catch (e) { seen = e.message; }
  assert.strictEqual(seen, 'الخطأ الأصلي', 'الخطأ الأصلي لازم يوصل للطالب مش يتبلع');
});
