'use strict';
// // CLIENT-INSTALMENTS — أقساط العميل: شاشة الأقساط بتقرا خطط التقسيط الحقيقية بجدولتها
const N = require('./_named')('CLIENT-INSTALMENTS');
const H = require('./_evharness').boot('instalments');
const PARTY = 'CD-INSTALMENTS';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_instalments', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  H.ins('installment_plans', { code: 'PL-T1', customer: PARTY, provider: 'بنك الاختبار', method: 'installment', tenor_months: 6, fee_pct: 0, financed_amount: 6000, financed_total: 6000, monthly_amount: 1000, status: 'active', created_at: H.D.now() });
  H.ins('installment_schedule', { plan: 'PL-T1', seq: 1, due_date: '2027-01-01', amount: 1000, status: 'due' });
  H.D.bump();
  const r = await api('GET', '/instalments');
  N.ok(r.status === 200, 'شاشة الأقساط ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const o = j(r) || {};
  N.ok(o.available === true, 'الوحدات متاحة للعميل', JSON.stringify({ available: o.available, source: o.source }));
  const plan = (o.plans || []).find((p) => p.code === 'PL-T1');
  N.ok(!!plan, 'خطة التقسيط بتاعة العميل ظاهرة', JSON.stringify((o.plans || []).slice(0, 2)).slice(0, 200));
  N.ok(!!plan && Number(plan.monthly) === 1000, 'والقيمة الشهرية من الخطة نفسها', JSON.stringify(plan || {}).slice(0, 160));
  const other = await H.call('GET', '/api/portal/instalments', { cookie: H.sess(H.user('u_inst_other', 'portal', { party: 'CD-OTHER-INST', perms: JSON.stringify({ owner: true }) })) });
  N.ok(other.status !== 200 || !((j(other).plans || []).some((p) => p.code === 'PL-T1')), 'وعميل تاني مايشوفش خطة غيره', other.status + ' ' + String(other.body).slice(0, 120));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
