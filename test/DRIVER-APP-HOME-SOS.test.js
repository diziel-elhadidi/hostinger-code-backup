'use strict';
// ============================================================================
// test/DRIVER-APP-HOME-SOS.test.js
// بندان في تطبيق السواق (/app/partner/):
//  DRIVER-HOME-SERVER-UNREACHABLE: الشاشة الرئيسية بتقول «We can't reach the server»
//    والعدادات فاضية مع إن الجلسة سليمة. الشاشة بتقرا /api/driver/home، فالفحص هنا
//    سلوكي على نفس المسار اللي التطبيق بيناديه.
//  DRIVER-SOS-SHOWS-505: زرار الاستغاثة بيظهر فيه «505» بدل حالته.
//    السيرفر: GET /api/driver/sos + POST /api/driver/sos.
//   node test/DRIVER-APP-HOME-SOS.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./_evharness');
const H = boot('drvapp');
const ok = H.ok;
const ROOT = path.join(__dirname, '..');

// ربط حساب السواق بسجل السواق في المنتج نفسه: users.party = drivers.code (driver.js:12 · server.js:630)
const dcode = H.D.insert('drivers', { name: 'سواق شاشة', phone: '01000003391', status: 'نشط', approval: 'معتمد', national_id: '30001161882707', license_exp: '2027-12-31', is_test: 0 }, 'test');
const uid = H.user('qa-drv-home', 'driver', { party: dcode });
const { DatabaseSync } = require('node:sqlite');
try {
  const raw = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
  raw.prepare('UPDATE drivers SET is_test=0 WHERE code=?').run(dcode);
  raw.prepare('UPDATE users SET phone_verified=1, party=? WHERE id=?').run(dcode, uid);   // بوابة تأكيد الموبايل (server.js:2643)
  raw.close();
} catch (e) { console.log('WARN raw update: ' + e.message); }
const ck = H.sess(uid);

(async () => {
  // (١) الشاشة الرئيسية — نفس المسار اللي التطبيق بيناديه
  const home = await H.call('GET', '/api/driver/home', { cookie: ck });
  const hj = home.json || {};
  ok(home.status === 200, 'GET /api/driver/home بيرد ٢٠٠ للسواق (مش «can not reach the server»)', JSON.stringify({ status: home.status, error: hj.error, code: hj.code }));
  ok(!!(hj.driver && hj.driver.code), '/api/driver/home بيرجّع هوية السواق', JSON.stringify({ driver: hj.driver }));
  ok(hj.stats && typeof hj.stats.total === 'number' && typeof hj.stats.month === 'number', '/api/driver/home بيرجّع العدادات (إجمالي + الشهر) مش فاضية', JSON.stringify({ stats: hj.stats }));

  // (٢) زرار الاستغاثة — قراءة الحالة
  const sosGet = await H.call('GET', '/api/driver/sos', { cookie: ck });
  ok(sosGet.status === 200, 'GET /api/driver/sos بيرد ٢٠٠ (زرار الطوارئ حالته مقروءة)', JSON.stringify({ status: sosGet.status, body: JSON.stringify(sosGet.json).slice(0, 160) }));
  // (٣) وإرسال استغاثة حقيقية
  const sosPost = await H.call('POST', '/api/driver/sos', { cookie: ck, body: { reason: 'فحص آلي', lat: 30.05, lng: 31.25 } });
  ok(sosPost.status === 200 && !!(sosPost.json && (sosPost.json.code || sosPost.json.ok)), 'POST /api/driver/sos بيسجّل تنبيه ويرد ٢٠٠ (مش ٥٠٥)', JSON.stringify({ status: sosPost.status, body: JSON.stringify(sosPost.json).slice(0, 200) }));

  // (٤) الرقم «505» مش موجود كنص ظاهر في بناء التطبيق — لو ظاهر يبقى العيب في عرض العميل
  const build = fs.readFileSync(path.join(ROOT, 'public/app/partner/main.dart.js'), 'utf8');
  const shown = (build.match(/505/g) || []).length;
  const asText = (build.match(/['"]505['"]/g) || []).length;
  ok(asText === 0, 'مفيش نص «505» في بناء تطبيق السواق — الرقم اللي بيظهر مصدره رد السيرفر أو حالة الواجهة', JSON.stringify({ مرات_ظهور_الرقم: shown, كنص: asText }));

  H.done();
})();
