'use strict';
// ============================================================================
// test/DRIVER-SURFACE-CHAIN.test.js — DEF-292 · DEF-294 · DEF-297
//   ٢٩٢: /api/driver/home (الرحلة الحالية + مراحلها)
//   ٢٩٤: load-photo (صور المراحل الإلزامية)
//   ٢٩٧: DRIVER-HOME-SERVER-UNREACHABLE — المسار شغال كودًا، فالمشكلة في الطريق
//        (جلسة/توكن · CORS · base URL). بنفحص الطريق نفسه.
//   node test/DRIVER-SURFACE-CHAIN.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./_evharness');
const H = boot('drvchain');
const ok = H.ok;
const ROOT = path.join(__dirname, '..');

const dcode = H.D.insert('drivers', { name: 'سواق سلسلة', phone: '01000003392', status: 'نشط', approval: 'معتمد', national_id: '30001161882707', license_exp: '2027-12-31', is_test: 0 }, 'test');
const uid = H.user('qa-drv-chain', 'driver', { party: dcode });
const { DatabaseSync } = require('node:sqlite');
try { const raw = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db')); raw.prepare('UPDATE drivers SET is_test=0 WHERE code=?').run(dcode); raw.prepare('UPDATE users SET phone_verified=1, party=? WHERE id=?').run(dcode, uid); raw.close(); } catch (e) { }
const ck = H.sess(uid);
const tok = ck.replace(/^sid=/, '');

(async () => {
  // (١) DEF-292 — الشاشة الرئيسية
  const home = await H.call('GET', '/api/driver/home', { cookie: ck });
  const hj = home.json || {};
  ok(home.status === 200, 'DEF-292: /api/driver/home بيرد ٢٠٠', JSON.stringify({ status: home.status, error: hj.error }));
  ok(!!(hj.driver && hj.driver.code === dcode), 'DEF-292: بيرجّع هوية السواق الصح', JSON.stringify(hj.driver || {}));
  ok('current' in hj && 'waiting' in hj && !!hj.stats, 'DEF-292: الرد فيه الرحلة الحالية والمستنية والعدادات', JSON.stringify(Object.keys(hj)));
  ok(hj.current === null || (hj.current && hj.current.code), 'DEF-292: الرحلة الحالية null أو فيها كود (مش شكل ناقص)', JSON.stringify(hj.current && hj.current.code));

  // (٢) DEF-297 — الطريق: توكن Bearer (التطبيق بيستخدم توكن مش كوكي)
  const viaBearer = await H.call('GET', '/api/driver/home', { headers: { authorization: 'Bearer ' + tok } });
  ok(viaBearer.status === 200, 'DEF-297: نفس المسار شغال بتوكن Bearer (زي التطبيق) مش كوكي بس', JSON.stringify({ status: viaBearer.status }));

  // (٣) DEF-297 — الطريق: preflight من أصل تاني (التطبيق بيبني على https://dashboard.diziel.app)
  const pre = await H.call('OPTIONS', '/api/driver/home', { headers: { origin: 'https://test.diziel.app', 'access-control-request-method': 'GET' } });
  const acao = (pre.headers || {})['Access-Control-Allow-Origin'] || (pre.headers || {})['access-control-allow-origin'];
  ok(!!acao, 'DEF-297: preflight من أصل تاني بيرجّع Access-Control-Allow-Origin', JSON.stringify({ status: pre.status, acao: acao || null }));
  const build = fs.readFileSync(path.join(ROOT, 'public/app/partner/main.dart.js'), 'utf8');
  const hosts = (build.match(/https:\/\/[a-z0-9.\-]*diziel[a-z0-9.\-]*/g) || []).filter((v, i, a) => a.indexOf(v) === i);
  ok(hosts.length > 0, 'DEF-297: بناء التطبيق فيه عنوان API ثابت (base URL)', JSON.stringify(hosts));

  // (٤) DEF-294 — load-photo: بند التحقق على الحالة والرحلة
  const wrongCode = await H.call('POST', '/api/driver/load-photo', { cookie: ck, body: { code: 'OP-NOT-MINE', name: 'p.jpg', data: 'AA==' } });
  ok(wrongCode.status === 404, 'DEF-294: صورة تحميل لرحلة مش موجودة ⇒ ٤٠٤ (مش ٥٠٠)', JSON.stringify({ status: wrongCode.status, error: wrongCode.json && wrongCode.json.error }));
  const noCode = await H.call('POST', '/api/driver/load-photo', { cookie: ck, body: {} });
  ok(noCode.status === 404 || noCode.status === 400, 'DEF-294: بلا كود رحلة ⇒ رفض واضح', JSON.stringify({ status: noCode.status }));

  H.done();
})();
