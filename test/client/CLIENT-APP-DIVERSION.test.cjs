'use strict';
// ============================================================================
// بند CLIENT-APP-DIVERSION (2682) — التحويل لمسار تاني من تطبيق العميل
//   node test/client/CLIENT-APP-DIVERSION.test.cjs
//
// المطلوب من الشاشة: العميل يطلب تحويلة من نقلته، ويشوف التحويلات اللي على نقلته
// وتاريخها — **من غير سعر المورد ولا الهامش** (القاعدة الحاكمة).
//
// الراوتات موجودة: POST /api/portal/shipments/:code/diversion و /diversion/confirm
// في portal.js:2666 و2659. اللي ناقص: تفاصيل النقلة (portal.js:1107) بترجّع
// "diversions":[] دايمًا لأن الـtry كله بيتقفل على catch بيبلع الخطأ.
// ============================================================================
const H = require('../_evharness').boot('div');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

H.ins('parties', { code: 'CL-DV1', name: 'عميل تحويلة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('parties', { code: 'CL-DV2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const uid = H.user('dv.client', 'portal', { party: 'CL-DV1', perms: JSON.stringify({ accounts: true, owner: true, request: true }) });
const ck = H.sess(uid);
H.ins('offers', { code: 'OF-DV1', client: 'CL-DV1', status: 'في الطريق', to_place: 'القاهرة', approval: 'معتمد' });
H.ins('operations', { code: 'OP-DV1', offer: 'OF-DV1', status: 'في الطريق', client: 'CL-DV1', to_place_id: null, approval: 'معتمد' });
H.ins('offers', { code: 'OF-DV2', client: 'CL-DV2', status: 'في الطريق', to_place: 'الجيزة', approval: 'معتمد' });
H.ins('operations', { code: 'OP-DV2', offer: 'OF-DV2', status: 'في الطريق', client: 'CL-DV2', to_place_id: null, approval: 'معتمد' });
try { require('../../tripdiversion'); } catch (e) { }

const TD = require('../../tripdiversion');
const detail = () => H.call('GET', '/api/portal/shipment/OP-DV1', { cookie: ck });
const ask = (code, body) => H.call('POST', '/api/portal/shipments/' + code + '/diversion', { cookie: ck, body: body || {} });

(async () => {
  // ---- ١) العميل يطلب تحويلة على نقلته ----
  const r1 = await ask('OP-DV1', { to_place: 'الإسكندرية', km_added: 40, note: 'العميل غيّر الوجهة' });
  eq(r1.status, 200, 'طلب التحويلة اتحفظ', r1.status + ' ' + String(r1.body).slice(0, 140));
  const req = H.D.db.prepare("SELECT * FROM op_diversions WHERE op='OP-DV1'").get();
  ok(!!req, 'صف التحويلة اتسجل');
  eq(req && req.status, TD.ST.WAIT_PRICE, 'الطلب واقف على التسعير — مفيش سعر بيتحسب من العميل');
  eq(req && req.requested_role, 'client', 'الطلب مسجّل إنه من العميل');
  eq(req && +req.c_amount, 0, 'مفيش مبلغ عميل قبل التسعير');
  eq(req && +req.s_amount, 0, 'مفيش مبلغ مورد قبل التسعير');

  // ---- ٢) تحويلة على نقلة عميل تاني مرفوضة ----
  const r2 = await ask('OP-DV2', { to_place: 'أسوان' });
  ok(r2.status === 404 || r2.status === 403, 'نقلة عميل تاني ⇒ مرفوض', r2.status);

  // ---- ٣) طلب تاني مفتوح على نفس النقلة مرفوض ----
  const r3 = await ask('OP-DV1', { to_place: 'طنطا' });
  eq(r3.status, 409, 'طلب تحويلة تاني والنقلة عليها طلب مفتوح ⇒ ٤٠٩', r3.status + ' ' + String(r3.body).slice(0, 100));

  // ---- ٤) التشغيل سعّر واعتمد (سلسلة الاعتماد بند TRIP-DIVERSION — هنا بنحاكيها على الصف مباشرة) ----
  H.D.db.prepare("UPDATE op_diversions SET status=?, c_amount=900, s_amount=777, km_added=40, priced_by='ops1', approved_by='mgr' WHERE id=?").run(TD.ST.OK, req.id);
  const after = H.D.db.prepare('SELECT status FROM op_diversions WHERE id=?').get(req.id);
  eq(after.status, TD.ST.OK, 'التحويلة معتمدة بعد التسعير');

  // ---- ٥) العميل يشوف تحويلته في تفاصيل النقلة ----
  const d = await detail();
  const body = String(d.body || '');
  eq(d.status, 200, 'تفاصيل النقلة اترجعت');
  const m = body.match(/"diversions":\[(.*?)\]/);
  ok(m && m[1].trim().length > 2, 'العميل شايف تحويلته في تفاصيل النقلة', m ? m[0].slice(0, 80) : 'مفيش حقل diversions');

  // ---- ٦) القاعدة الحاكمة: مفيش سعر مورد ولا هامش في رد العميل ----
  ok(!/"s_amount"/.test(body), 'رد العميل مفيهوش s_amount (سعر المورد)');
  ok(!/777/.test(body), 'مفيش رقم سعر المورد في الرد');
  ok(!/"s_cur"/.test(body), 'رد العميل مفيهوش عملة المورد');
  ok(/"c_amount"/.test(body) || /900/.test(body), 'العميل شايف فرق سعره هو (c_amount)');

  H.done();
  process.exit(fails ? 1 : 0);
})();
