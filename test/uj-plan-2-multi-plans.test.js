'use strict';
// ============================================================================
// UJ-PLAN-2 — أكثر من خطة واختيار خطة عند الطلب (دليل على السيرفر الحقيقي)
//   الشيت: «خطة الإقفال النهائي�ة» — الدور: عميل — الحالة: مفتوح.
//
//   بيثبت على راوت البوابة نفسه (/api/portal/plans):
//     ١) العميل يعمل أكتر من خطة، وكل واحدة برقمها.
//     ٢) يطلب من الخطة اللي يختارها، والطلب بياخد بياناتها هي (مش غيرها).
//     ٣) باقي الخطط بتفضل مفتوحة وينفع يطلب منها بعد كده.
//     ٤) عميل تاني مايقدرش يطلب من خطته (٤٠٤).
//
// التشغيل: node test/uj-plan-2-multi-plans.test.js
// ============================================================================
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-2');

(async () => {
  const a = await create();
  const b = await create({ to_place: 'طنطا', tons: 10, name: 'خط طنطا' });
  const c = await create({ to_place: 'أسيوط', tons: 30 });

  const l = await api('GET', '');
  const plans = (l.json || {}).plans || [];
  N.ok(l.status === 200 && plans.length >= 3, 'التلات خطط ظاهرة في قايمة العميل', String(plans.length));
  N.ok(new Set([a.id, b.id, c.id]).size === 3, 'كل خطة ليها رقم مستقل', JSON.stringify([a.id, b.id, c.id]));

  // الطلب من الخطة المختارة (ب) — بياخد بياناتها هي
  const ord = await api('POST', '/' + b.id + '/order', {});
  N.ok(ord.status === 200, 'الطلب من الخطة المختارة ٢٠٠', show(ord));
  const offer = (ord.json || {}).offer || (ord.json || {}).code || null;
  N.ok(!!offer, 'رجع كود طلب/عرض', JSON.stringify(ord.json || {}).slice(0, 160));
  // الأثر: سطر استخدام بيربط الخطة بالطلب اللي اتولد منها
  let use = null;
  try { use = H.D.db.prepare('SELECT * FROM transport_plan_uses WHERE plan_id=? ORDER BY id DESC LIMIT 1').get(b.id) || null; } catch (e) { use = null; }
  N.ok(!!use && String(use.op_code || use.offer || use.code || '') === String(offer), 'الطلب متسجل على الخطة المختارة (transport_plan_uses)', JSON.stringify(use || null).slice(0, 200));
  const used = H.D.db.prepare('SELECT status FROM transport_plans WHERE id=?').get(b.id) || {};
  N.ok(String(used.status || '') !== 'مسودة', 'الخطة المختارة اتعلّمت إنها استُخدمت', JSON.stringify(used));

  // باقي الخطط فضلت مفتوحة، وينفع يطلب من واحدة تانية
  const st = H.D.db.prepare('SELECT id,status,locked FROM transport_plans WHERE id IN (?,?,?)').all(a.id, b.id, c.id);
  const byId = new Map(st.map((r) => [r.id, r]));
  N.ok(!(byId.get(a.id) || {}).locked && !(byId.get(c.id) || {}).locked, 'باقي الخطط فضلت مفتوحة', JSON.stringify(st));
  const ord2 = await api('POST', '/' + c.id + '/order', {});
  N.ok(ord2.status === 200, 'ينفع يطلب من خطة تانية بعدها', show(ord2));

  // عميل تاني مايلمسش خطته
  H.ins('parties', { code: 'CD-P9', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  const ck2 = 'c' + H.sess(H.user('plan2_other', 'portal', { party: 'CD-P9', perms: JSON.stringify({ owner: true, request: true }) }));
  const bad = await H.call('POST', '/api/portal/plans/' + a.id + '/order', { cookie: ck2, body: {}, headers: { 'content-length': '2' } });
  N.ok(bad.status === 404, 'عميل تاني مايطلبش من خطة مش بتاعته ⇒ ٤٠٤', show(bad));

  N.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
