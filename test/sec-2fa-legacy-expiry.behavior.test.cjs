'use strict';
// ============================================================================
// SEC-2FA-LEGACY-EXPIRY — أكواد الطوارئ القديمة بتنتهي بعد ٩٠ يوم
//   العيب: الأكواد القديمة (sha256 بدون ملح في users.totp_recovery) كانت مقبولة للأبد.
//   الإصلاح: تاريخ انتهاء واحد في الإعدادات (settings.recovery_legacy_deadline)،
//   وبعده القديم مرفوض ويتطلب توليد جديد.
//   الإصلاح: e88f2372 · الأب: e88f2372^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('legacy2fa-');
const crypto = require('node:crypto');
const D = require('./_drill') && require('../db');
const R = require('../recovery');
let pass = 0, fail = 0;
const CODE = 'SEC-2FA-LEGACY-EXPIRY';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const CODE_TXT = '1234567890';
const hash = crypto.createHash('sha256').update(CODE_TXT).digest('hex');
const mkUser = () => {
  D.db.prepare("INSERT INTO users (username, name, role, active, totp_recovery) VALUES (?,?,?,?,?)").run('qa-2fa', 'مستخدم ٢FA', 'admin', 1, JSON.stringify([hash]));
  return D.db.prepare("SELECT id FROM users WHERE username='qa-2fa'").get().id;
};
try {
  // ١) بعد ما التاريخ يعدّي: الكود القديم مرفوض
  let uid = mkUser();
  D.setSetting('recovery_legacy_deadline', new Date(Date.now() - 864e5).toISOString());
  const r1 = R.verify(uid, CODE_TXT, '127.0.0.1');
  ok('الكود القديم بعد انتهاء المدة مرفوض', r1 && r1.ok === false, r1);
  ok('والكود لسه مكانه (مااتحرقش)', R.legacyCount(uid) === 1, R.legacyCount(uid));
  // ٢) قبل الانتهاء: الكود شغال ويتشال بعد الاستخدام
  D.db.prepare("UPDATE users SET totp_recovery=? WHERE id=?").run(JSON.stringify([hash]), uid);
  D.setSetting('recovery_legacy_deadline', new Date(Date.now() + 30 * 864e5).toISOString());
  D.db.prepare("DELETE FROM user_recovery_codes WHERE user_id=?").run(uid);
  const r2 = R.verify(uid, CODE_TXT, '127.0.0.1');
  ok('قبل الانتهاء الكود القديم بيقبل', r2 && r2.ok === true, r2);
  ok('وبيتشال بعد أول استخدام', R.legacyCount(uid) === 0, R.legacyCount(uid));
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
