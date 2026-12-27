'use strict';
// UJ-PLAN-13: حذف خطة غير مستخدمة — والخطة المستخدمة مرفوض مسحها
const { N, H, api, create } = require('./_planapi')('UJ-PLAN-13');
(async () => {
  const fix = (sql, ...a) => H.D.db.prepare(sql).get(...a);
  N.ok(fix('SELECT COUNT(*) c FROM parties WHERE code=?', 'CD-P1').c === 1, 'فيكستشر الطرف موجود بالقراءة بعد الإدخال', 'CD-P1');
  N.ok(fix("SELECT COUNT(*) c FROM users WHERE username='named_plan'").c === 1, 'فيكستشر حساب البوابة موجود بالقراءة بعد الإدخال');
  H.D.db.prepare('UPDATE parties SET credit_limit=?, credit_days=? WHERE code=?').run(500000, 30, 'CD-P1');
  const b = await create({ to_place: 'طنطا' });
  const d = await api('DELETE', '/' + b.id);
  N.ok(d.status === 200, 'الخطة غير المستخدمة اتمسحت', d.status + ' ' + d.body.slice(0, 160));
  const gone = await api('GET', '/' + b.id);
  N.ok(gone.status === 404, 'الخطة الممسوحة مش موجودة بعد المسح', gone.status);
  const list = await api('GET', '');
  N.ok(!((list.json && list.json.plans) || []).some((x) => x.id === b.id), 'الخطة الممسوحة مش في القائمة');

  const a = await create({ to_place: 'أسيوط' });
  const o = await api('POST', '/' + a.id + '/order', {});
  N.ok(o.status === 200, 'الطلب اتعمل من الخطة التانية', o.status + ' ' + o.body.slice(0, 160));
  const d2 = await api('DELETE', '/' + a.id);
  N.ok(d2.status === 409, 'مسح الخطة المستخدمة مرفوض 409', d2.status + ' ' + d2.body.slice(0, 160));
  const still = await api('GET', '/' + a.id);
  N.ok(still.status === 200, 'الخطة المستخدمة لسه موجودة بعد محاولة المسح', still.status);
  N.done();
})();
