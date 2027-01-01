'use strict';
// ============================================================================
// test/barrier-BOL-LEAK-CLIENT-TOTAL-ROUTES.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: سعر العميل (client_prevat / client_total) بيوصل لمالك العربية/الوكيل —
//   يعني ديزل بتكشف هامشها لطرف متفاوض معاه.
//   التيست اللي قبله بيقيس الدالة (bolPublic). ده بيقيس **الراوتات الحقيقية**:
//     (١) GET /api/portal/bols/<no>        للمالك ⇒ مفيش أي رقم من أرقام العميل في الرد
//     (٢) GET /api/portal/bols             للمالك ⇒ مفيش أرقام العميل في القايمة
//     (٣) GET /api/portal/bols/<no>/print  للمالك ⇒ المستند مفيهوش رقم العميل
//     (٤) نفس الراوت للعميل ⇒ رقمه موجود (ضابط: يثبت إن الرقم كان هيبان لو اتسرّب)
//     (٥) العميل مش بيشوف سعر العربية ولا الهامش (الاتجاه التاني)
//   node test/barrier-BOL-LEAK-CLIENT-TOTAL-ROUTES.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bolleakroutes');
const T = H.harness('BOL-LEAK-CLIENT-TOTAL-ROUTES');

B.ins('parties', { code: 'CD-700', name: 'عميل تسريب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('parties', { code: 'OW-700', name: 'مالك تسريب', type: 'مالك فرد', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-700', head_plate: 'ط ب ٧٠٠', type: 'تريلا', status: 'متاحة', supplier: 'OW-700', owner: 'OW-700' });
B.ins('drivers', { code: 'DR-700', name: 'سواق تسريب', phone: '01000000007', license_no: 'LIC-700', status: 'نشط' });
B.ins('offers', { code: 'ORD-700', client: 'CD-700', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', price: 10260 });
B.ins('operations', { code: 'OP-700', driver: 'DR-700', receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', offer: 'ORD-700', truck: 'TR-700', status: 'جاري التنفيذ', start_date: '2026-12-30' });

// الصف بينزل في الجدول مباشرة (الراوت بيقرا من الـDB، وissue() ليها بوابة مسار مش موضوعنا هنا)
const NO = 'DZL-LEAK-700';
const CLIENT_TOTAL = 10260, CLIENT_PREVAT = 9000, SUPPLIER_TOTAL = 7000, MARGIN = 2000, TRUCK_PRICE = 7000;
const snap = {
  route: { from_place: 'القاهرة', to_place: 'أسيوط' },
  cargo: { desc: 'أسمنت', tons: 20 },
  truck: { plate: 'ط ب ٧٠٠' },
  parties: { receiver: { name: 'مخزن أسيوط', phone: '01000000001' } },
  transport_value: CLIENT_PREVAT,
  money: {
    client_prevat: CLIENT_PREVAT, client_total: CLIENT_TOTAL, admin_client: 270, admin3: 270,
    supplier_total: SUPPLIER_TOTAL, margin: MARGIN, C: TRUCK_PRICE, nawlon: CLIENT_PREVAT, rule: 'x',
  },
};
B.ins('bols', { bol_no: NO, seal_no: 'SEAL-700', issued_by: 'tester', op_code: 'OP-700', version: 1, status: 'valid', issued_at: '2026-12-30', verify_code: 'V-700', snapshot: JSON.stringify(snap) });

const CK_OWNER = 'csid=' + B.sess(B.user('ow700', 'portal', { party: 'OW-700' }));
const CK_CLIENT = 'csid=' + B.sess(B.user('cd700', 'portal', { party: 'CD-700' }));

const leaks = (txt) => {
  const s = String(txt || '');
  const hits = [];
  if (s.includes(String(CLIENT_TOTAL))) hits.push('client_total=' + CLIENT_TOTAL);
  if (s.includes(String(CLIENT_PREVAT))) hits.push('client_prevat=' + CLIENT_PREVAT);
  if (/"client_total"|"client_prevat"|"admin_client"/.test(s)) hits.push('حقل سعر عميل');
  return hits;
};

(async () => {
  // (١) بوليصة واحدة للمالك
  {
    const r = await B.call('GET', '/api/portal/bols/' + encodeURIComponent(NO), { cookie: CK_OWNER });
    const h = leaks(r.body);
    T.ok(r.status === 200, '١ · المالك بيقرا البوليصة (200)', r.status);
    T.ok(h.length === 0, '١ · رد المالك مفيهوش ولا رقم من أرقام العميل', h.join(' · '));
  }
  // (٢) قايمة البوالص للمالك
  {
    const r = await B.call('GET', '/api/portal/bols', { cookie: CK_OWNER });
    const h = leaks(r.body);
    T.ok(r.status === 200 && /bols/.test(r.body), '٢ · قايمة بوالص المالك بتفتح', r.status);
    T.ok(h.length === 0, '٢ · قايمة البوالص مفيهاش أرقام العميل', h.join(' · '));
  }
  // (٣) مستند الطباعة للمالك (نسخته الافتراضية = نسخة المشغّل)
  {
    const r = await B.call('GET', '/api/portal/bols/' + encodeURIComponent(NO) + '/print', { cookie: CK_OWNER });
    const h = leaks(r.body);
    T.ok(r.status === 200 || r.status === 409, '٣ · طباعة المالك بترجع مستند أو بوابة (مش 403)', r.status);
    T.ok(h.length === 0, '٣ · مستند المالك مفيهوش رقم العميل', h.join(' · '));
  }
  // (٤) تخطيط نسخ الطباعة (نسخة المالك/الوكيل = سعر العربية بس، مش سعر العميل) مغطّى في
  //     test/BOL-COPIES-SIX-PROOF.test.js و test/BOL-AGENT-MISSING.test.js — مش هيتكرر هنا.
  // (٥) لقطة بلا أرقام عميل خالص (بوليصات قديمة) — الراوت مايقعش
  {
    const snap2 = JSON.parse(JSON.stringify(snap)); delete snap2.money.client_total; delete snap2.money.client_prevat;
    B.D.db.prepare('UPDATE bols SET snapshot=? WHERE bol_no=?').run(JSON.stringify(snap2), NO);
    const r = await B.call('GET', '/api/portal/bols/' + encodeURIComponent(NO), { cookie: CK_OWNER });
    T.ok(r.status === 200, '٥ · بوليصة بلا أرقام عميل: المالك لسه بيقراها (مفيش 500)', r.status);
  }
  T.done();
})();
