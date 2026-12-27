'use strict';
// UJ-PLAN-12: الخطة المستخدمة في طلب بتتقفل، بتترفض تعديلها ومسحها، وأثرها يفضل على الطلب
const { N, H, api, create } = require('./_planapi')('UJ-PLAN-12');
(async () => {
  const fix = (sql, ...a) => H.D.db.prepare(sql).get(...a);
  N.ok(fix('SELECT COUNT(*) c FROM parties WHERE code=?', 'CD-P1').c === 1, 'فيكستشر الطرف موجود بالقراءة بعد الإدخال', 'CD-P1');
  N.ok(fix("SELECT COUNT(*) c FROM users WHERE username='named_plan'").c === 1, 'فيكستشر حساب البوابة موجود بالقراءة بعد الإدخال');
  H.D.db.prepare('UPDATE parties SET credit_limit=?, credit_days=? WHERE code=?').run(500000, 30, 'CD-P1');
  const a = await create();
  const o = await api('POST', '/' + a.id + '/order', {});
  N.ok(o.status === 200 && o.json && o.json.offer, 'الطلب اتعمل من الخطة', o.status + ' ' + o.body.slice(0, 160));
  const offer = o.json && o.json.offer;

  const g = await api('GET', '/' + a.id);
  N.ok(g.status === 200 && g.json.locked === true && g.json.status === 'مستخدمة', 'الخطة اتقفلت بعد الاستخدام', g.json && { locked: g.json.locked, status: g.json.status });
  N.ok(g.json && g.json.can_edit === false && g.json.can_delete === false, 'الراوت بيقول ممنوع تعديل وممنوع مسح', g.json && { can_edit: g.json.can_edit, can_delete: g.json.can_delete });

  const up = await api('PUT', '/' + a.id, { tons: 30 });
  N.ok(up.status === 409, 'تعديل الخطة المستخدمة بيترفض 409', up.status + ' ' + up.body.slice(0, 160));
  const del = await api('DELETE', '/' + a.id);
  N.ok(del.status === 409, 'مسح الخطة المستخدمة بيترفض 409', del.status + ' ' + del.body.slice(0, 160));

  const again = await api('GET', '/' + a.id);
  N.ok(again.status === 200 && again.json.tons === a.tons, 'الخطة زي ما هي بعد محاولة التعديل والمسح', again.json && again.json.tons);

  const use = H.D.db.prepare('SELECT * FROM transport_plan_uses WHERE plan_id=?').get(a.id);
  N.ok(!!use && String(use.offer) === String(offer), 'سطر الاستخدام متسجل على الخطة بالطلب', use && use.offer);
  const v2 = await api('GET', '/' + a.id);
  N.ok(v2.json && v2.json.uses === 1 && String(v2.json.last_offer) === String(offer), 'راوت الخطة بيوري الطلب القديم كأثر عليها', v2.json && { uses: v2.json.uses, last_offer: v2.json.last_offer });

  const cp = await api('POST', '/' + a.id + '/copy', {});
  N.ok(cp.status === 200 && cp.json && cp.json.id !== a.id && cp.json.locked === false, 'نسخة من الخطة المقفولة بتتفتح للتعديل', cp.status + ' ' + cp.body.slice(0, 160));
  N.done();
})();
