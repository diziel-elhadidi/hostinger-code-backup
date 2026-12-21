'use strict';
// ============================================================================
// إثبات سلوك — UJ-NT-01 (بند ٣٤٠) الإشعارات
//
// البند معناه: الإشعار بيتسجل للمستخدم الصح، وعدد «غير المقروء» بيطابق
// الصفوف الفعلية لنفس المستخدم، والقِراءة بتنقّصه صح.
// مش «/api/notify بيرجع ٢٠٠» ومش رقم «١١٥» من غير ما نتأكد إنه صح.
// ============================================================================
const H = require('./_evharness').boot('notify');
const { ok, call, db } = H;

const N = require('../notify');

const u1 = H.user('ev-u1', 'operations');
const u2 = H.user('ev-u2', 'sales');
const C1 = H.sess(u1), C2 = H.sess(u2);

const rows = (uid) => db.prepare('SELECT id, read_at FROM notifications WHERE user_id=? ORDER BY id').all(uid);

(async () => {
  H.T.item = 'UJ-NT-01 (٣٤٠)';

  // ١) إدخال حقيقي من محرك الإشعارات نفسه: ٥ لمستخدم و٢ لمستخدم تاني
  for (let i = 1; i <= 5; i++) N.notify([u1], { title: 'إشعار ' + i, body: 'نص الإشعار ' + i, url: '/staff/#/dashboard', tag: 'ev-' + i, type: 'trip' });
  for (let i = 1; i <= 2; i++) N.notify([u2], { title: 'إشعار تاني ' + i, body: 'نص', url: '/staff/#/dashboard', tag: 'ev2-' + i, type: 'trip' });
  const r1 = rows(u1);
  ok('٥ إشعارات اتسجلوا للمستخدم الأول', r1.length === 5, r1.length);
  ok('٢ إشعارات اتسجلوا للمستخدم التاني', rows(u2).length === 2, rows(u2).length);

  // ٢) عدّاد غير المقروء = الصفوف الفعلية (نفس المستخدم بس)
  const c1 = await call('GET', '/api/notify/count', { cookie: C1 });
  ok('عدّاد الأول = ٥', c1.status === 200 && c1.json && c1.json.unread === 5, c1.status + ' ' + c1.body.slice(0, 120));
  const c2 = await call('GET', '/api/notify/count', { cookie: C2 });
  ok('عدّاد التاني = ٢ (العدّاد لكل مستخدم لوحده)', c2.json && c2.json.unread === 2, c2.json && c2.json.unread);
  ok('العدّاد = عدد الصفوف غير المقروءة في قاعدة البيانات', c1.json.unread === db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read_at IS NULL').get(u1).c, 'db=' + db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read_at IS NULL').get(u1).c);

  // ٣) القائمة فيها الإشعارات اللي بعتناها بنصوصها
  const l = await call('GET', '/api/notify', { cookie: C1 });
  const items = (l.json && l.json.items) || [];
  ok('قائمة الإشعارات فيها ٥ عناصر', items.length === 5, items.length);
  ok('كل عنصر فيه عنوان ونص', items.every((x) => x.title && x.body), JSON.stringify(items.slice(0, 2)));
  ok('القائمة بتحمل نفس عدد غير المقروء', l.json && l.json.unread === 5, l.json && l.json.unread);

  // ٤) قِراءة إشعار واحد بتنقّص العدّاد بواحد بالظبط
  const one = r1[0].id;
  const rd = await call('POST', '/api/notify/read', { cookie: C1, body: { id: one } });
  ok('تعليم إشعار كمقروء', rd.status === 200 && rd.json && rd.json.unread === 4, rd.status + ' ' + rd.body.slice(0, 120));
  ok('الصف نفسه اتعلّم عليه read_at', !!db.prepare('SELECT read_at FROM notifications WHERE id=?').get(one).read_at, 'read_at=' + db.prepare('SELECT read_at FROM notifications WHERE id=?').get(one).read_at);
  ok('إشعارات المستخدم التاني متأثرتش', db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read_at IS NULL').get(u2).c === 2, db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read_at IS NULL').get(u2).c);
  const again = await call('POST', '/api/notify/read', { cookie: C1, body: { id: one } });
  ok('تعليم نفس الإشعار تاني مبيغيّرش الرقم (٤)', again.json && again.json.unread === 4, again.json && again.json.unread);

  // ٥) «علّم الكل» بيصفّر العدّاد
  const all = await call('POST', '/api/notify/read', { cookie: C1, body: { all: true } });
  ok('تعليم الكل بيخلي غير المقروء صفر', all.json && all.json.unread === 0, all.json && all.json.unread);
  const c1b = await call('GET', '/api/notify/count', { cookie: C1 });
  ok('العدّاد بعد «الكل» = صفر', c1b.json && c1b.json.unread === 0, c1b.json && c1b.json.unread);

  // ٦) إشعار تجربة لنفس المستخدم بيزيد واحد
  const t = await call('POST', '/api/notify/test', { cookie: C1, body: {} });
  ok('إشعار تجربة', t.status === 200, t.status);
  const c1c = await call('GET', '/api/notify/count', { cookie: C1 });
  ok('بعد إشعار التجربة العدّاد = ١', c1c.json && c1c.json.unread === 1, c1c.json && c1c.json.unread);

  // ٧) الإشعارات مش متاحة من غير جلسة
  const anon = await call('GET', '/api/notify/count', {});
  ok('من غير جلسة: مرفوض', anon.status === 401 || anon.status === 403, anon.status);

  H.done('notify');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
