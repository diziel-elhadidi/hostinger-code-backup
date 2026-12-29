'use strict';
// // CLIENT-CONTRACTS-SCREEN — شاشة عقود العميل: طلب عقد مفتوح بيتعمل، وبعدها بيظهر في شاشة العقود
const N = require('./_named')('CLIENT-CONTRACTS-SCREEN');
const H = require('./_evharness').boot('contracts-sc');
const PARTY = 'CD-CONTRACTS-SCRE';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_contracts-sc', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  // بوابة أوراق العميل حارس مستقل — بنسدّها عشان الفحص يقيس شاشة العقود
  for (const k of ['السجل التجاري', 'البطاقة الضريبية']) H.ins('attachments', { entity: 'parties', ref_code: PARTY, kind: k, name: k + '.pdf', mime: 'application/pdf', size: 1024, stored: 'test/x.pdf', created_at: H.D.now(), created_by: 'test' });
  H.D.bump();
  let r = await api('POST', '/contracts', { kind: 'open', from_place: 'القاهرة', to_place: 'أسيوط', duration: '٣ شهور', trucks_count: 3, qty_type: 'trips', qty_value: 10, start_date: '2027-01-01', end_date: '2027-03-31', ins_type: 'uninsured' });
  N.ok(r.status === 200, 'طلب عقد مفتوح ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 200));
  r = await api('GET', '/contracts');
  N.ok(r.status === 200, 'شاشة العقود ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const cs = j(r).contracts || [];
  const hit = cs.find((c) => String(c.from_place || '').includes('القاهرة') && String(c.to_place || '').includes('أسيوط'));
  N.ok(!!hit, 'العقد اللي اتعمل ظاهر في الشاشة', JSON.stringify(cs).slice(0, 240));
  N.ok(!!hit && String(hit.kind || '') === 'open', 'ونوعه «مفتوح» زي ما اتبعت', JSON.stringify(hit || {}).slice(0, 160));
  const other = await H.call('GET', '/api/portal/contracts', { cookie: H.sess(H.user('u_contr_other', 'portal', { party: 'CD-OTHER-CONTR', perms: JSON.stringify({ owner: true }) })) });
  N.ok(other.status !== 200 || !((j(other).contracts || []).length), 'وعميل تاني مايشوفش عقود غيره', other.status + ' ' + String(other.body).slice(0, 120));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
