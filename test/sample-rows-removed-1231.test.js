'use strict';
// test/sample-rows-removed-1231.test.js — SAMPLE-ROWS-IN-PROD-DATA (٣١ ديسمبر ٢٠٢٦، قرار محمد)
//   صفوف العيّنة (SMP-1) كانت بتتعرض كفواتير/مدفوعات لما الجدول الحقيقي فاضي. القرار: تتشال خالص.
//   node test/sample-rows-removed-1231.test.js
const path = require('node:path');
const H = require('./_evharness').boot('samplerows');
const D = H.D, now = D.now();
const K = require(path.join(__dirname, '..', 'compute'));

// نزرع صف عيّنة زي اللي كان على برود بالحرف
D.db.prepare("INSERT OR REPLACE INTO dash_sample(entity,payload,at) VALUES(?,?,?)")
  .run('rent_bills', JSON.stringify([{ code: 'SMP-1', operation: 'صف مقترح 1', qty: 1250, _sample: 1 }]), now);
D.db.prepare("INSERT OR REPLACE INTO dash_sample(entity,payload,at) VALUES(?,?,?)")
  .run('tax_payments', JSON.stringify([{ code: 'SMP-1', kind: 'صف مقترح 1', amount: 1250, _sample: 1 }]), now);
try { D.bump(); } catch (e) { }

H.ok(D.sampleRows('rent_bills') === null, 'sampleRows(rent_bills) بقت null — الصفوف اتشالت من المصدر', D.sampleRows('rent_bills'));
H.ok(D.sampleRows('tax_payments') === null, 'sampleRows(tax_payments) بقت null', D.sampleRows('tax_payments'));
const c = K.computeAll();
H.ok(((c.R.rent_bills) || []).length === 0, 'الجدول الحقيقي فاضي ⇒ مفيش صفوف عيّنة في الحساب', ((c.R.rent_bills) || []).length);
H.ok(((c.R.tax_payments) || []).length === 0, 'ولا مدفوعات ضريبية عيّنة', ((c.R.tax_payments) || []).length);
const src = require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
H.ok(src.indexOf('_sample: 1') === -1, 'مفيش أي رد بيعلم صفوف بـ _sample في السيرفر', '');
H.done();
