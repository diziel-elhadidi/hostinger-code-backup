'use strict';
// BOL-LEAK-CLIENT-TOTAL — نسخة الطباعة تتبع دور اللي فاتحها: العميل نسخته، والجهة المشغّلة نسختها من غير أجرة العميل
const N = require('./_named')('BOL-LEAK-CLIENT-TOTAL');
const H = require('./_evharness').boot('bolleak');
const NO = 'DZL-2026-000164';
const PARTY = 'CD-BOLLEAK';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
const UID = H.user('u_bolleak_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true }) });
const CK = H.sess(UID);
const AGID = H.user('u_bolleak_agent', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true }) });
const SUP = 'CD-BOLSUP';
H.ins('parties', { code: SUP, name: 'مورد الاختبار', type: 'مورد', status: 'نشط', approval: 'معتمد' });
const SUPID = H.user('u_bolleak_supplier', 'portal', { party: SUP, perms: JSON.stringify({ owner: true }) });
const CKAG = H.sess(SUPID);
// نفس البوليصة على نفس الطرف — والفرق الوحيد دور اللي فاتحها
H.ins('offers', { code: 'OFF-BOLLEAK', client: PARTY, status: 'مقبول', from_place: 'القاهرة', to_place: 'أسيوط', created_at: H.D.now() });
H.ins('operations', { code: 'OP-BOLLEAK', offer: 'OFF-BOLLEAK', status: 'تم التسليم', start_date: H.D.now().slice(0, 10), truck: 'TR-BOL1' });
H.ins('trucks', { code: 'TR-BOL1', owner: SUP, supplier: SUP, plate: 'ط ب ج ١٢٣', status: 'متاحة' });
H.ins('bols', { bol_no: NO, op_code: 'OP-BOLLEAK', version: 1, status: 'valid', snapshot: '{}', client: PARTY, created_at: H.D.now(), seal_no: 'SEAL-1', issued_at: H.D.now(), verify_code: 'VC-1', issued_by: 'test' });
H.D.bump();

// بنستبدل مولّد الطباعة عشان نشوف أي نسخة طُلبت، من غير ما نبني snapshot كامل
let asked = null;
const bolPath = require.resolve('../bol');
const realBol = require(bolPath);
require.cache[bolPath] = { id: bolPath, filename: bolPath, loaded: true, exports: Object.assign({}, realBol, {
  printHtml: (row, copy) => { asked = copy; return '<html><body>COPYKEY:' + copy + '</body></html>'; },
  gateReasons: () => [], termsReview: () => ({ approved: true }), vatBaseCheck: () => true,
  getByNo: (no) => ({ bol_no: no, op_code: 'OP-BOLLEAK', version: 1, snapshot: {}, signatures: [], status: 'valid' }),
}) };
delete require.cache[require.resolve('../portal')];

(async () => {
  let r = await H.call('GET', '/api/portal/bols/' + NO + '/print', { cookie: CK });
  N.ok(r.status === 200, 'العميل بيفتح بوليصلته للطباعة ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  N.ok(asked === 'client' && /COPYKEY:client/.test(String(r.body)), 'العميل بياخد نسخة العميل (بأجرة العميل)', 'asked=' + asked);
  asked = null;
  r = await H.call('GET', '/api/portal/bols/' + NO + '/print', { cookie: CKAG });
  N.ok(r.status === 200, 'المورد (الجهة المشغّلة) بيفتح نفس البوليصة ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  N.ok(asked === 'carrier' && /COPYKEY:carrier/.test(String(r.body)), 'المورد بياخد نسخة الجهة المشغّلة مش نسخة العميل', 'asked=' + asked);
  const au = H.db.prepare("SELECT detail FROM audit WHERE action='bol_printed' ORDER BY id DESC LIMIT 1").get() || {};
  const det = (() => { try { return JSON.parse(au.detail || '{}'); } catch (e) { return {}; } })();
  N.ok(det.copy === 'carrier', 'وسجل الطباعة بيسجّل النسخة الصح', JSON.stringify(det).slice(0, 160));
  // نسخة الجهة المشغّلة نفسها مفيهاش أجرة العميل — من مولّد الطباعة الحقيقي
  const real = realBol.BOL_COPIES || {};
  N.ok(!!real.client && !!real.carrier, 'فيه نسختين معرّفتين في مولّد الطباعة', JSON.stringify(Object.keys(real)));
  N.ok(String(real.carrier.chip || '').includes('الجهة المشغّلة') && !String(real.carrier.chip || '').includes('العميل'), 'ونسخة الجهة المشغّلة معلّمة إنها مش نسخة العميل', String(real.carrier.chip));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
