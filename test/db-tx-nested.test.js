'use strict';
// ============================================================================
// test/db-tx-nested.test.js (٢٨ ديسمبر ٢٠٢٦ — قرار main: عيب الكتابة اللي بتضيع)
//   النداء المتداخل لـD.tx كان بيفتح BEGIN جوه معاملة مفتوحة ⇒ SQLite يرمي ⇒
//   الـcatch يعمل ROLLBACK على المعاملة الخارجية ⇒ الكتابة اللي جوه تضيع بصمت.
//   الدليل اللي اتقاس: paymentreceipts.create() بترجّع صف مش موجود (COUNT(*) = 0).
//   المطلوب: SAVEPOINT للنداء المتداخل، مفيش BEGIN متداخل، والمعاملة الخارجية ما تتأثرش.
//   node test/db-tx-nested.test.js
// ============================================================================
const H = require('./_evharness').boot('db-tx-nested');
const D = require('../db');
const PR = require('../paymentreceipts');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };
const P = (code) => H.ins('parties', { code, name: 'طرف ' + code, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
const has = (code) => !!D.db.prepare('SELECT 1 AS x FROM parties WHERE code=?').get(code);

P('CL-TX');

// ١) نداء متداخل ناجح: الكتابتين بتفضل
D.tx(() => {
  P('CL-A');
  D.tx(() => { P('CL-B'); });
});
ok(has('CL-A') && has('CL-B'), '١) نداء متداخل ناجح ⇒ الكتابتين اتحفظوا (مفيش rollback صامت)', { a: has('CL-A'), b: has('CL-B') });

// ٢) نداء متداخل فاشل: بيسقط لوحده، والكتابة اللي قبله في المعاملة الخارجية بتفضل
let threw = false;
D.tx(() => {
  P('CL-C');
  try { D.tx(() => { P('CL-D'); throw new Error('boom'); }); } catch (e) { threw = true; }
  P('CL-E');
});
ok(threw, '٢) النداء الداخلي الفاشل بيرمي للمستدعي');
ok(has('CL-C') && has('CL-E'), '٢) الكتابة قبل وبعد النداء الفاشل اتحفظت', { c: has('CL-C'), e: has('CL-E') });
ok(!has('CL-D'), '٢) والكتابة جوه النداء الفاشل اتشالت لوحدها (ROLLBACK TO)', has('CL-D'));

// ٣) فشل المعاملة الخارجية لسه بيلغي كل حاجة (السلوك القديم زي ما هو)
try { D.tx(() => { P('CL-F'); throw new Error('outer boom'); }); } catch (e) { }
ok(!has('CL-F'), '٣) فشل المعاملة الخارجية بيلغي كل كتابتها زي الأول', has('CL-F'));

// ٤) عيب الفلوس نفسه: إيصال جوه معاملة الطلب بيتكتب فعلًا
let rec = null;
D.tx(() => { rec = PR.create({ client_id: 'CL-TX', amount: 1500, method: 'bank_transfer', reference: 'TX-NEST-1' }, { username: 'tx_probe' }); });
ok(!!rec && !!rec.receipt_no, '٤) PR.create جوه معاملة ⇒ بيرجّع إيصال مرقّم', rec && rec.receipt_no);
const cnt = D.db.prepare('SELECT COUNT(*) c FROM payment_receipts WHERE receipt_no=?').get(String(rec && rec.receipt_no)).c;
ok(Number(cnt) === 1, '٤) والصف موجود فعلًا بعد الإنشاء (COUNT(*) = ١ مش صفر)', cnt);
const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE code=? AND action='payment_receipt_create'").get(String(rec && rec.receipt_no)).c;
ok(Number(aud) === 1, '٤) وسطر التدقيق اتحفظ كمان', aud);

// ٥) نفس الشيء لشيك (مسار مختلف الأعمدة)
let chq = null;
D.tx(() => { chq = PR.create({ client_id: 'CL-TX', amount: 900, method: 'cheque', reference: '123456', cheque_no: '123456', bank: 'بنك مصر' }, { username: 'tx_probe' }); });
const chqRow = chq ? D.db.prepare('SELECT * FROM payment_receipts WHERE receipt_no=?').get(String(chq.receipt_no)) : null;
ok(!!chqRow && String(chqRow.bank) === 'بنك مصر', '٥) شيك جوه معاملة ⇒ الصف وبنكه متسجلين', chqRow && chqRow.bank);

// ٦) الترقيم مش بيتكرر ومفيش فجوة من النداءات المتداخلة
const nos = D.db.prepare("SELECT receipt_no FROM payment_receipts WHERE client_id='CL-TX' ORDER BY receipt_no").all().map((r) => r.receipt_no);
ok(new Set(nos).size === nos.length && nos.length >= 2, '٦) أرقام الإيصالات فريدة ومفيش تكرار', JSON.stringify(nos));

console.log(fails ? 'FAILED ' + (checks - fails) + '/' + checks : 'OK ' + checks + '/' + checks);
process.exit(fails ? 1 : 0);
