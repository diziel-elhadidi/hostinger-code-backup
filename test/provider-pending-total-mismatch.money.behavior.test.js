'use strict';
// ============================================================================
// test/provider-pending-total-mismatch.money.behavior.test.js
// PROVIDER-PENDING-TOTAL-MISMATCH — كشف المورد: السطر بيقول «تحت التسوية ٥٠٠٠»
// والمجمّع بيقول pending = ٠ لنفس النقلة.
//
// المقاس في الكود (6466f44b):
//   السطر    compute.js:723  val = N(o.sinv) || N(o.supplier_price)   ⇒ ٥٠٠٠
//   المجمّع  compute.js:552  pending = Σ o.sinv                        ⇒ ٠ (لأن sinv=0 لأي نقلة _due=false — compute.js:471)
//
// التيست بيقيس التلاتة جنب بعض من الراوت GET /api/statement/<code>:
//   (أ) الفيكستشر موجود (عدّ صفوف بـSELECT قبل أي قياس)
//   (ب) النقلة مش مستحقة (approval='بانتظار الموافقة' ⇒ dueOfOp=false)
//   (ج) الكشف فيه سطر «تحت التسوية» بقيمة ٥٠٠٠            — المفروض ينجح على الأب والإصلاح
//   (د) party.pending = ٥٠٠٠ (نفس اللي السطر بيقوله)        — بيفشل على الأب (٠)
//   (هـ) party.balance = ٠ (مش داخل الرصيد)                 — لازم يفضل ٠ بعد الإصلاح
//   (و) payable_now = ٠ (مش قابل للصرف)                     — لازم يفضل ٠ بعد الإصلاح
//   (ز) تحكّم: نقلة معتمدة ومسوّاة على طرف تاني ⇒ سطر invoice، pending=٠، balance=٧٠٠٠
// ============================================================================
const H = require('./_evharness').boot('provpend-money');
const D = H.D;
const AS = require('../approvalstate');
const now = D.now();

const HOLD = 5000, SETTLED = 7000;
const fxCount = (t, w) => D.db.prepare('SELECT COUNT(*) n FROM ' + t + (w ? ' WHERE ' + w : '')).get().n;

// طرف مورد + نقلة مقفولة مالياً لسه معتمدة إدارياً (مش مستحقة للصرف)
H.ins('parties', { code: 'SP-PEND', type: 'مورد', name: 'مورد تحت التسوية', status: 'نشط', approval: 'معتمد', credit_days: 0, created_at: now });
H.ins('operations', {
  code: 'OP-PEND-1', supplier_snap: 'SP-PEND', client: 'CL-PEND',
  status: 'مقفلة مالياً', approval: 'بانتظار الموافقة', settled: 'نعم',
  s_rate: HOLD, c_rate: 6000, s_cur: 'EGP', c_cur: 'EGP',
  start_date: '2026-12-20', delivery_date: '2026-12-21', created_at: now,
});
// تحكّم: نفس الشكل بس معتمدة ومسوّاة
H.ins('parties', { code: 'SP-OK', type: 'مورد', name: 'مورد متسوّي', status: 'نشط', approval: 'معتمد', credit_days: 0, created_at: now });
H.ins('operations', {
  code: 'OP-OK-1', supplier_snap: 'SP-OK', client: 'CL-PEND',
  status: 'مقفلة مالياً', approval: 'معتمد', settled: 'نعم',
  s_rate: SETTLED, c_rate: 8000, s_cur: 'EGP', c_cur: 'EGP',
  start_date: '2026-12-20', delivery_date: '2026-12-21', created_at: now,
});
H.ins('parties', { code: 'CL-PEND', type: 'عميل مباشر', name: 'عميل', status: 'نشط', approval: 'معتمد', credit_days: 0, created_at: now });

H.ok(fxCount('parties', "code IN ('SP-PEND','SP-OK','CL-PEND')") === 3, 'فيكستشر: ٣ أطراف موجودين', fxCount('parties', "code IN ('SP-PEND','SP-OK','CL-PEND')"));
H.ok(fxCount('operations', "code IN ('OP-PEND-1','OP-OK-1')") === 2, 'فيكستشر: النقلتين موجودين', fxCount('operations', "code IN ('OP-PEND-1','OP-OK-1')"));
const rowPend = D.db.prepare("SELECT * FROM operations WHERE code='OP-PEND-1'").get();
H.ok(!!rowPend && String(rowPend.s_rate) === String(HOLD) && String(rowPend.approval) === 'بانتظار الموافقة', 'فيكستشر: s_rate=5000 و approval=بانتظار الموافقة على الصف', rowPend && JSON.stringify({ s_rate: rowPend.s_rate, approval: rowPend.approval, settled: rowPend.settled }));

// (ب) النقلة مش مستحقة
H.ok(!!rowPend && AS.dueOfOp(rowPend) === false, '(ب) النقلة مش مستحقة (dueOfOp=false)', rowPend && String(AS.dueOfOp(rowPend)));

// تحكّم (٤): طرف عنده نقلة معتمدة ومسوّاة + نقلة غير معتمدة مع بعض
H.ins('parties', { code: 'SP-MIX', type: 'مورد', name: 'مورد مختلط', status: 'نشط', approval: 'معتمد', credit_days: 0, created_at: now });
H.ins('operations', { code: 'OP-MIX-1', supplier_snap: 'SP-MIX', client: 'CL-PEND', status: 'مقفلة مالياً', approval: 'معتمد', settled: 'نعم', s_rate: 3000, c_rate: 4000, s_cur: 'EGP', c_cur: 'EGP', start_date: '2026-12-20', delivery_date: '2026-12-21', created_at: now });
H.ins('operations', { code: 'OP-MIX-2', supplier_snap: 'SP-MIX', client: 'CL-PEND', status: 'مقفلة مالياً', approval: 'بانتظار الموافقة', settled: 'نعم', s_rate: 2000, c_rate: 3000, s_cur: 'EGP', c_cur: 'EGP', start_date: '2026-12-20', delivery_date: '2026-12-21', created_at: now });
H.ok(fxCount('operations', "code IN ('OP-MIX-1','OP-MIX-2')") === 2, 'فيكستشر: نقلتي الطرف المختلط موجودين', fxCount('operations', "code IN ('OP-MIX-1','OP-MIX-2')"));

const adm = H.user('u_adm', 'admin', { is_owner: 1 });
const cookie = H.sess(adm);

(async () => {
  const r = await H.call('GET', '/api/statement/SP-PEND', { cookie });
  H.ok(r.status === 200 && !!r.json, '(ج) كشف المورد بيرد ٢٠٠', r.status + ' · ' + String(r.body).slice(0, 200));
  const s = r.json || {};
  const lines = s.lines || [];
  const pendLine = lines.find(l => l.pending === true);
  H.ok(lines.length === 1, '(ج) الكشف فيه سطر واحد', JSON.stringify(lines.map(l => ({ type: l.type, pending: l.pending, invoice: l.invoice, hold: l.hold }))));
  H.ok(!!pendLine && Number(pendLine.hold) === HOLD, '(ج) السطر «تحت التسوية» بقيمة ٥٠٠٠', pendLine && JSON.stringify({ hold: pendLine.hold, invoice: pendLine.invoice }));
  H.ok(!!s.party && Number(s.party.pending) === HOLD, '(د) المجمّع pending = ٥٠٠٠ زي السطر', s.party && JSON.stringify({ pending: s.party.pending, balance: s.party.balance }));
  H.ok(!!s.party && Number(s.party.balance) === 0, '(هـ) الرصيد = ٠ (مش داخل الرصيد)', s.party && String(s.party.balance));
  H.ok(Number(s.payable_now) === 0, '(و) payable_now = ٠ (مش قابل للصرف)', String(s.payable_now));

  // (ز) تحكّم: النقلة المعتمدة والمسوّاة
  const r2 = await H.call('GET', '/api/statement/SP-OK', { cookie });
  const s2 = r2.json || {};
  const l2 = (s2.lines || []);
  H.ok(r2.status === 200 && l2.length === 1 && Number(l2[0].invoice) === SETTLED && l2[0].pending === false, '(ز) النقلة المتسوّية سطر invoice بـ٧٠٠٠', JSON.stringify(l2.map(l => ({ invoice: l.invoice, pending: l.pending }))));
  H.ok(!!s2.party && Number(s2.party.pending) === 0, '(ز) المتسوّية مش داخلة في pending', s2.party && String(s2.party.pending));
  H.ok(!!s2.party && Number(s2.party.balance) === SETTLED, '(ز) رصيد المتسوّية = ٧٠٠٠', s2.party && String(s2.party.balance));


  // (٤) طرف مختلط: معتمدة ومسوّاة ٣٠٠٠ + غير معتمدة ٢٠٠٠
  const r3 = await H.call('GET', '/api/statement/SP-MIX', { cookie });
  const s3 = r3.json || {}; const l3 = s3.lines || [];
  H.ok(r3.status === 200 && l3.length === 2, '(٤) الطرف المختلط: سطرين', JSON.stringify(l3.map(l => ({ pending: l.pending, invoice: l.invoice, hold: l.hold }))));
  H.ok(!!s3.party && Number(s3.party.pending) === 2000, '(٤) المجمّع pending = ٢٠٠٠ (غير المعتمدة بس)', s3.party && String(s3.party.pending));
  H.ok(!!s3.party && Number(s3.party.balance) === 3000, '(٤) الرصيد = ٣٠٠٠ (المعتمدة بس)', s3.party && String(s3.party.balance));
  H.ok(Number(s3.payable_now) === 3000, '(٤) payable_now = ٣٠٠٠ (غير المعتمدة مش قابلة للصرف)', String(s3.payable_now));

  H.done();
})();
