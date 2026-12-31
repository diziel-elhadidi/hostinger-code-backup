'use strict';
// test/EMAIL-VERIFY-GATE.named.test.cjs — المنع المشروط للحساب غير المتحقق (قرار محمد)
//   الدخول مسموح · أول عملية (طلب) مقفولة لحد تأكيد البريد · برسالة واضحة وزرار «أرسل كود التحقق».
//   التيست بيسجّل عميل بإيميل غير متحقق ويبعت طلب فعلًا على السيرفر.
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('emailgate');
const D = require('../db');
const OB = require('../onboard');

(async () => {
  const P = 'CL-EVG';
  H.ins('parties', { code: P, name: 'عميل إيميل', type: 'عميل', status: 'نشط', approval: 'معتمد', phone: '01000000666', client_class: 'شركة' });
  const uid = H.user('clevg', 'portal', { party: P });
  D.db.prepare("UPDATE users SET email='clevg@example.test', email_verified=0 WHERE id=?").run(uid);

  H.ok('EMAIL-VERIFY · الحارس شايف الحساب محتاج تأكيد', OB.needsEmailVerify({ id: uid, role: 'portal' }) === true);

  const r = await H.call('POST', '/api/portal/requests', { cookie: H.sess(uid), body: { from_place: 'القاهرة', to_place: 'الجيزة', tons: 5, cargo: 'بضاعة' } });
  const msg = String((r.json && (r.json.error || r.json.message)) || r.body || '');
  H.ok('EMAIL-VERIFY · أول طلب مرفوض بـ٤٠٠', r.status === 400, r.status);
  H.ok('EMAIL-VERIFY · الرسالة بتقول إنه محتاج تأكيد البريد', /تأكيد بريدك/.test(msg), msg.slice(0, 140));
  H.ok('EMAIL-VERIFY · الرسالة بتقول له يعمل إيه', /أرسل كود التحقق/.test(msg), msg.slice(0, 140));

  // بعد التحقق: الحارس بيقفل
  D.db.prepare("UPDATE users SET email_verified=1 WHERE id=?").run(uid);
  H.ok('EMAIL-VERIFY · بعد التأكيد الحارس بيقفل', OB.needsEmailVerify({ id: uid, role: 'portal' }) === false);

  // حساب مالوش إيميل خالص مش داخل القاعدة دي (بيتحكم فيه needsApprovalBeforeOrder)
  D.db.prepare("UPDATE users SET email='', email_verified=0 WHERE id=?").run(uid);
  H.ok('EMAIL-VERIFY · حساب بلا إيميل مش داخل القاعدة دي', OB.needsEmailVerify({ id: uid, role: 'portal' }) === false);

  // الواجهة: شريط + زرار + دالة التأكيد
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('EMAIL-VERIFY · فيه شريط في الرئيسية', /dz-email-verify/.test(app));
  H.ok('EMAIL-VERIFY · فيه زرار «أرسل كود التحقق»', /أرسل كود التحقق/.test(app) && /onclick: \(\) => verifyMyEmail\(\)/.test(app));
  H.ok('EMAIL-VERIFY · دالة التأكيد بتستخدم auth/otp الموجود', /async function verifyMyEmail\(\)/.test(app) && /api\('auth\/otp\/verify'/.test(app));
  H.ok('EMAIL-VERIFY · السيرفر بيعلم email_verified بعد كود صحيح', /UPDATE users SET email_verified=1 WHERE id=\?/.test(fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8')));

  H.done();
})();
