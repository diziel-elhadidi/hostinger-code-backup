'use strict';
// UJ-SC-08 (بند ٤٢) — قفل الحساب عند محاولات فاشلة.
// الحكم: القفل بيقع على الحساب بعد ٥ فشل في ١٥ دقيقة، المالك وحساب الخدمة مستثنيين،
// والجهاز المعتمد بيعدّي، والقفل بيتسجل في التدقيق — والكود مربوط في مسار الدخول.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const CODE = process.env.DZ_CODE || path.join(__dirname, '..');
const LL = require(path.join(CODE, 'loginlock.js'));
const SRV = require('node:fs').readFileSync(path.join(CODE, 'server.js'), 'utf8');
let pass = 0, fail = 0;
const chk = (n, c, x) => { if (c) { pass++; console.log('OK   ' + n); } else { fail++; console.log('FAIL ' + n + '  ' + (x || '')); } };
const aud = [];
function mkD() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, is_super INTEGER DEFAULT 0)');
  db.prepare('INSERT INTO users(id,username,is_super) VALUES(3,?,0)').run('elhadidi');       // المالك
  db.prepare('INSERT INTO users(id,username,is_super) VALUES(346,?,0)').run('svc-ai-staff');  // حساب خدمة
  db.prepare('INSERT INTO users(id,username,is_super) VALUES(7,?,0)').run('normal.user');
  return { db, audit: (...a) => { aud.push(a); } };
}
const T0 = Date.now();

// ١) حساب عادي: ٥ فشل = قفل ١٥ دقيقة
{ const D = mkD(); let r;
  for (let i = 0; i < LL.ACC_MAX; i++) r = LL.noteFailAccount(D, 'u7', '9.9.9.9', T0 + i * 1000);
  const b = LL.passwordBlocked(D, 'u7', '9.9.9.9', {});
  chk('1. ٥ فشل على نفس الحساب = قفل', b.blocked === true && b.reason === 'account_lock', JSON.stringify(b));
  chk('2. مدة القفل ١٥ دقيقة', b.seconds > 0 && b.seconds <= LL.ACC_LOCK_MS / 1000 + 5, 'seconds=' + b.seconds);
  chk('3. القفل بيرجّع إنذار للنداء اللي فوقه', r && r.alert === true, JSON.stringify(r));
  chk('4. القفل بيتكتب في التدقيق', LL.auditLock(D, 'u7', '9.9.9.9', r || {}, {}).indexOf('ALERT_ACCOUNT_LOCK') === 0);
}
// ٢) القفل بيقع بغض النظر عن IP متغير
{ const D = mkD();
  for (let i = 0; i < LL.ACC_MAX; i++) LL.noteFailAccount(D, 'u7', '10.0.0.' + i, T0 + i * 1000);
  chk('5. ٥ فشل من ٥ IPs مختلفة = قفل الحساب', LL.passwordBlocked(D, 'u7', '10.0.0.99', {}).reason === 'account_lock');
}
// ٣) المالك مستثنى
{ const D = mkD();
  for (let i = 0; i < 20; i++) LL.noteFailAccount(D, 'u3', '1.1.1.1', T0 + i * 1000);
  chk('6. المالك مش بيتقفل', LL.passwordBlocked(D, 'u3', '1.1.1.1', {}).reason === 'owner_exempt');
}
// ٤) حساب الخدمة مستثنى
{ const D = mkD();
  for (let i = 0; i < 20; i++) LL.noteFailAccount(D, 'u346', '1.1.1.1', T0 + i * 1000);
  chk('7. حساب الخدمة مش بيتقفل', LL.passwordBlocked(D, 'u346', '1.1.1.1', { method: 'service_token' }).reason === 'service_exempt');
}
// ٥) الجهاز المعتمد بيعدّي
{ const D = mkD();
  for (let i = 0; i < 20; i++) LL.noteFailAccount(D, 'u7', '1.1.1.1', T0 + i * 1000);
  chk('8. الجهاز المعتمد بيعدّي القفل', LL.passwordBlocked(D, 'u7', '1.1.1.1', { approvedDevice: true }).blocked === false);
}
// ٦) نجاح بيرجّع العدّاد
{ const D = mkD();
  for (let i = 0; i < 3; i++) LL.noteFailAccount(D, 'u7', '2.2.2.2', T0 + i * 1000);
  LL.resetAccount(D, 'u7', T0 + 5000);
  chk('9. الدخول الناجح بيصفّر العدّاد', LL.passwordBlocked(D, 'u7', '2.2.2.2', {}).blocked === false);
}
// ٧) الربط في مسار الدخول
chk('10. server.js بتحمّل loginlock', /require\('\.\/loginlock'\)/.test(SRV));
chk('11. مسار الدخول بيسأل passwordBlocked', /passwordBlocked\(/.test(SRV));
chk('12. الفشل بيتسجل noteFailAccount', /noteFailAccount\(/.test(SRV));
chk('13. القفل بيتسجل في التدقيق login_lock_account', /login_lock_account/.test(require('node:fs').readFileSync(path.join(CODE, 'loginlock.js'), 'utf8')));

console.log('\nRESULT ' + (fail ? 'NO' : 'YES') + ' pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
