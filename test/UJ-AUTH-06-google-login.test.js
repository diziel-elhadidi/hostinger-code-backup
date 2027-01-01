'use strict';
// UJ-AUTH-06 — «الدخول بجوجل في الموظفين + الشريك» (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// العقد: مسار واحد `POST /api/login/google` بيخدم التلاتة — موظف/مالك بإيميله المسجل،
// وشريك (بوابة) بحسابه المربوط بـgoogle_sub، وتسجيل جديد بنوع حساب.
// التيست بيثبت السلوك على السيرفر الحقيقي بمفتاح توقيع محلي (بدل جوجل) — نفس دالة التحقق.
const crypto = require('node:crypto');
const H = require('./_evharness').boot('ujauth06');

(async () => {
  const OB = require('../onboard');
  const CLIENT = '123456789012-abcdefghijklmnop.apps.googleusercontent.com';
  H.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('google_client_id',?)").run(JSON.stringify(CLIENT));

  // مفتاح توقيع محلي = بديل مفاتيح جوجل العامة (نفس مسار التحقق RS256/JWKS)
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = Object.assign(publicKey.export({ format: 'jwk' }), { kid: 'qa-kid-1', alg: 'RS256', use: 'sig' });
  OB._setKeyFetcher(async () => [jwk]);

  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = (claims) => {
    const head = b64({ alg: 'RS256', kid: 'qa-kid-1', typ: 'JWT' });
    const body = b64(Object.assign({ aud: CLIENT, iss: 'https://accounts.google.com', exp: Math.floor(Date.now() / 1000) + 600, email_verified: true }, claims));
    const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), privateKey).toString('base64url');
    return head + '.' + body + '.' + sig;
  };

  // ١) موظف: إيميله المسجل على حسابه ⇒ جلسة
  const staffId = H.user('qa.gstaff', 'operations', { email: 'qa.gstaff@diziel.app', email_verified: 1 });
  const r1 = await H.call('POST', '/api/login/google', { body: { id_token: token({ sub: 'g-staff-1', email: 'qa.gstaff@diziel.app', name: 'QA Staff' }) } });
  const ck1 = String(r1.headers['set-cookie'] || r1.headers['Set-Cookie'] || '');
  H.ok('UJ-AUTH-06 · الموظف بيدخل بجوجل', r1.status === 200 && /sid=/.test(ck1), 'status ' + r1.status + ' · ' + String(r1.body).slice(0, 120));
  H.ok('UJ-AUTH-06 · ربط حساب جوجل اتحفظ على الحساب', String((H.db.prepare('SELECT google_sub FROM users WHERE id=?').get(staffId) || {}).google_sub || '') === 'g-staff-1');

  // ٢) شريك (بوابة) مربوط بـgoogle_sub ⇒ جلسة بوابة (أو كود إيميل حسب الإعداد)
  const pid = H.user('qa.gportal', 'portal', { email: 'qa.gportal@example.com', email_verified: 1, party: null });
  H.db.prepare('UPDATE users SET google_sub=? WHERE id=?').run('g-portal-1', pid);
  H.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('portal_login_otp','false')").run();
  const r2 = await H.call('POST', '/api/login/google', { body: { id_token: token({ sub: 'g-portal-1', email: 'qa.gportal@example.com', name: 'QA Portal' }) } });
  const ck2 = String(r2.headers['set-cookie'] || r2.headers['Set-Cookie'] || '');
  H.ok('UJ-AUTH-06 · الشريك بيدخل بجوجل', r2.status === 200 && /(sid|csid)=/.test(ck2), 'status ' + r2.status + ' · ' + String(r2.body).slice(0, 140));

  // ٣) إيميل جوجل مش مربوط بأي حساب ⇒ رسالة تسجيل (مش ٥٠٠ ولا دخول صامت)
  const r3 = await H.call('POST', '/api/login/google', { body: { id_token: token({ sub: 'g-new-9', email: 'qa.gnew9@example.com', name: 'New' }) } });
  H.ok('UJ-AUTH-06 · حساب جوجل جديد بيطلب تسجيل', r3.status === 404 && !!(r3.json && r3.json.need_signup), 'status ' + r3.status + ' · ' + String(r3.body).slice(0, 140));

  // ٤) تسجيل جديد بنوع حساب من التطبيق
  const r4 = await H.call('POST', '/api/login/google', { body: { id_token: token({ sub: 'g-new-10', email: 'qa.gnew10@example.com', name: 'New Client' }), kind: 'client', client_class: 'شركة' } });
  const created = H.db.prepare('SELECT id, role, email_verified, google_sub FROM users WHERE google_sub=?').get('g-new-10');
  const sg = created ? H.db.prepare('SELECT id,status,kind FROM signups WHERE user_id=?').get(created.id) : null;
  H.ok('UJ-AUTH-06 · التسجيل بجوجل بينشئ حساب + طلب تسجيل', !!created && ['applicant', 'portal'].includes(created.role) && !!sg, JSON.stringify(created || {}) + ' · ' + JSON.stringify(sg || {}));
  H.ok('UJ-AUTH-06 · إيميل جوجل بيتسجل متحقق', !!created && Number(created.email_verified) === 1, JSON.stringify(created || {}));

  // ٥) توكن غلط ⇒ ٤٠١ (مش ٥٠٠)
  const r5 = await H.call('POST', '/api/login/google', { body: { id_token: 'bad.token.here' } });
  H.ok('UJ-AUTH-06 · توكن غلط = ٤٠١', r5.status === 401, 'status ' + r5.status);

  // ٦) تطبيق الشريك بينادي نفس المسار فعلًا
  const fs = require('node:fs'), path = require('node:path');
  const partner = fs.readFileSync(path.join(__dirname, '..', 'public', 'app', 'partner', 'main.dart.js'), 'utf8');
  H.ok('UJ-AUTH-06 · تطبيق الشريك بينادي login/google', /"login\/google"/.test(partner));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
