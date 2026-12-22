'use strict';
// test/m17-session-hash.test.js — M17 (٢٢ ديسمبر ٢٠٢٦): الجلسات بتتخزن هاش مش خام.
//  • الدخول بيكتب صف sessions بالهاش، والتوكن الخام مش موجود في الجدول (قراءة app.db مش اختطاف).
//  • القيمة المخزنة (هاش) مش بتشتغل كوكي لو حد قراها من الداتابيز.
//  • الصفوف القديمة الخام لسه شغالة ومن غير ترحيل — محدش بيتطرد، والجلسة مابتتكسرش على الطلب التاني.
const H = require('./_evharness').boot('m17');
const AT = require('../authtok');

const raw = (ck) => String(ck || '').split(';')[0].split('=').slice(1).join('=');
const rowOf = (tok) => H.db.prepare('SELECT token FROM sessions WHERE token=?').get(tok);

(async () => {
  const u = H.user('qa-m17', 'operations', { email_verified: 1 });

  // ١) الدخول
  const lg = await H.call('POST', '/api/login', { body: { username: 'qa-m17', password: 'pw-qa-m17' } });
  H.ok('الدخول نجح', lg.status === 200, 'status ' + lg.status + ' ' + String(lg.body).slice(0, 160));
  const ck = String(lg.headers['Set-Cookie'] || lg.headers['set-cookie'] || '');
  const tok = raw(ck);
  H.ok('الكوكي راجع بتوكن', /^sid=[0-9a-f]{64}/.test(ck), ck.slice(0, 60));

  // ٢) المخزّن هاش، والخام مش في الجدول
  const stored = H.db.prepare('SELECT token FROM sessions WHERE user_id=?').all(u).map((r) => r.token);
  H.ok('الصف متخزن هاش', stored.length === 1 && /^h:[0-9a-f]{64}$/.test(stored[0]), JSON.stringify(stored).slice(0, 120));
  H.ok('التوكن الخام مش مكتوب في الداتابيز', !stored.includes(tok), 'stored=' + String(stored[0]).slice(0, 20));

  // ٣) الجلسة شغالة بالخام (الكوكي اللي في المتصفح)
  const a1 = await H.call('GET', '/api/screens', { cookie: 'sid=' + tok });
  H.ok('الكوكي الخام بيفتح الجلسة', a1.status === 200, 'status ' + a1.status);
  const a2 = await H.call('GET', '/api/screens', { cookie: 'sid=' + tok });
  H.ok('ونفس الكوكي شغال تاني (مفيش طرد)', a2.status === 200, 'status ' + a2.status);

  // ٤) القيمة المخزنة مش كوكي
  const a3 = await H.call('GET', '/api/screens', { cookie: 'sid=' + stored[0] });
  H.ok('الهاش المخزن مش بيتقبل كوكي', a3.status !== 200, 'status ' + a3.status);

  // ٥) صف قديم خام (زي جلسات برود الحالية) — شغال ومن غير ترحيل
  const u2 = H.user('qa-m17-old', 'operations', { email_verified: 1 });
  const oldCk = H.sess(u2);
  const oldTok = raw(oldCk);
  const b1 = await H.call('GET', '/api/screens', { cookie: oldCk });
  const b2 = await H.call('GET', '/api/screens', { cookie: oldCk });
  H.ok('صف قديم خام بيفتح', b1.status === 200, 'status ' + b1.status);
  H.ok('وبيفضل شغال بعد أول استخدام (مفيش كسر جلسة)', b2.status === 200, 'status ' + b2.status);
  H.ok('والصف القديم مالمسناهوش', !!rowOf(oldTok), 'الصف اتحوّل أو اتشال');

  // ٦) توكن الوصول (sessions) بقى هاش هو كمان
  const at = AT.accessToken(u, 'dev-m17');
  const atRow = H.db.prepare('SELECT token FROM sessions WHERE user_id=? AND token<>?').all(u, stored[0]).map((r) => r.token);
  H.ok('توكن الوصول متخزن هاش', atRow.length === 1 && /^h:[0-9a-f]{64}$/.test(atRow[0]), JSON.stringify(atRow).slice(0, 120));
  const c1 = await H.call('GET', '/api/screens', { cookie: 'sid=' + at.token });
  H.ok('توكن الوصول لسه بيفتح', c1.status === 200, 'status ' + c1.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
