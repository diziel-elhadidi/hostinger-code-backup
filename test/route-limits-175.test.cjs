'use strict';
// test/route-limits-175.test.cjs — بند ١٧٥: توحيد رقمي «أطول مسار ١٧٠٠ كم» و«أقصى مدى تشغيلي ٥٠٠٠ كم» في معامل واحد.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.RL_DIR || path.join(__dirname, '..', '.testdata-rl175');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const PR = require('../pricing');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

// ---- ١) المصدر الواحد ----
const L = PR.limits();
ok(L.max_route_km === 1700 && L.max_operational_km === 5000, 'القيم الافتراضية ١٧٠٠ / ٥٠٠٠ من pricing.js', JSON.stringify(L));
ok(PR.ROUTE_LIMITS && PR.ROUTE_LIMITS.max_route_km === 1700, 'الثابت معرّف مرة واحدة في pricing.js');

// ---- ٢) الإعدادات بتغيّره من غير كود ----
D.setSetting('max_route_km', 1500);
ok(PR.limits().max_route_km === 1500, 'الإعداد بيغيّر أطول مسار (١٥٠٠)');
D.setSetting('max_route_km', 1700);

// ---- ٣) بوابة المسافة ----
ok(PR.routeAllowed(1200).ok === true, '١٢٠٠ كم مسموح');
ok(PR.routeAllowed(1800).why === 'over_route', '١٨٠٠ كم فوق أطول مسار', JSON.stringify(PR.routeAllowed(1800)));
ok(PR.routeAllowed(6000).why === 'over_operational', '٦٠٠٠ كم فوق المدى التشغيلي');
ok(PR.routeAllowed(null).ok === false, 'من غير مسافة = مش مسموح (مش تخمين)');

// ---- ٤) مفيش أرقام مكررة في الواجهة ----
const files = ['public/index.html', 'seo.js'];
for (const f of files) {
  const t = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  ok(!/17\s?00\s*(كم|km)/i.test(t) && !/5\s?000\s*(كم|km)/i.test(t), 'مفيش رقم مسافة مكتوب بالإيد في ' + f);
}
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/require\('\.\/pricing'\)\.limits\(\)|PR\.limits\(\)/.test(srv) || /routeAllowed/.test(srv), 'السيرفر يقدر يقرأ الحدود من المصدر الواحد (pricing.limits/routeAllowed)');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
