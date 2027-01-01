'use strict';
// ============================================================================
// JOURNEY9-INVOICE-DDL — دليل تشغيلي لبندين في مرحلة ٩ (الفاتورة)
//   UJ-INVOICE-ISTEST-DEFAULT: عمود invoices.is_test افتراضيًا ٠ — الفاتورة الحقيقية ما تتوسمش تجريبي.
//   MONEY-EVENTS-TABLE-MISSING: جدول money_events موجود فعلًا في القاعدة اللي بيعملها الكود،
//     وmoneyevents.record بيكتب صف ويرجّع رقمه (مش فشل متمسك بصمت).
//   التشغيل: node test/JOURNEY9-INVOICE-DDL.test.js
// ============================================================================
const H = require('./_evharness').boot('journey9-invoice-ddl');
const D = H.D;
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const invCols = D.db.prepare('PRAGMA table_info(invoices)').all();
const isTest = invCols.find((c) => c.name === 'is_test') || {};
ok('UJ-INVOICE-ISTEST-DEFAULT: invoices.is_test موجود', !!isTest.name, JSON.stringify(invCols.map((c) => c.name).slice(0, 6)));
ok('UJ-INVOICE-ISTEST-DEFAULT: الافتراضي ٠ (مش NULL ولا ١)', String(isTest.dflt_value) === '0', 'dflt=' + isTest.dflt_value);

const hasME = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='money_events'").get();
ok('MONEY-EVENTS-TABLE-MISSING: جدول money_events موجود', !!hasME, hasME);

const MEV = require('../moneyevents');
const id = MEV.record({ op: 'OP-J9-MEV', kind: (MEV.KINDS && MEV.KINDS[0]) || 'تحصيل', amount: 100, actor: 'tester', note: 'اختبار وجود الجدول' });
ok('MONEY-EVENTS-TABLE-MISSING: التسجيل بيرجّع رقم صف (مش صفر)', Number(id) > 0, 'id=' + id);
const row = D.db.prepare('SELECT * FROM money_events WHERE id=?').get(Number(id)) || {};
ok('MONEY-EVENTS-TABLE-MISSING: الصف اتكتب فعلًا بالمبلغ', Number(row.amount) === 100 && String(row.op_code) === 'OP-J9-MEV', JSON.stringify(row).slice(0, 160));

console.log('\nJOURNEY9-INVOICE-DDL: ' + pass + ' ناجح / ' + fail + ' فاشل');
H.done();
process.exit(fail ? 1 : 0);
