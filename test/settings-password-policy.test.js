'use strict';
// ============================================================================
// test/settings-password-policy.test.js — SETTINGS-PASSWORD-POLICY (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   العيب: مفيش حقل لسياسة كلمة المرور في شاشة الإعدادات — الأدمن مش قادر يغيّرها من الواجهة.
//   السياسة نفسها كانت موجودة في الكود (pwpolicy.js) والسيرفر (server.js:4052) بس مفيش شاشة.
//   المطلوب: (١) الحقل في شاشة الإعدادات بيتحفظ من الواجهة
//            (٢) السيرفر بيحفظ القيمتين (عميل/شريك · ستاف/أدمن) وبيرفض القيم الغلط
//            (٣) القيمة المحفوظة بتحكم فعليًا أقل طول لكلمة المرور لكل نوع حساب
//   node test/settings-password-policy.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('pwpolicyui');
const D = H.D;

(async () => {
  const uid = H.user('adm-pw', 'admin');
  const cookie = H.sess(uid);
  // قسم «الإعدادات» محتاج منحة من المالك (itperms) — الفيكستشر بيمنحها بنفس جدول المنتج admin_grants
  H.ins('admin_grants', { username: 'adm-pw', section: 'settings', granted_by: 'owner-test', granted_at: new Date().toISOString(), expires_at: Date.now() + 30 * 86400000 });
  const uid2 = H.user('exec-pw', 'executive');
  const cookie2 = H.sess(uid2);

  // ---------- ١) الشاشة فيها الحقلين فعلًا ----------
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  // ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): ليبل الحقل اتحوّل من «ستاف/أدمن» لـ«الموظفين/أدمن». التيست بيدوّر على نص الليبل في public/app.js، فاتحدّث. مفيش منطق اتغيّر.
H.ok('١) شاشة الإعدادات فيها حقل «أقل طول لكلمة المرور — عميل/شريك»', /أقل طول لكلمة المرور — عميل\/شريك/.test(app));
  H.ok('١) شاشة الإعدادات فيها حقل «أقل طول لكلمة المرور — الموظفين/أدمن»', /أقل طول لكلمة المرور — الموظفين\/أدمن/.test(app));
  H.ok('١) الحقلين بيتحفظوا مع باقي الإعدادات (password_policy)', /password_policy: \{ partner: Math\.trunc\(\+arDigits\(pwP\.value\)\), staff: Math\.trunc\(\+arDigits\(pwS\.value\)\) \}/.test(app));

  // ---------- ٢) الحفظ من الـAPI ----------
  const put = await H.call('PUT', '/api/settings', { cookie, body: { password_policy: { partner: 10, staff: 20 } } });
  H.ok('٢) الأدمن يقدر يحفظ السياسة', put.status === 200, put.status + ' · ' + String(put.body).slice(0, 160));
  const meta = await H.call('GET', '/api/meta', { cookie });
  const pol = meta.json && meta.json.settings && meta.json.settings.password_policy;
  H.ok('٢) meta بيرجّع القيمتين المحفوظتين', !!pol && pol.partner === 10 && pol.staff === 20, JSON.stringify(pol));

  // ---------- ٣) القيمة بتحكم فعليًا ----------
  const PP = require('../pwpolicy');
  H.ok('٣) العميل بياخد طول ١٠', PP.minFor('client') === 10, PP.minFor('client'));
  H.ok('٣) السواق والمالك والوكيل والمورد على نفس حد العميل', ['driver', 'owner', 'agent', 'supplier'].every((k) => PP.minFor(k) === 10), ['driver', 'owner', 'agent', 'supplier'].map((k) => PP.minFor(k)).join(','));
  H.ok('٣) الستاف والأدمن بياخدوا طول ٢٠', PP.minFor('admin') === 20 && PP.minFor('operations') === 20, PP.minFor('admin') + '/' + PP.minFor('operations'));
  let threw = null; try { PP.assert('123456789', 'client', (m) => Object.assign(new Error(m), { status: 400 })); } catch (e) { threw = e; }
  H.ok('٣) كلمة ٩ حروف على حساب عميل بترفض بالحد الجديد', !!threw && /10/.test(String(threw.message)), threw && threw.message);

  // ---------- ٤) القيم الغلط بترفض ----------
  const badPut = await H.call('PUT', '/api/settings', { cookie, body: { password_policy: { partner: 3, staff: 20 } } });
  H.ok('٤) طول أقل من ٦ مرفوض', badPut.status === 400, badPut.status + ' · ' + String(badPut.body).slice(0, 160));
  const meta2 = await H.call('GET', '/api/meta', { cookie });
  H.ok('٤) القيمة القديمة ماتغيّرتش بعد الرفض', meta2.json.settings.password_policy.partner === 10, JSON.stringify(meta2.json.settings.password_policy));

  // ---------- ٥) مش أي حد يغيّرها ----------
  const execPut = await H.call('PUT', '/api/settings', { cookie: cookie2, body: { password_policy: { partner: 12, staff: 20 } } });
  H.ok('٥) التنفيذي مش مسموح له يغيّر سياسة كلمة المرور', execPut.status === 403, execPut.status + ' · ' + String(execPut.body).slice(0, 160));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
