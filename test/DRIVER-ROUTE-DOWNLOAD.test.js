'use strict';
// ============================================================================
// test/DRIVER-ROUTE-DOWNLOAD.test.js — ١ يناير ٢٠٢٧
//   قرار main (٢٩ ديسمبر ٢٠٢٦): تطبيق السواق Flutter، ومدخل النقلة الحقيقي /t/<token>.
//   فـ`/driver` بيحوّل على صفحة التحميل `/download` — مش على `/app/partner/` (اللي بيرجّع ٤٠٤
//   من غير بيلد) ومش على الصفحة التسويقية. الحارس ده بيثبّت القرار على السيرفر الحقيقي.
//   الضابط السالب: لو التحويل رجع `/app/partner/` (أو `'/'`) التيست بيقع.
//   و`/app/driver/` مفيش له بيلد في المستودع — التيست بيسجّل الحقيقة دي صريحة.
//   التشغيل: node test/DRIVER-ROUTE-DOWNLOAD.test.js
// ============================================================================
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-driver-route-0101');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

server.listen(0, '127.0.0.1', async () => {
  try {
    // DRIVER-PORTAL-0101 (١ يناير ٢٠٢٧): قرار محمد «اعمله بوابة» — /driver/ بقت صفحة بوابة حقيقية.
    // اللي فضل زي ما هو: /t/<token> مدخل النقلة، و/app/driver/ مفيش له بيلد.
    { const r = await call('GET', '/driver/');
      ok(r.status === 200, '١) GET /driver/ ⇒ ٢٠٠ (بوابة، مش تحويل)', r.status);
      ok(/app-manifest\/driver\.json/.test(r.body || ''), '٢) /driver/ بيعرض مانيفست السواق', (r.body || '').slice(0, 80));
      ok(!(r.headers && (r.headers.location || r.headers.Location)), '٣) الضابط السالب: مفيش تحويل على /download', r.headers && r.headers.location); }
    { const r = await call('GET', '/driver');
      const loc = r.headers && (r.headers.location || r.headers.Location);
      ok(r.status === 302 && loc === '/driver/', '٤) /driver من غير شرطة ⇒ ٣٠٢ على /driver/', r.status + ' ' + loc); }
    { const r = await call('GET', '/t/' + 'a'.repeat(30));
      ok(r.status === 200, '٥) /t/<token> لسه مدخل النقلة (٢٠٠)', r.status); }
    // الحقيقة المسجّلة: مفيش بيلد ويب للسواق في المستودع
    const builds = fs.readdirSync(path.join(ROOT, 'public', 'app')).filter((d) => fs.existsSync(path.join(ROOT, 'public', 'app', d, 'index.html')));
    ok(builds.includes('client') && builds.includes('partner') && builds.includes('staff'), '٦) التلات بيلدات Flutter موجودة (client · partner · staff)', builds.join(','));
    ok(!builds.includes('driver'), '٧) DRIVER-APP-NOT-BUILT: مفيش بيلد driver — بوابة السواق هي الويب على /driver/', builds.join(','));
    const rd = await call('GET', '/app/driver/');
    ok(rd.status === 404, '٨) /app/driver/ ⇒ ٤٠٤ (مفيش بيلد يخدمه)', rd.status);
  } catch (e) { fail++; console.log('✗ crash: ' + (e && e.message)); }
  console.log('\nDRIVER-ROUTE-DOWNLOAD: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
});
