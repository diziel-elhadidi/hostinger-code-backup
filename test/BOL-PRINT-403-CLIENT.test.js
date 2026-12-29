'use strict';
// BOL-PRINT-403-CLIENT — طباعة العميل لبوليصلته بترجع ٢٠٠ بنسخة العميل (مش ٤٠٣)، وبوليصة حد تاني بترفض
const N = require('./_named')('BOL-PRINT-403-CLIENT');
const H = require('./_evharness').boot('bolprint403');
const NO = 'DZL-2026-000164';
const PARTY = 'CD-PR403';
const OTHER = 'CD-PR403-OTHER';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
H.ins('parties', { code: OTHER, name: 'شركة تانية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
const CK = H.sess(H.user('u_pr403_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true }) }));
const CKOTHER = H.sess(H.user('u_pr403_other', 'portal', { party: OTHER, perms: JSON.stringify({ owner: true }) }));
H.ins('offers', { code: 'OFF-PR403', client: PARTY, status: 'مقبول', from_place: 'القاهرة', to_place: 'أسيوط', created_at: H.D.now() });
H.ins('operations', { code: 'OP-PR403', offer: 'OFF-PR403', status: 'تم التسليم', start_date: H.D.now().slice(0, 10) });
const SNAP = { parties: { shipper: { name: 'شركة العميل', code: PARTY, address: 'القاهرة', tax: '123', contact: 'أحمد', phone: '0100' }, receiver: { name: 'المستلم', address: 'أسيوط' }, broker: { name: 'ديزل' } }, route: { from: 'القاهرة', to: 'أسيوط' }, truck: {}, cargo: { type: 'حديد', count: '١', weight: '٢٠' }, delivery: {}, money: { offer_code: 'OFF-PR403', transport_value: 10000, client_total: 11400, vat_registered: true, vat_recorded: 1400, vat_rate: 0.14, C: 9000, supplier_total: 9000 } };
H.ins('bols', { bol_no: NO, op_code: 'OP-PR403', version: 2, status: 'valid', snapshot: JSON.stringify(SNAP), client: PARTY, created_at: H.D.now(), seal_no: 'SEAL-9', issued_at: H.D.now(), verify_code: 'VC-9', issued_by: 'test' });
H.D.bump();

// بوابة الطباعة والتحقق معطّلين في الفحص — اللي بنقيسه هنا ملكية النسخة نفسها
const bolPath = require.resolve('../bol');
const realBol = require(bolPath);
require.cache[bolPath] = { id: bolPath, filename: bolPath, loaded: true, exports: Object.assign({}, realBol, {
  gateReasons: () => [], termsReview: () => ({ approved: true }), vatBaseCheck: () => true,
  getByNo: (no) => ({ bol_no: no, op_code: 'OP-PR403', version: 2, snapshot: SNAP, signatures: [], status: 'valid' }),
}) };
delete require.cache[require.resolve('../portal')];

(async () => {
  let r = await H.call('GET', '/api/portal/bols/' + NO + '/print', { cookie: CK });
  N.ok(r.status === 200, 'العميل بيطبع بوليصلته ⇒ ٢٠٠ (مش ٤٠٣)', r.status + ' ' + String(r.body).slice(0, 160));
  N.ok(/نسخة العميل \(الشاحن\)/.test(String(r.body)), 'والعنوان «نسخة العميل (الشاحن)»', String(r.body).slice(0, 120));
  N.ok(/text\/html/.test(String((r.headers || {})['content-type'] || (r.headers || {})['Content-Type'] || '')), 'والرد HTML', JSON.stringify(r.headers || {}).slice(0, 120));
  r = await H.call('GET', '/api/portal/bols/' + NO + '/print', { cookie: CKOTHER });
  N.ok(r.status === 403 || r.status === 404, 'وعميل تاني مايطلعش نسخة بوليصة غيره', r.status + ' ' + String(r.body).slice(0, 140));
  N.ok(!/نسخة العميل/.test(String(r.body)), 'ومفيش أي محتوى بوليصة في رد الرفض', String(r.body).slice(0, 120));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
