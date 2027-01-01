'use strict';
// IS-TEST-SESSION-SURVIVES — 5b9e79652 (٣١ ديسمبر) شال withTest من حوالين sessUser، فصف is_test
// بيختفي من فلتر العلامات وكل حساب تيست بياخد 401 بعد أول طلب. التيست ده يمنع الرجوع.
const DIR = require('./_drill').mk('istest-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('istest');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

(async () => {
  const uid = H.user('qa.session', 'operations', { is_test: 1 });
  // H.user مش بيعرف is_test — بنحطه صريح (جوه withTest عشان فلتر العلامات مايخفيهوش)
  const _mark = () => { H.D.db.prepare('UPDATE users SET is_test=1 WHERE id=?').run(uid); return H.D.db.prepare('SELECT is_test FROM users WHERE id=?').get(uid); };
  const row = (typeof H.D.withTest === 'function' ? H.D.withTest(_mark) : _mark());
  ok(row && Number(row.is_test) === 1, 'IS-TEST-SESSION-SURVIVES: المستخدم متسجل is_test=1', JSON.stringify(row));
  const ck = H.sess(uid);
  let last = null;
  for (let i = 1; i <= 3; i++) {
    const r = await H.call('GET', '/api/meta', { cookie: ck });
    last = r;
    ok(r.status === 200, 'IS-TEST-SESSION-SURVIVES: حساب is_test — الطلب ' + i + ' بيرجع ٢٠٠ (مش 401)', r.status + ' ' + String(r.body).slice(0, 120));
  }
  const uid2 = H.user('normal.session', 'operations', {});
  const ck2 = H.sess(uid2);
  const r2 = await H.call('GET', '/api/meta', { cookie: ck2 });
  ok(r2.status === 200, 'IS-TEST-SESSION-SURVIVES: [ضابط] الحساب العادي لسه شغال', r2.status);
  const r3 = await H.call('GET', '/api/meta', { cookie: 'sid=bogus-token' });
  ok(r3.status === 401, 'IS-TEST-SESSION-SURVIVES: [ضابط سالب] توكن غلط لسه ٤٠١', r3.status);
  // ---- ضوابط سالبة إضافية (أمر main ١ يناير ٢٠٢٧) ----
  const wt = (fn) => (typeof H.D.withTest === 'function' ? H.D.withTest(fn) : fn());

  // (أ) is_test + active=0 ⇒ مرفوض
  const uOff = H.user('qa.off', 'operations', {});
  wt(() => H.D.db.prepare('UPDATE users SET is_test=1, active=0 WHERE id=?').run(uOff));
  const ckOff = H.sess(uOff);
  const rOff = await H.call('GET', '/api/meta', { cookie: ckOff });
  ok(rOff.status === 401, 'IS-TEST-SESSION-SURVIVES: [ضابط سالب] is_test + active=0 ⇒ ٤٠١ (فلتر التيست مش بيفتحه)', rOff.status + ' ' + String(rOff.body).slice(0, 100));

  // (ب) حساب نشط، الجلسة قايمة، وبعدها يتعطّل ⇒ ٤٠١
  const uA = H.user('qa.active', 'operations', {});
  const ckA = H.sess(uA);
  const rA1 = await H.call('GET', '/api/meta', { cookie: ckA });
  ok(rA1.status === 200, 'IS-TEST-SESSION-SURVIVES: [ضابط] حساب نشط ⇒ ٢٠٠ قبل التعطيل', rA1.status);
  wt(() => H.D.db.prepare('UPDATE users SET active=0 WHERE id=?').run(uA));
  const rA2 = await H.call('GET', '/api/meta', { cookie: ckA });
  ok(rA2.status === 401, 'IS-TEST-SESSION-SURVIVES: [ضابط سالب] active=0 بعد الجلسة ⇒ ٤٠١', rA2.status + ' ' + String(rA2.body).slice(0, 100));

  // (ج) توكن منتهي ⇒ ٤٠١
  const tok = 'ev-expired-' + Math.random().toString(36).slice(2);
  H.ins('sessions', { token: tok, user_id: uid, expires: Date.now() - 60000 });
  const rExp = await H.call('GET', '/api/meta', { cookie: 'sid=' + tok });
  ok(rExp.status === 401, 'IS-TEST-SESSION-SURVIVES: [ضابط سالب] توكن منتهي ⇒ ٤٠١', rExp.status + ' ' + String(rExp.body).slice(0, 100));

  try { H.done(); } catch (e) {}
  console.log('\n' + n + ' ✓ / ' + bad + ' ✗');
  process.exit(bad ? 1 : 0);
})();
