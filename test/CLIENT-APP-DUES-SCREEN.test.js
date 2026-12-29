'use strict';
// CLIENT-APP-DUES-SCREEN — شاشة المستحقات: الراوت شغال، والأرقام مطابقة.
// المطلوب من المراجع: dues_summary.total = مجموع صفوف المستحقات = إجمالي الفواتير (مش شكل الرد بس).
const N = require('./_named')('CLIENT-APP-DUES-SCREEN');
const H = require('./_evharness').boot('dues');
const PARTY = 'CD-DUES1';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 500000, credit_days: 30 });
H.ins('offers', { code: 'ORD-DUES-1', client: PARTY, status: 'تم الاتفاق', from_place: 'القاهرة', to_place: 'أسيوط', date: '2026-12-20' });
H.ins('operations', { code: 'OP-DUES-1', offer: 'ORD-DUES-1', client: PARTY, status: 'تم التسليم' });
H.ins('operations', { code: 'OP-DUES-2', offer: 'ORD-DUES-1', client: PARTY, status: 'تم التسليم' });
H.ins('bols', { bol_no: 'BOL-DUES-1', seal_no: 'SEAL-D1', verify_code: 'VC-D1', issued_by: 'test', issued_at: '2026-12-20 10:00', op_code: 'OP-DUES-1', status: 'valid', version: 1, snapshot: JSON.stringify({ money: { client_prevat: 10000 } }) });
H.ins('bols', { bol_no: 'BOL-DUES-2', seal_no: 'SEAL-D2', verify_code: 'VC-D2', issued_by: 'test', issued_at: '2026-12-21 10:00', op_code: 'OP-DUES-2', status: 'valid', version: 1, snapshot: JSON.stringify({ money: { client_prevat: 5000 } }) });
const CK = H.sess(H.user('u_dues_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, accounts: true }) }));
const CKNO = H.sess(H.user('u_dues_noperm', 'portal', { party: PARTY, perms: JSON.stringify({ owner: false, accounts: false }) }));
H.D.bump();
const r2 = (x) => Math.round((Number(x || 0) + Number.EPSILON) * 100) / 100;

(async () => {
  let r = await H.call('GET', '/api/portal/dues', { cookie: CK });
  N.ok(r.status === 200, 'شاشة المستحقات ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 180));
  let o = r.json || {};
  N.ok(Array.isArray(o.dues) && o.dues.length === 2, 'قايمة المستحقات فيها البوليصتين', JSON.stringify((o.dues || []).map(d => d.bol_no)));
  N.ok(typeof o.enabled === 'boolean', 'وفيه حالة الدفع أونلاين (enabled)', String(o.enabled));

  const sumRows = r2((o.dues || []).reduce((s, d) => s + Number(d.total || 0), 0));
  const sumPaid = r2((o.dues || []).reduce((s, d) => s + Number(d.paid || 0), 0));
  const sumRemaining = r2((o.dues || []).reduce((s, d) => s + Number(d.remaining || 0), 0));
  const ds = o.dues_summary || {};
  const tot = (ds.totals || {});
  N.ok(sumRows === 15000, 'إجمالي الفواتير من الصفوف = ١٥٠٠٠', String(sumRows));
  N.ok(r2(tot.total) === sumRows, 'dues_summary.totals.total = مجموع صفوف المستحقات', JSON.stringify({ summary: tot.total, rows: sumRows }));
  N.ok(r2(tot.total) === 15000, 'ويساوي إجمالي الفواتير (١٠٠٠٠ + ٥٠٠٠)', String(tot.total));
  N.ok(r2(tot.paid) === sumPaid, 'totals.paid = مجموع المدفوع من الصفوف', JSON.stringify({ summary: tot.paid, rows: sumPaid }));
  N.ok(r2(tot.due_now) === sumRemaining, 'totals.due_now = مجموع المتبقي من الصفوف', JSON.stringify({ summary: tot.due_now, rows: sumRemaining }));
  N.ok(r2(tot.due_now) === 15000, 'مفيش مدفوعات: المستحق الآن = ١٥٠٠٠', String(tot.due_now));
  N.ok(ds.counts && ds.counts.bols === 2, 'counts.bols = ٢', JSON.stringify(ds.counts));

  // دفعة ٤٠٠٠ على البوليصة الأولى ⇒ المدفوع ٤٠٠٠ والمستحق ١١٠٠٠ والإجمالي مايتغيّرش
  const TERMS = require('../terms');
  const bolId = H.D.db.prepare('SELECT id FROM bols WHERE bol_no=?').get('BOL-DUES-1').id;
  H.ins('bol_payments', { bol_id: bolId, amount: 4000, cur: 'EGP', status: TERMS.T.BOL_PAID, paid_at: H.D.now(), created_by: 'test', created_at: H.D.now() });
  H.D.bump();
  r = await H.call('GET', '/api/portal/dues', { cookie: CK });
  o = r.json || {}; const ds2 = (o.dues_summary || {}).totals || {};
  const rows2 = r2((o.dues || []).reduce((s, d) => s + Number(d.total || 0), 0));
  N.ok(r2(ds2.total) === rows2 && r2(ds2.total) === 15000, 'بعد الدفع: الإجمالي لسه ١٥٠٠٠ = مجموع الصفوف', JSON.stringify({ summary: ds2.total, rows: rows2 }));
  N.ok(r2(ds2.paid) === 4000, 'بعد الدفع: المدفوع ٤٠٠٠', String(ds2.paid));
  N.ok(r2(ds2.due_now) === 11000, 'بعد الدفع: المستحق الآن ١١٠٠٠', String(ds2.due_now));
  N.ok(r2(ds2.due_now) === r2(15000 - 4000), 'المستحق = الإجمالي − المدفوع', JSON.stringify(ds2));

  r = await H.call('GET', '/api/portal/dues', { cookie: CKNO });
  N.ok(r.status === 403, 'حساب من غير صلاحية الحسابات ⇒ ٤٠٣', r.status + ' ' + String(r.body).slice(0, 160));
  N.ok(/صلاحية/.test(String(r.body)), 'والرسالة بتقول إنها محتاجة صلاحية', String(r.body).slice(0, 140));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
