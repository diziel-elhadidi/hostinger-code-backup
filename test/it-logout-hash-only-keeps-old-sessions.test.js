'use strict';
// LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS — الخروج بيمسح الجلسة بالتوكن الخام بس،
// ولو الجلسة متخزنة بهاش (جلسات قديمة/جديدة) صف الجلسة بيفضل شغال بعد الخروج.
// السلوك المقاس: بعد POST /api/logout نفس الكوكي مابيشتغلش، وصف الجلسة مش موجود.
const H = require('./_evharness').boot('itlogout');

(async () => {
  const uid = H.user('qa-it-logout', 'admin');
  const ck = H.sess(uid);
  const tok = String(ck).replace(/^sid=/, '');
  const _fs = H.db.prepare('SELECT count(*) c FROM sessions WHERE token=?').get(tok).c;
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · الفيكستشر: صف الجلسة موجود قبل القياس', _fs === 1, 'rows=' + _fs);
  const before = await H.call('GET', '/api/notifications', { cookie: ck });
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · الجلسة شغالة قبل الخروج', before.status === 200, 'status=' + before.status);
  const out = await H.call('POST', '/api/logout', { cookie: ck, body: {} });
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · طلب الخروج نجح', out.status === 200, 'status=' + out.status);
  const after = await H.call('GET', '/api/notifications', { cookie: ck });
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · نفس الكوكي مابيشتغلش بعد الخروج', after.status === 401, 'status=' + after.status);
  let rows = -1;
  try { rows = H.db.prepare('SELECT count(*) c FROM sessions WHERE token=?').get(tok).c; } catch (e) { rows = -1; }
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · صف الجلسة اتمسح من الجدول', rows === 0, 'rows=' + rows);
  H.done();
})().catch((e) => { console.log('✗ CRASH ' + (e && e.stack || e)); process.exit(1); });
