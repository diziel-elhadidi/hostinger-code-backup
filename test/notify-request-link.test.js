'use strict';
// رابط إشعار الطلب فيه كود الطلب (تطبيق العميل بيفتح الطلب منه).
require('./_portal1217')(async ({ D, ok, party, uid }) => {
  // ---- رابط إشعار الطلب ----
  const code = D.insert('offers', { client: party, from_place: 'أ', to_place: 'ب', status: 'جديد', source: 'تطبيق', date: D.now().slice(0, 10) }, 'test');
  const oc = typeof code === 'string' ? code : code.code;
  D.update('offers', oc, { approval: 'معتمد' }, 'test');
  D.update('offers', oc, { status: 'ملغي' }, 'test');
  await new Promise((r) => setTimeout(r, 400));
  const notes = D.db.prepare("SELECT url, tag, title FROM notifications WHERE user_id=?").all(uid).filter((n) => String(n.url + ' ' + n.tag).includes(oc));
  ok(notes.length >= 3, 'إشعارات الطلب اتعملت (وصل/اتوافق/اتلغى)', notes);
  ok(notes.every((n) => n.url === '/client/#/order/' + oc), 'كل رابط بيفتح الطلب نفسه', notes);
  // إشعار عرض السعر
  D.db.prepare("UPDATE users SET perms='{\"offers\":true}' WHERE id=?").run(uid);
  const before = D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(uid).c;
  require('../quotes').toClient(D.getRow('offers', oc), { title: 'عرض سعر جديد', body: 'x', tag: 'quote-x' });
  await new Promise((r) => setTimeout(r, 400));
  const qn = D.db.prepare('SELECT url FROM notifications WHERE user_id=? ORDER BY id DESC').get(uid);
  ok(D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(uid).c === before + 1 && qn.url === '/client/#/order/' + oc, 'إشعار عرض السعر بيفتح الطلب', qn);
});
