'use strict';
// test/twofa-recovery-hardening.test.js — إغلاق ثقب الأكواد الاحتياطية (٢٢ ديسمبر ٢٠٢٦، أمر main):
//  • الأكواد الاحتياطية القديمة (sha256 بدون ملح في users.totp_recovery) ما بقتش تتقبل من check2fa
//    (كانت بتتخطى القفل تمامًا لأنها بتتفحص قبل recovery.verify).
//  • كل الأكواد الاحتياطية بتتفحص في recovery.verify: scrypt + ملح + timingSafeEqual + قفل واحد (٣ محاولات/١٥ دقيقة).
//  • الكود القديم يشتغل مرة واحدة بس، وبعدها يتشال من الصف نهائيًا.
//  • التوليد الجديد كله scrypt، وusers.totp_recovery بيفضل فاضي.
// التشغيل: node test/twofa-recovery-hardening.test.js
const H = require('./_evharness').boot('2farec');
const T = require('../totp');
const RC = require('../recovery');
const EX = require('../extras');
const crypto = require('node:crypto');

const mkUser = (name) => H.user(name, 'operations', { totp_enabled: 1, totp_secret: T.newSecret() });
const rowOf = (id) => H.db.prepare('SELECT * FROM users WHERE id=?').get(id);

(async () => {
  // ١) TOTP الحالي لسه بيعدي من check2fa
  const u1 = mkUser('qa-totp');
  const code = T.hotp(rowOf(u1).totp_secret, T.stepNow());
  H.ok('TOTP الحالي بيعدي من check2fa', EX.check2fa(rowOf(u1), code) === true);

  // ٢) كود قديم (sha256 بدون ملح) — check2fa ما بقاش بيقبله
  const u2 = mkUser('qa-legacy');
  const legacyCode = 'ABCDE-23456';
  const legacyHash = crypto.createHash('sha256').update(legacyCode.replace(/[\s-]/g, '').toUpperCase()).digest('hex');
  H.db.prepare('UPDATE users SET totp_recovery=? WHERE id=?').run(JSON.stringify([legacyHash]), u2);
  H.ok('check2fa ما بقاش بيقبل الأكواد القديمة', EX.check2fa(rowOf(u2), legacyCode) === false);

  // ٣) نفس الكود القديم بيعدي من recovery.verify مرة واحدة بس، وبعدها يتشال
  const v1 = RC.verify(u2, legacyCode, '9.9.9.9');
  H.ok('الكود القديم بيعدي من recovery.verify (مرة واحدة)', v1.ok === true && v1.legacy === true, JSON.stringify(v1));
  H.ok('بعد الاستخدام: الصف اتفضّى', (rowOf(u2).totp_recovery == null || JSON.parse(rowOf(u2).totp_recovery || '[]').length === 0), String(rowOf(u2).totp_recovery));
  const v2 = RC.verify(u2, legacyCode, '9.9.9.9');
  H.ok('نفس الكود القديم مرفوض في المرة التانية', v2.ok === false, JSON.stringify(v2));

  // ٤) القفل: ٣ أخطاء = قفل ١٥ دقيقة، والكود الصح بعدها مرفوض برضه (عدّاد واحد)
  const u3 = mkUser('qa-lock');
  const good = RC.generate(u3, '9.9.9.9')[0];
  let last = null;
  for (let i = 0; i < 3; i++) last = RC.verify(u3, 'ZZZZZ-ZZZZZ', '9.9.9.9');
  H.ok('٣ محاولات غلط = قفل', last && last.locked === true, JSON.stringify(last));
  const afterLock = RC.verify(u3, good, '9.9.9.9');
  H.ok('بعد القفل: الكود الصح مرفوض', afterLock.ok === false && afterLock.locked === true, JSON.stringify(afterLock));
  const st = RC.status(u3);
  H.ok('حالة الاسترجاع بتوري القفل', !!st.locked_until && st.fails === 0, JSON.stringify(st));

  // ٥) التوليد الجديد: ١٠ أكواد بالشكل القديم للعميل، scrypt في القاعدة، وtotp_recovery فاضي
  const u4 = mkUser('qa-gen');
  const codes = RC.generate(u4, '9.9.9.9');
  H.ok('التوليد بيرجّع ١٠ أكواد', Array.isArray(codes) && codes.length === 10, JSON.stringify(codes && codes.length));
  H.ok('شكل الكود زي القديم (٥-٥)', codes.every((c) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(c)), String(codes[0]));
  H.ok('users.totp_recovery فاضي بعد التوليد', rowOf(u4).totp_recovery == null, String(rowOf(u4).totp_recovery));
  const okUse = RC.verify(u4, codes[3], '9.9.9.9');
  H.ok('كود من المجموعة الجديدة بيعدي', okUse.ok === true && !okUse.legacy, JSON.stringify(okUse));
  const reuse = RC.verify(u4, codes[3], '9.9.9.9');
  H.ok('نفس الكود الجديد مرفوض في المرة التانية', reuse.ok === false, JSON.stringify(reuse));

  // ٦) انتهاء صلاحية الأكواد القديمة: ٩٠ يوم من أول تشغيل للإصدار، وبعدها مرفوضة
  const dl = RC.legacyDeadline();
  H.ok('تاريخ انتهاء القديم متسجل', !!dl && Date.parse(dl) > Date.now(), String(dl));
  H.ok('الحالة بتوري تاريخ الانتهاء', RC.status(u4).legacy_deadline === dl, JSON.stringify(RC.status(u4).legacy_deadline));
  const u5 = mkUser('qa-legacy-expired');
  const oldCode = 'QWERT-34567';
  const oldHash = crypto.createHash('sha256').update(oldCode.replace(/[\s-]/g, '').toUpperCase()).digest('hex');
  H.db.prepare('UPDATE users SET totp_recovery=? WHERE id=?').run(JSON.stringify([oldHash]), u5);
  H.D.setSetting('recovery_legacy_deadline', '2020-01-01T00:00:00.000Z');
  const exp = RC.verify(u5, oldCode, '9.9.9.9');
  H.ok('بعد انتهاء المدة: الكود القديم مرفوض', exp.ok === false, JSON.stringify(exp));
  H.ok('الحالة بتقول إن القديم منتهي', RC.status(u5).legacy_expired === true);

  H.done();
})().catch((e) => { console.log('FAIL crash: ' + (e && e.stack || e)); process.exit(1); });
