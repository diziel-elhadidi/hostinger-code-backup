'use strict';
// SHEET-ITEMS-039 — بند: «تعليم مستخدم is_test=1 بيمنع دخوله على برود. الحارس في server.js (~٢٢٣٧–٢٢٤٣)
// بيرد ٤٠١ برسالة «اسم المستخدم أو كلمة المرور غير صحيحة» وبيسجل login_blocked_test».
// المطلوب: حساب معلَّم تجريبي مايدخلش، والمنع يتسجل في التدقيق.
const N = require('./_named')('SHEET-ITEMS-039');
const H = require('./_evharness').boot('item039');
(async () => {
  const name = 'qa-testflag';
  const id = H.user(name, 'admin');
  const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  try { raw.prepare('UPDATE users SET is_test=1 WHERE id=?').run(id); } finally { raw.close(); }
  const r = await H.call('POST', '/api/login', { body: { username: name, password: 'pw-' + name } });
  N.ok(r.status === 401, 'حساب معلَّم is_test=1 مايدخلش (٤٠١)', String(r.status) + ' ' + String(r.body || '').slice(0, 120));
  const aud = H.D.db.prepare("SELECT action, COUNT(*) n FROM audit WHERE action IN ('login_blocked_test','login_fail') GROUP BY action").all() || [];
  const total = aud.reduce((a, r) => a + Number(r.n || 0), 0);
  N.ok(total > 0, 'محاولة الدخول اتسجلت في التدقيق', JSON.stringify(aud));
  N.ok(aud.some((r) => r.action === 'login_blocked_test'), 'التسجيل باسم المنع التجريبي (login_blocked_test) زي وصف البند', JSON.stringify(aud));
  N.done();
})();
