'use strict';
// BOL-VERSION-UNDEFINED — رقم إصدار البوليصة بيوصل صح من الـAPI وبيطبع صح، ومفيش «undefined» في أي مكان
const N = require('./_named')('BOL-VERSION-UNDEFINED');
const H = require('./_evharness').boot('bolversion');
const NO = 'DZL-2026-000164';
const PARTY = 'CD-BOLVER';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
const CK = H.sess(H.user('u_bolver_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true }) }));
H.ins('offers', { code: 'OFF-BOLVER', client: PARTY, status: 'مقبول', from_place: 'القاهرة', to_place: 'أسيوط', created_at: H.D.now() });
H.ins('operations', { code: 'OP-BOLVER', offer: 'OFF-BOLVER', status: 'تم التسليم', start_date: H.D.now().slice(0, 10) });
const SNAP = { parties: { shipper: { name: 'شركة العميل', code: PARTY, address: 'القاهرة', tax: '123', contact: 'أحمد', phone: '0100' }, receiver: { name: 'المستلم', address: 'أسيوط' }, broker: { name: 'ديزل' } }, route: { from: 'القاهرة', to: 'أسيوط' }, truck: {}, cargo: { type: 'حديد', count: '١', weight: '٢٠' }, delivery: {}, money: { offer_code: 'OFF-BOLVER', transport_value: 10000, client_total: 11400, vat_registered: true, vat_recorded: 1400, vat_rate: 0.14, C: 9000, supplier_total: 9000 } };
H.ins('bols', { bol_no: NO, op_code: 'OP-BOLVER', version: 3, status: 'valid', snapshot: JSON.stringify(SNAP), client: PARTY, created_at: H.D.now(), seal_no: 'SEAL-3', issued_at: H.D.now(), verify_code: 'VC-3', issued_by: 'test' });
H.D.bump();

const bolPath = require.resolve('../bol');
const realBol = require(bolPath);
require.cache[bolPath] = { id: bolPath, filename: bolPath, loaded: true, exports: Object.assign({}, realBol, {
  gateReasons: () => [], termsReview: () => ({ approved: true }), vatBaseCheck: () => true,
  getByNo: (no) => ({ bol_no: no, op_code: 'OP-BOLVER', version: 3, snapshot: SNAP, signatures: [], status: 'valid' }),
}) };
delete require.cache[require.resolve('../portal')];

(async () => {
  // ١) الـAPI بيرجّع رقم الإصدار
  let r = await H.call('GET', '/api/portal/bols', { cookie: CK });
  N.ok(r.status === 200, 'قايمة بوليصات العميل ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const list = (r.json && (r.json.bols || r.json.items || r.json.rows)) || [];
  const hit = list.find((b) => b.bol_no === NO) || {};
  N.ok(Number(hit.version) === 3, 'ورقم الإصدار في القايمة ٣ (مش undefined)', JSON.stringify(hit).slice(0, 160));
  r = await H.call('GET', '/api/portal/bols/' + NO, { cookie: CK });
  N.ok(r.status === 200 && Number((r.json || {}).version) === 3, 'وبيانات البوليصة الواحدة فيها الإصدار ٣', r.status + ' ' + String(r.body).slice(0, 160));

  // ٢) الطباعة: كلمة «إصدار» + الرقم + كود النسخة، ومفيش undefined في الصفحة
  r = await H.call('GET', '/api/portal/bols/' + NO + '/print', { cookie: CK });
  const html = String(r.body || '');
  N.ok(r.status === 200, 'الطباعة ⇒ ٢٠٠', r.status + ' ' + html.slice(0, 140));
  N.ok(/إصدار/.test(html), 'الصفحة فيها كلمة «إصدار»', '');
  N.ok(/إصدار[^<]{0,40}3|3[^<]{0,20}إصدار/.test(html) || html.includes('BOL-C-v1'), 'وفيها رقم الإصدار أو كود النسخة', '');
  N.ok(html.includes('BOL-C-v1'), 'وكود نسخة العميل BOL-C-v1 مطبوع', '');
  N.ok(!/undefined/.test(html), 'ومفيش كلمة undefined في أي مكان في الصفحة', '');
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
