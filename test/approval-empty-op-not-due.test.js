'use strict';
// ============================================================================
// APPROVAL-EMPTY-OP-NOT-DUE — عملية بلا approval = «بانتظار الموافقة» ⇒ صفر مستحقات
//   قرار محمد ٢٥ ديسمبر (1491): الحقل الفاضي على **العملية** معناه «مش معتمدة»،
//   فمستحقاتها (العميل/المورد/الضريبة) صفر. الأطراف والعربيات والسواقين زي ما هم —
//   سجلاتهم الأقدم مالهاش approval أصلاً، وتغييرها كان هيقفل النظام كله.
//   التيست بيقيس السلوك المالي (_due / cinv / sinv / الضريبة) من مخرجات computeAll،
//   مش دالة normalizeOp.
//   قبل الباتش (c10b8612): الفاضي كان «معتمد» ⇒ _due=true والمستحقات بتتحسب ⇒ بيفشل.
//   node test/approval-empty-op-not-due.test.js
// ============================================================================
const H = require('./_evharness').boot('apprempty');
const K = require('../compute');
const AS = require('../approvalstate');

const opOf = (code) => { const C = K.computeAll(); const m = (C.maps && C.maps.ops) || new Map(); return m.get(code) || null; };

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  H.ins('parties', { code: 'CL-EM', name: 'عميل بلا اعتماد', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'كاش', credit_days: 0, phone: '01000000661' });
  H.ins('trucks', { code: 'TR-EM', plate: 'EM-1', status: 'نشط', approval: 'معتمد' });
  // العملية بأعمدة approval فاضية (زي صف اتكتب بـSQL مباشر من غير approve.stampNew)
  H.ins('operations', { code: 'OP-EMPTY', client: 'CL-EM', truck: 'TR-EM', status: 'تم التسليم', approval: '', start_date: today, tons: 5, client_price: 10000, supplier_price: 8000, currency: 'EGP', c_currency: 'EGP', s_currency: 'EGP' });
  try { H.D.bump(); } catch (e) { }

  const o = opOf('OP-EMPTY');
  H.ok(!!o, '٠) النقلة موجودة في computeAll', !!o);
  if (!o) { H.done(); return; }
  H.ok(String(o.approval || '') === AS.PENDING, '١) الحالة اتقرت «بانتظار الموافقة»', o.approval);
  H.ok(o._due === false, '٢) _due=false — مفيش استحقاق على عملية بلا اعتماد', o._due);
  H.ok(Number(o.cinv || 0) === 0, '٣) cinv = صفر (مفيش مستحق على العميل)', o.cinv);
  H.ok(Number(o.sinv || 0) === 0, '٤) sinv = صفر (مفيش مستحق للمورد)', o.sinv);
  H.ok(Number(o.c_vat_amt || 0) === 0 && Number(o.s_vat_amt || 0) === 0, '٥) بند الضريبة صفر على الناحيتين', JSON.stringify({ c: o.c_vat_amt, s: o.s_vat_amt }));

  // الأطراف والعربيات: سلوكهم مااتغيّرش — الفاضي عندهم «معتمد»
  H.ok(AS.isApproved({ approval: '' }) === true, '٦) الطرف/العربية بحقل فاضي لسه معتمد (isApproved=true)', AS.isApproved({ approval: '' }));
  H.ok(AS.normalize({ approval: '' }) === AS.OK, '٦ب) normalize لسه بترجّع «معتمد» لغير العمليات', AS.normalize({ approval: '' }));

  // القايمة العملية: العملية بلا اعتماد لازم تظهر في قايمة الموافقات
  const u = H.user('qa-ap', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  const r = await H.call('GET', '/api/approvals', { cookie: ck });
  H.ok(r.status === 200, '٧) قايمة الموافقات بترد ٢٠٠', r.status + ' ' + String(r.body || '').slice(0, 120));
  H.ok(String(r.body || '').indexOf('OP-EMPTY') >= 0, '٨) العملية بلا approval ظاهرة في قايمة الموافقات', String(r.body || '').slice(0, 200));
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
