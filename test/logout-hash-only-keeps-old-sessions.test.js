'use strict';
// LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS — الخروج لازم يمسح صف الجلسة بالتوكن الخام **وبالهاش**.
// الجلسات الجديدة متخزنة هاش (db.js: th) والقديمة (قبل 6b4d42c0) متخزنة خام.
// المسح بالهاش لوحده بيسيب الصف الخام شغال ⇒ الجلسة تفضل مفتوحة بعد الخروج.
const H = require('./_evharness').boot('logouthash');
const crypto = require('node:crypto');
const raw = (ck) => String(ck || '').split(';')[0].split('=').slice(1).join('=');
const hOf = (t) => 'h:' + crypto.createHash('sha256').update(String(t)).digest('hex');

(async () => {
  // ١) جلسة جديدة متخزنة هاش — الخروج يمسحها
  H.user('qa-lh', 'operations', {});
  const lg = await H.call('POST', '/api/login', { body: { username: 'qa-lh', password: 'pw-qa-lh' } });
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · الدخول عمل جلسة', lg.status === 200, 'status ' + lg.status);
  const tok = raw(String(lg.headers['set-cookie'] || lg.headers['Set-Cookie'] || ''));
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · الصف متخزن هاش', !!H.db.prepare('SELECT token FROM sessions WHERE token=?').get(hOf(tok)), 'مفيش صف هاش للتوكن');
  const lo = await H.call('POST', '/api/logout', { cookie: 'sid=' + tok });
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · الخروج رد ٢٠٠', lo.status === 200, 'status ' + lo.status);
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · صف الجلسة الهاش اتشال', !H.db.prepare('SELECT token FROM sessions WHERE token=?').get(hOf(tok)), 'الصف لسه موجود');
  const after = await H.call('GET', '/api/screens', { cookie: 'sid=' + tok });
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · التوكن الهاش ما بقاش يفتح', after.status !== 200, 'status ' + after.status);

  // ٢) صف قديم خام (زي جلسات برود) — ده اللي كان بيفضل شغال بعد الخروج
  const u2 = H.user('qa-lh-old', 'operations', {});
  const ck2 = H.sess(u2); const tok2 = raw(ck2);
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · صف خام قديم موجود', !!H.db.prepare('SELECT token FROM sessions WHERE token=?').get(tok2), 'مفيش صف خام');
  const lo2 = await H.call('POST', '/api/logout', { cookie: ck2 });
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · الخروج على صف خام رد ٢٠٠', lo2.status === 200, 'status ' + lo2.status);
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · الصف الخام اتشال (مش بيفضل شغال بعد الخروج)', !H.db.prepare('SELECT token FROM sessions WHERE token=?').get(tok2), 'الصف الخام لسه موجود');
  const after2 = await H.call('GET', '/api/screens', { cookie: ck2 });
  H.ok('LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS · الجلسة الخام ما بقتش تفتح', after2.status !== 200, 'status ' + after2.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
