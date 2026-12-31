'use strict';
// UJ-ACC-08-FIN-CLOSE-NO-GATE: القفل المالي (الشهر والنقلة) من السيرفر الحقيقي (/api/periodlock) — للإدارة ومدير الحسابات بس.
// بوابة الدور بس. قفل الإدارة نفسه كان بيرجع ٥٠٠ على f18b6d55 (جدول period_locks) — مكتوب في TESTS-REPORT.md.
const N = require('./_named')('UJ-ACC-08-FIN-CLOSE-NO-GATE');
const H = require('./_evharness').boot('named-finclose');
(async () => {
  const boss = H.sess(H.user('named_boss', 'admin'));
  const ops = H.sess(H.user('named_ops', 'operations'));
  const sales = H.sess(H.user('named_sales', 'sales'));
  H.D.bump && H.D.bump();
  const lock = (ck) => H.call('POST', '/api/periodlock/lock', { cookie: ck, body: { month: '2026-10' } });
  const show = (r) => r.status + ' ' + r.body.slice(0, 140);
  for (const [ck, who] of [[ops, 'موظف التشغيل'], [sales, 'موظف المبيعات']]) {
    const r = await lock(ck);
    N.ok(r.status === 403, who + ' بيترفض ٤٠٣ على قفل الشهر', show(r));
  }
  const a = await lock(boss);
  N.ok(a.status !== 403 && a.status !== 404, 'الإدارة بتعدّي بوابة الدور على القفل', show(a));
  const u = await H.call('POST', '/api/periodlock/unlock', { cookie: ops, body: { month: '2026-10', reason: 'محاولة من غير صلاحية' } });
  N.ok(u.status === 403, 'موظف التشغيل بيترفض ٤٠٣ على فتح شهر مقفول', show(u));
  // الأحدّ: قفل النقلة نفسها ماليًا — دور التشغيل كان مستثنى من المنع (بيفشل على 4982e9ca^ ويعدّي من 4982e9ca).
  const code = (x) => (typeof x === 'string' ? x : x.code);
  const cl = code(H.D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط', is_test: 0 }, 'test'));
  const offer = code(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', is_test: 0 }, 'test'));
  const op = code(H.D.insert('operations', { offer, status: 'تم التسليم', start_date: '2026-12-20', is_test: 0 }, 'test'));
  const c = await H.call('PUT', '/api/operations/' + op, { cookie: ops, body: { status: 'مقفلة مالياً' } });
  N.ok(c.status === 403, 'موظف التشغيل بيترفض ٤٠٣ على القفل المالي للنقلة', show(c));
  N.done();
})();
