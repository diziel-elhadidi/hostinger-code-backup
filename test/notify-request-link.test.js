'use strict';
// رابط إشعار الطلب فيه كود الطلب (تطبيق العميل بيفتح الطلب منه).
require('./_portal1217')(async ({ D, ok, party, uid }) => {
  // ---- رابط إشعار الطلب ----
  const code = D.insert('offers', { client: party, from_place: 'أ', to_place: 'ب', status: 'جديد', source: 'تطبيق', date: D.now().slice(0, 10) }, 'test');
  const oc = typeof code === 'string' ? code : code.code;
  D.update('offers', oc, { approval: 'معتمد' }, 'test');
  D.update('offers', oc, { status: 'ملغي' }, 'test');
  await new Promise((r) => setTimeout(r, 400));
  const notes = D.db.prepare("SELECT url, tag FROM notifications WHERE user_id=? AND tag LIKE 'req-%'").all(uid);
  ok(notes.length >= 3, 'إشعارات الطلب اتعملت (وصل/اتوافق/اتلغى)', notes);
  ok(notes.every((n) => n.url === '/client/#/requests/' + oc), 'كل رابط فيه كود الطلب', notes);
});
