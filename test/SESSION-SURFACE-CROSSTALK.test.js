'use strict';
// ============================================================================
// test/SESSION-SURFACE-CROSSTALK.test.js — جلسة سطح واحد بتقفل جلسة الموظفين
// البند: بعد دخول qa.drv على /app/partner/ بقى qa.ops بياخد ٤٠٣، و/api/meta بيرجّع
//       حساب السواق على كل الطلبات، ومسح الكوكيز من JS مش بينفع (httpOnly).
// الفحص سلوكي: بنعمل جلستين حقيقيتين في نفس «المتصفح» (نفس هيدر الكوكي) وبنقيس
//   هل وجود كوكي سطح تاني بيغيّر نتيجة طلب الموظف. المفروض مايتغيّرش أبدًا.
//   node test/SESSION-SURFACE-CROSSTALK.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('crosstalk');
const ok = H.ok;

const OPS = 'qa.ops.1230', DRV = 'qa.drv.1230';
const opsId = H.user(OPS, 'operations');
const drvId = H.user(DRV, 'driver');
const opsCk = H.sess(opsId);                          // sid  = حساب ستاف
const drvCk = 'csid=' + H.sess(drvId).slice(4);       // csid = حساب بوابة (سواق)

(async () => {
  // (١) كل جلسة لوحدها شغالة — الأساس
  const a1 = await H.call('GET', '/api/meta', { cookie: opsCk });
  ok(a1.status === 200 && a1.json && a1.json.user && a1.json.user.username === OPS, 'الموظف لوحده: /api/meta بيرجّع حساب الموظف', JSON.stringify({ status: a1.status, user: a1.json && a1.json.user && a1.json.user.username }));
  const b1 = await H.call('GET', '/api/meta', { cookie: drvCk });
  ok(b1.status === 200 && b1.json && b1.json.user && b1.json.user.username === DRV, 'السواق لوحده: /api/meta بيرجّع حساب السواق', JSON.stringify({ status: b1.status, user: b1.json && b1.json.user && b1.json.user.username }));

  // (٢) الموظف لوحده على راوت تشغيلي — المرجع
  const ref = await H.call('GET', '/api/operations?limit=1', { cookie: opsCk });
  // (٣) نفس الطلب بعد ما السواق دخل على نفس المتصفح
  const mix = opsCk + '; ' + drvCk;
  const after = await H.call('GET', '/api/operations?limit=1', { cookie: mix });
  ok(after.status === ref.status, 'دخول السواق في نفس المتصفح مايغيّرش نتيجة طلب الموظف التشغيلي', JSON.stringify({ قبل: ref.status, بعد: after.status }));

  // (٤) والهوية اللي السيرفر بيرجّعها للموظف لازم تفضل الموظف
  const m2 = await H.call('GET', '/api/meta', { cookie: mix });
  const who = m2.json && m2.json.user && m2.json.user.username;
  ok(who === OPS, 'بعد دخول السواق، /api/meta لسه بيرجّع حساب الموظف لشاشة الموظف', JSON.stringify({ رجع: who, المتوقع: OPS, app: m2.json && m2.json.app }));

  // (٥) والسواق مايتقفلش بالعكس (ده كان شغال قبل الإصلاح المفترض)
  const m3 = await H.call('GET', '/api/meta', { cookie: mix });
  ok(m3.status === 200, 'السواق نفسه لسه شايف /api/meta (٢٠٠)', JSON.stringify({ status: m3.status }));

  // (٦) الكوكيز httpOnly فعلاً → مسحها من JS مستحيل، فالحل لازم يبقى على السيرفر
  const sc = (b1.headers && (b1.headers['Set-Cookie'] || b1.headers['set-cookie'])) || '';
  const d = await H.call('POST', '/api/login', { body: { username: DRV, password: 'pw-' + DRV } });
  const setc = String((d.headers && (d.headers['Set-Cookie'] || d.headers['set-cookie'])) || '');
  ok(/HttpOnly/i.test(setc) || /HttpOnly/i.test(sc), 'كوكي الجلسة httpOnly (مسحها من JS مستحيل)', setc.slice(0, 120));

  H.done();
})();
