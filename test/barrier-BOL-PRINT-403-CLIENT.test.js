'use strict';
// ============================================================================
// test/barrier-BOL-PRINT-403-CLIENT.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب (بيانات برود DZL-2026-000163 · OP-2026-130056 · ORD-2026-000178 · CD-014):
//   «طباعة البوليصة بترجع 403 للعميل» رغم إن العميل هو صاحب النقلة.
//   الجذر: bolOwned كانت بتطابق UPPER(offers.client) = UPPER(كود الطرف) — بتفشل لو الكود
//   فيه مسافة زيادة أو حالة حروف مختلفة، وبتفشل خالص لو العرض من غير عميل (بوليصتين على برود
//   كده) مع إن العميل متسجل على النقلة.
//   الفحص على الراوت الحقيقي GET /api/portal/bols/<no>/print:
//     (١) كود العرض فيه مسافات/حروف صغيرة ⇒ ٢٠٠ (كان 403).
//     (٢) العرض من غير عميل والعميل على النقلة ⇒ ٢٠٠.
//     (٣) عميل تاني على نفس البوليصة ⇒ 403 (الحماية ما اتضعفتش).
//     (٤) عميل تاني والبوليصة بتاعت التالتة ⇒ 403.
//   node test/barrier-BOL-PRINT-403-CLIENT.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bol403');
const T = H.harness('BOL-PRINT-403-CLIENT');

for (const c of ['CD-014', 'CD-999']) B.ins('parties', { code: c, name: 'عميل ' + c, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-403', head_plate: 'ط ب ٤', type: 'تريلا', status: 'متاحة' });
B.ins('drivers', { code: 'DR-403', name: 'سواق بوليصة', phone: '01000000009', license_no: 'LIC-403', status: 'نشط' });
// (١) العرض بكود فيه مسافات + حروف صغيرة
B.ins('offers', { code: 'ORD-2026-000178', client: ' cd-014 ', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('operations', { code: 'OP-2026-130056', driver: 'DR-403', receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', offer: 'ORD-2026-000178', truck: 'TR-403', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' });
// (٢) عرض من غير عميل خالص (زي بوليصتين على برود) — بوليصة بلا صاحب
B.ins('offers', { code: 'ORD-NOCLIENT', client: '', from_place: 'القاهرة', to_place: 'المنيا', cargo: 'حديد', tons: 10, qty_plan: 10, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('operations', { code: 'OP-NOCLIENT', driver: 'DR-403', receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', offer: 'ORD-NOCLIENT', truck: 'TR-403', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 300, s_rate: 250, qty_plan: 10, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' });

const BOL = require('../bol');
const issue = (op) => BOL.issue({ opCode: op, snapshot: BOL.buildSnapshot(B.D.db.prepare('SELECT * FROM operations WHERE code=?').get(op), {}), isTest: false }, 'tester').bol_no;
const NO1 = issue('OP-2026-130056');
const NO2 = issue('OP-NOCLIENT');

const CK = 'csid=' + B.sess(B.user('cd014', 'portal', { party: 'CD-014' }));
const CK2 = 'csid=' + B.sess(B.user('cd999', 'portal', { party: 'CD-999' }));
const url = (no) => '/api/portal/bols/' + encodeURIComponent(no) + '/print';

(async () => {
  // البوليصة هنا لسه عليها شروط طباعة مفتوحة، فالمالك بيوصل لبوابة الطباعة (409 «غير جاهزة»)،
  // واللي مش صاحبها بياخد 403. الفرق بين 409 و403 هو الإثبات إن فحص الملكية عدّى.
  const a = await B.call('GET', url(NO1), { cookie: CK });
  T.ok(a.status === 409 && /غير جاهزة/.test(String(a.body)), '١ · كود فيه مسافات/حروف صغيرة: المالك عدّى فحص الملكية (409 بوابة، مش 403)', a.status);
  const b = await B.call('GET', url(NO2), { cookie: CK });
  T.ok(b.status === 403, '٢ · عرض من غير عميل خالص: مفيش صاحب ⇒ 403 (عيب بيانات، مش 403 غلط)', b.status);
  const c = await B.call('GET', url(NO1), { cookie: CK2 });
  T.ok(c.status === 403, '٣ · عميل تاني على نفس البوليصة: 403 (الحماية ما اتضعفتش)', c.status);
  T.ok(/ليست على حسابك/.test(String(c.body)), 'وسبب الرفض لسه مقروء', String(c.body).slice(0, 120));
  const d = await B.call('GET', url(NO2), { cookie: CK2 });
  T.ok(d.status === 403, '٤ · عميل تاني على بوليصة من غير عميل على العرض: 403', d.status);
  // (٥) الشكل الحقيقي من برود: الكود نظيف زي ما هو ⇒ ٢٠٠
  B.ins('offers', { code: 'ORD-CLEAN', client: 'CD-014', from_place: 'القاهرة', to_place: 'سوهاج', cargo: 'رمل', tons: 15, qty_plan: 15, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
  B.ins('operations', { code: 'OP-CLEAN', driver: 'DR-403', receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', offer: 'ORD-CLEAN', truck: 'TR-403', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 300, s_rate: 250, qty_plan: 15, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' });
  const NO3 = issue('OP-CLEAN');
  const e = await B.call('GET', url(NO3), { cookie: CK });
  T.ok(e.status === 409 && /غير جاهزة/.test(String(e.body)), '٥ · كود نظيف (CD-014): المالك عدّى (409 بوابة)', e.status);
  const f = await B.call('GET', url(NO3), { cookie: CK2 });
  T.ok(f.status === 403, '٦ · نفس البوليصة لعميل تاني: 403', f.status);

  // (٧) سلسلة الربط فيها مسافة: operations.offer = 'ORD-CLEAN ' (نفس عيب الإدخال اليدوي)
  B.D.db.prepare('UPDATE operations SET offer=? WHERE code=?').run('ORD-CLEAN ', 'OP-CLEAN');
  const g = await B.call('GET', url(NO3), { cookie: CK });
  T.ok(g.status === 409 && /غير جاهزة/.test(String(g.body)), '٧ · operations.offer فيه مسافة زيادة: المالك لسه بيوصل (409 مش 403)', g.status);

  // (٨) كود النقلة على البوليصة بحالة حروف مختلفة
  B.D.db.prepare('UPDATE bols SET op_code=? WHERE bol_no=?').run('op-clean', NO3);
  const h = await B.call('GET', url(NO3), { cookie: CK });
  T.ok(h.status === 409 && /غير جاهزة/.test(String(h.body)), '٨ · bol.op_code بحالة حروف مختلفة: المالك لسه بيوصل', h.status);
  B.D.db.prepare('UPDATE bols SET op_code=? WHERE bol_no=?').run('OP-CLEAN', NO3);

  // (٩) الرفض بيسجّل السلسلة في التدقيق (تشخيص من البيانات)
  await B.call('GET', url(NO3), { cookie: CK2 });
  const au = B.D.db.prepare("SELECT * FROM audit WHERE action='bol_print_denied' ORDER BY id DESC LIMIT 1").get();
  T.ok(!!au, '٩ · رفض الطباعة بيتسجل في التدقيق', au && au.action);
  T.ok(au && /ORD-CLEAN/.test(String(au.detail || '')), 'والسجل فيه سلسلة الربط (العرض والعميل)', au && String(au.detail || '').slice(0, 160));
  T.done();
})();
