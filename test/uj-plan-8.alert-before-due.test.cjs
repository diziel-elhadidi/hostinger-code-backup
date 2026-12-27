'use strict';
// UJ-PLAN-8: تنبيه قبل موعد الخطة المتكررة — من راوت التنبيهات + مدخل الليلي (reminders)
const { N, H, api, create } = require('./_planapi')('UJ-PLAN-8');
(async () => {
  const fix = (sql, ...a) => H.D.db.prepare(sql).get(...a);
  N.ok(fix('SELECT COUNT(*) c FROM parties WHERE code=?', 'CD-P1').c === 1, 'فيكستشر الطرف موجود بالقراءة بعد الإدخال', 'CD-P1');
  N.ok(fix("SELECT COUNT(*) c FROM users WHERE username='named_plan'").c === 1, 'فيكستشر حساب البوابة موجود بالقراءة بعد الإدخال');
  const TODAY = '2026-12-27';
  const soon = await create({ frequency: 'كل أسبوع', next_date: '2026-12-30' });   // بعد ٣ أيام
  const far = await create({ to_place: 'طنطا', frequency: 'كل أسبوع', next_date: '2027-01-10' }); // بعد ١٤ يوم
  const once = await create({ to_place: 'أسيوط', next_date: '2026-12-29' });      // خطة مش متكررة

  const TP = N.req('transportplans').get();
  const due = TP.reminders(TODAY);

  N.ok(due.length === 1 && due[0].plan === soon.id && due[0].days_left === 3,
    'تنبيه واحد للخطة اللي موعدها بعد ٣ أيام', due);

  const al = await api('GET', '/alerts');
  const rows = (al.json && al.json.alerts) || [];
  N.ok(al.status === 200 && rows.some((x) => x.plan_id === soon.id),
    'التنبيه ظاهر من راوت /api/portal/plans/alerts', al.status + ' ' + al.body.slice(0, 160));
  N.ok(!rows.some((x) => x.plan_id === far.id), 'الخطة اللي موعدها بعيد مفيش عليها تنبيه');
  N.ok(!rows.some((x) => x.plan_id === once.id), 'الخطة غير المتكررة مفيش عليها تنبيه موعد');

  const seen = await api('POST', '/alerts-seen', {});
  const al2 = await api('GET', '/alerts');
  N.ok(seen.status === 200 && ((al2.json && al2.json.alerts) || []).length === 0,
    'بعد «تم الاطلاع» التنبيه بيختفي من الراوت', al2.body.slice(0, 160));
  N.done();
})();
