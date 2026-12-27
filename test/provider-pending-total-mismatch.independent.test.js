'use strict';
// ============================================================================
// test/provider-pending-total-mismatch.independent.test.js
//   PROVIDER-PENDING-TOTAL-MISMATCH — تيست مستقل (مش من قلم وكيل الإصلاح).
//   اللي قرأته بنفسي:
//     • الراوت: portal.js:3265 → GET /api/portal/statement → portal.statement(u,cur)
//       → compute.statement(x.p.code, cur) (portal.js:990-994) — الراوت غلاف رفيع،
//       فالتيست بينادي نفس الدالة اللي الراوت بيناديها.
//     • compute.js:719 statement() — سطر النقلة «تحت التسوية» بياخد
//       (N(o.sinv) || N(o.supplier_price)) والعمود اسمه hold.
//     • compute.js:552 — مجمّع p.pending لنفس الطرف. ده اللي الإصلاح 0f89c126 غيّره.
//   الفكرة: مورد عنده نقلة معتمدة ومسوّاة + نقلة **غير معتمدة** مع بعض.
//   المطلوب: الرصيد والقابل للصرف على المعتمدة بس، والمجمّع «تحت التسوية» يساوي
//   مجموع سطور «تحت التسوية» بالقيمة الحقيقية (مش صفر).
// ============================================================================
const H = require('./_evharness').boot('ppm');
const D = H.D;
const K = require('../compute');
const FX = require('./fixtures/full-money-trip').setup(H);

const t = FX.buildFullMoneyTrip({ tag: 'A', approval: 'معتمد', settled: 'نعم' });

// نقلة تانية لنفس المورد، لسه بانتظار الموافقة (مش داخلة في الرصيد، داخلة في «تحت التسوية»)
const base = D.db.prepare('SELECT * FROM operations WHERE code=?').get(t.operation);
const pend = Object.assign({}, base);
delete pend.id;
Object.assign(pend, { code: 'OP-A-PEND', approval: 'بانتظار الموافقة', settled: 'لا', s_rate: 2000, c_rate: 2000, tons: 1, unit: 'طن', calc: 'بالوزن (طن)', status: 'مقفلة مالياً', created_at: D.now(), settled_at: null });
const cols = Object.keys(pend).filter((k) => { try { return H.cols('operations').has(k); } catch (e) { return false; } });
D.db.prepare('INSERT INTO operations (' + cols.map((c) => '"' + c + '"').join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')').run(...cols.map((c) => pend[c]));
D.bump();

// الكشف من الراوت نفسه اللي الشاشة بتنادي عليه (GET /api/statement/<code>?cur=EGP) بجلسة محاسب (M.FINANCE)
const ACC = H.user('ppm_acct', 'accountant');
(async () => {
const rr = await H.call('GET', '/api/statement/' + encodeURIComponent(t.supplier) + '?cur=EGP', { cookie: H.sess(ACC) });
H.ok(rr && rr.status === 200 && !!rr.json && !!rr.json.party, 'الراوت بيرجّع كشف المورد', [rr && rr.status]);
const st = (rr && rr.json) || {};

const lines = (st && st.lines) || [];
const lineA = lines.find((l) => l.code === t.operation) || {};
const lineP = lines.find((l) => l.code === 'OP-A-PEND') || {};
const pendingLines = lines.filter((l) => l.pending === true);
const sumHold = Math.round(pendingLines.reduce((a, l) => a + (+l.hold || 0), 0) * 100) / 100;

// ١) النقلة غير المعتمدة سطرها ظاهر بالقيمة الحقيقية تحت التسوية
H.ok(!!lineP && lineP.pending === true, '١) النقلة غير المعتمدة سطر «تحت التسوية»', lineP && { pending: lineP.pending, hold: lineP.hold });
H.ok(!!lineP && +lineP.hold === 2000, '٢) قيمة السطر تحت التسوية = ٢٠٠٠ (سعر المورد)', lineP && lineP.hold);
H.ok(!!lineP && lineP.invoice == null, '٣) السطر مش محسوب في الفواتير (invoice = null)', lineP && lineP.invoice);

// ٢) الرصيد على المعتمدة بس
const invA = Math.round((+lineA.invoice || 0) * 100) / 100;
const paid = Math.round((st.party.paid || 0) * 100) / 100;
H.ok(invA > 0, '٤) النقلة المعتمدة ليها فاتورة في الكشف', invA);
H.ok(Math.abs((st.party.balance || 0) - (invA - paid)) < 0.005, '٥) الرصيد = فاتورة المعتمدة − المدفوع (النقلة غير المعتمدة مش فيه)', [st.party.balance, invA - paid]);

// ٣) المجمّع «تحت التسوية» = مجموع السطور بالقيمة الحقيقية (ده العيب)
H.ok(+(st.party.pending || 0) === 2000, '٦) مجمّع «تحت التسوية» = ٢٠٠٠ (قيمة النقلة غير المعتمدة)', st.party.pending);
H.ok(Math.abs(+(st.party.pending || 0) - sumHold) < 0.005, '٧) المجمّع = مجموع سطور «تحت التسوية» (مفيش فرق)', [+(st.party.pending || 0), sumHold]);

// ٤) المجموع الكلي = الاتنين مع بعض
H.ok(Math.abs(((st.party.balance || 0) + (st.party.pending || 0)) - (invA - paid + 2000)) < 0.005, '٨) الرصيد + تحت التسوية = مجموع النقلتين', [(st.party.balance || 0) + (st.party.pending || 0), invA - paid + 2000]);

// ٥) القابل للصرف على المعتمدة بس (مفيش شكاوى مفتوحة هنا)
H.ok(+(st.held_total || 0) === 0, '٩) مفيش مستحق موقوف', st.held_total);
H.ok(Math.abs((st.payable_now || 0) - (st.party.balance || 0)) < 0.005, '١٠) القابل للصرف = الرصيد (المعتمدة بس)', [st.payable_now, st.party.balance]);

// ٦) الشاشة بتحصل نفس الرقم: currencies[EGP] متسقة مع الأرقام
const cur0 = (st.currencies || []).find((x) => x.cur === 'EGP') || {};
H.ok(Math.abs((cur0.balance || 0) - (st.party.balance || 0)) < 0.005, '١١) عملة الكشف متسقة مع الرصيد', [cur0.balance, st.party.balance]);

FX.cleanupAll();
H.done('PROVIDER-PENDING-TOTAL-MISMATCH');
})();
