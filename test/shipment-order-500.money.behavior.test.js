'use strict';
// ============================================================================
// test/shipment-order-500.money.behavior.test.js
// SHIPMENT-ORDER-500 — «إنشاء طلب شحنة بيرجّع ٥٠٠ — حارس الفواتير بيرمي Error خام»
//
// الراوت اللي بينشئ شحنة بالاسم ده هو الـAPI الخارجي: POST /api/v1/shipments
// (public-api.js:245 — مفتاح عميل بصلاحية write:shipments + هيدر Idempotency-Key).
//
// التيست بيزرع مفتاح API حقيقي (نفس hash اللي public-api بيقرا بيه) وبينادي الراوت:
//   (أ) الرد مش ٥٠٠ (أي ٢٠٠ أو ٤٠٠ مفهوم) — ٥٠٠ = Error خام من غير status
//   (ب) الرد ٢٠٠ وفيه كود نقلة
//   (ج) لو ٢٠٠: النقلة اتكتبت فعلًا في القاعدة
// ============================================================================
const crypto = require('node:crypto');
const H = require('./_evharness').boot('shipment-order');
const D = H.D;
const now = D.now();

const RAW = 'dz_test_' + crypto.randomBytes(12).toString('hex');
const HASH = crypto.createHash('sha256').update(RAW).digest('hex');

H.ins('parties', { code: 'CL-S1', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل API', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('api_keys', {
  name: 'مفتاح تيست الشحنات', prefix: RAW.slice(0, 12), hash: HASH, side: 'client', party: 'CL-S1',
  scopes: JSON.stringify(['write:shipments', 'read:shipments']), status: 'active',
  created_at: now, created_by: 'test', approved_by: 'test', approved_at: now,
});

// فيكستشر متأكد: المفتاح والعميل موجودين فعلًا
H.ok(D.db.prepare('SELECT COUNT(*) n FROM api_keys WHERE hash=?').get(HASH).n === 1, 'فيكستشر: مفتاح الـAPI موجود', HASH.slice(0, 8));
H.ok(D.db.prepare("SELECT COUNT(*) n FROM parties WHERE code='CL-S1'").get().n === 1, 'فيكستشر: العميل موجود');

const before = D.db.prepare('SELECT COUNT(*) n FROM operations').get().n;

(async () => {
  const r = await H.call('POST', '/api/v1/shipments', {
    headers: { 'x-api-key': RAW, 'idempotency-key': 'ship-1' },
    body: { from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, cargo: 'حديد' },
  });
  const body = String(r.body || '');
  H.ok(r.status !== 500, '(أ) إنشاء طلب شحنة مش بيرجّع ٥٠٠', r.status + ' · ' + body.slice(0, 240));
  H.ok(r.status === 200, '(ب) الرد ٢٠٠', r.status + ' · ' + body.slice(0, 240));
  H.ok(!!(r.json && (r.json.code || r.json.op || r.json.shipment)), '(ب) الرد فيه كود النقلة', body.slice(0, 200));
  const after = D.db.prepare('SELECT COUNT(*) n FROM operations').get().n;
  H.ok(after === before + 1, '(ج) النقلة اتكتبت فعلًا', 'before=' + before + ' after=' + after);

  H.done();
})();
