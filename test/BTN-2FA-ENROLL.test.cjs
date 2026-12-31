// BTN-2FA-SETUP-404 — شاشة تفعيل التحقق بخطوتين كانت بتنادي 2fa/setup و2fa/enable (مسارات مش موجودة).
// الفحص بيمشي على السيرفر الحقيقي: تفعيل كامل (سر ⇒ كود TOTP حقيقي ⇒ تفعيل ⇒ أكواد استرجاع)
// + رفض الكود الغلط + رفض التفعيل مرتين + إن كلمة المرور مطلوبة للبدء.
const H = require('./_evharness').boot('twofaenroll');
const assert = require('assert');
const TOTP = require('../totp');
(async () => {
  const uid = H.user('tf_staff', 'operations');
  const ck = H.sess(uid);
  const PW = 'pw-tf_staff';

  // ١) بدون كلمة مرور صح ⇒ مرفوض
  let r = await H.call('POST', '/api/twofa/setup', { cookie: ck, body: { password: 'wrong' } });
  assert.strictEqual(r.status, 400, 'باسورد غلط ⇒ ٤٠٠ — الفعلي ' + r.status);

  // ٢) البداية: سر + uri
  r = await H.call('POST', '/api/twofa/setup', { cookie: ck, body: { password: PW } });
  assert.strictEqual(r.status, 200, 'البداية بتنجح — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 140));
  const s = JSON.parse(r.body) || {};
  assert.ok(/^[A-Z2-7]{20,}$/.test(String(s.secret || '')), 'سر base32 صالح — ' + s.secret);
  assert.ok(/^otpauth:\/\/totp\//.test(String(s.uri || '')), 'uri بصيغة otpauth للتطبيقات — ' + String(s.uri).slice(0, 60));

  // ٣) كود غلط ⇒ مرفوض ومايتفعّلش
  r = await H.call('POST', '/api/twofa/enable', { cookie: ck, body: { code: '000000' } });
  assert.strictEqual(r.status, 400, 'كود غلط ⇒ ٤٠٠ — الفعلي ' + r.status);
  assert.strictEqual(+H.D.db.prepare('SELECT totp_enabled e FROM users WHERE id=?').get(uid).e, 0, 'الحساب لسه مش مفعّل بعد كود غلط');

  // ٤) الكود الصح (محسوب بنفس المحرك) ⇒ تفعيل + أكواد استرجاع
  const good = TOTP.hotp(s.secret, TOTP.stepNow());
  r = await H.call('POST', '/api/twofa/enable', { cookie: ck, body: { code: good } });
  assert.strictEqual(r.status, 200, 'الكود الصح بيفعّل — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 140));
  const e = JSON.parse(r.body) || {};
  assert.strictEqual(+H.D.db.prepare('SELECT totp_enabled e FROM users WHERE id=?').get(uid).e, 1, 'الحساب بقى مفعّل');
  assert.ok(Array.isArray(e.recovery) && e.recovery.length === 10, '١٠ أكواد استرجاع — ' + (e.recovery || []).length);
  const stored = JSON.parse(H.D.db.prepare('SELECT totp_recovery r FROM users WHERE id=?').get(uid).r || '[]');
  assert.ok(stored.length === 10 && !stored.includes(e.recovery[0]), 'الأكواد متخزنة مُجزّأة مش نص صريح');

  // ٥) التفعيل التاني مرفوض
  r = await H.call('POST', '/api/twofa/enable', { cookie: ck, body: { code: good } });
  assert.strictEqual(r.status, 400, 'تفعيل تاني ⇒ ٤٠٠ — الفعلي ' + r.status);

  // ٦) الحالة بتقرا مفعّل
  r = await H.call('GET', '/api/twofa/me', { cookie: ck });
  assert.strictEqual(JSON.parse(r.body).me.enabled, true, 'twofa/me بيقول مفعّل');

  console.log('BTN-2FA-ENROLL PASS ' + JSON.stringify({ secret_len: s.secret.length, uri: true, enabled: true, recovery: e.recovery.length, stored_hashed: true }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
