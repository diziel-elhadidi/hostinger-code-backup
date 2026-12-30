'use strict';
// test/uj-ops-01-staff-login.test.cjs — بند UJ-OPS-01 «الدخول» (مكتب التشغيل).
// المطلوب: دخول الموظف باسم المستخدم/الموبايل وكلمة المرور، ثم كود تحقق بخطوتين إجباري بعد مهلة،
// والجهاز الموثوق يتخطى الكود.
const H = require('./_ujops');
const { D } = H.boot('ops001');
const t = H.harness();
const OTP = require('../otp');
const TW = require('../twofa');

const pw = D.hashPw('pw-ops');
const id = D.db.prepare('INSERT INTO users(username,name,role,active,salt,hash,email) VALUES(?,?,?,1,?,?,?)').run('ops1', 'موظف تشغيل', 'operations', pw.salt, pw.hash, 'ops1@diziel-staff.com').lastInsertRowid;

t.ok(OTP.staffRole('operations') === true && OTP.staffRole('driver') === false, 'التحقق بخطوتين للموظفين (السواق والبوابة بره الحساب)');
D.setSetting('twofa_grace_days', 7);
t.ok(OTP.graceDays() === 7 && TW.graceDays() === 7, 'المهلة بتتقرا من الإعدادات (٧ أيام) ومن مصدر واحد', String(OTP.graceDays()));
t.ok(TW.classOf('operations') === 'mandatory', 'دور الموظف إجباري عليه التحقق', String(TW.classOf('operations')));
t.ok(OTP.enforced(id) === false, 'قبل الميعاد: الدخول شغال بالباسورد', String(OTP.enforced(id)));
D.setSetting('twofa_deadline', '2026-12-01');
D.setSetting('require_2fa', true);
t.ok(OTP.enforced(id) === true, 'بعد الميعاد ومن غير تطبيق توثيق: الكود إجباري', String(OTP.enforced(id)));
D.db.prepare('UPDATE users SET totp_enabled=1 WHERE id=?').run(id);
t.ok(OTP.enforced(id) === false, 'اللي فعّل تطبيق التوثيق مش محتاج فرض', String(OTP.enforced(id)));
D.db.prepare('UPDATE users SET totp_enabled=0 WHERE id=?').run(id);

const u2 = D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
const cookie = OTP.trustIssue(u2, false);
const tok = String(cookie).split('dtd=')[1].split(';')[0];
t.ok(OTP.trustOk(u2, tok) === true, 'الجهاز الموثوق بيعدي من غير كود');
t.ok(OTP.trustOk(u2, 'x'.repeat(64)) === false, 'توكن غلط مرفوض');
D.db.prepare('UPDATE users SET hash=? WHERE id=?').run('changed-hash', id);
const u3 = D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
t.ok(OTP.trustOk(u3, tok) === false, 'تغيير كلمة السر بيبطّل ثقة الجهاز');
t.done();
