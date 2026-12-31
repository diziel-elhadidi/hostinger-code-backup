'use strict';
// ============================================================================
// أزرار تحميل التطبيقات — بند «متسيبش زرار بيدّي صفحة HTML»
//
// ٢٠٢٦-١٢-٣١ (قرار محمد عبر Main: «مش عاوز ملفات الـapk، كل التوجيه على جوجل بلاي»):
// الصفحة مابقاش فيها ملف تطبيق ولا زرار تحميل مباشر — كل تطبيق له زرار واحد على صفحته في المتجر،
// والتلات تطبيقات منشورة فعلًا على Google Play (تحقق حي: app.diziel.client · .staff · .partner).
//
//   node test/download-links.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');

const DIR = path.join(ROOT, '.testdata_dl');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.OPS_DB = path.join(DIR, 'ops.db');
const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const APK = require('../apkpage');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'apkpage.js'), 'utf8');

const STORE = {
  client: 'https://play.google.com/store/apps/details?id=app.diziel.client',
  staff: 'https://play.google.com/store/apps/details?id=app.diziel.staff',
  partner: 'https://play.google.com/store/apps/details?id=app.diziel.partner',
};

// ---------- حالة المتجر مطابقة للحقيقة ----------
for (const k of Object.keys(STORE)) {
  ok(new RegExp(k + ": \\{ on: true, url: '" + STORE[k].replace(/[.?]/g, (c) => '\\' + c) + "'").test(SRC), 'تطبيق ' + k + ' مربوط بصفحة Google Play (منشور فعلًا)');
}

// ---------- الصفحة الفعلية ----------
let ar = '', en = '';
try { ar = APK.page('ar', { headers: {} }); en = APK.page('en', { headers: {} }); } catch (e) { console.log('✗ توليد الصفحة فشل — ' + e.message); }
ok(ar.length > 800, 'صفحة التطبيقات العربية بتتولد', String(ar.length));
ok(en.length > 800, 'صفحة التطبيقات الإنجليزية بتتولد', String(en.length));
for (const k of Object.keys(STORE)) {
  ok(ar.indexOf(STORE[k]) > -1, 'عربي: زرار المتجر لتطبيق ' + k);
  ok(en.indexOf(STORE[k]) > -1, 'إنجليزي: زرار المتجر لتطبيق ' + k);
}
ok(ar.indexOf('.apk') === -1 && en.indexOf('.apk') === -1, 'مفيش أي ملف تطبيق أو امتداد .apk في الصفحة');
ok(ar.indexOf('/download/apk') === -1 && en.indexOf('/download/apk') === -1, 'مفيش مسار تحميل ملفات في الصفحة');
const hrefs = [...ar.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
const dl = hrefs.filter((h) => /\.(apk|aab)($|\?)/i.test(h) || h.indexOf('/download/apk') === 0);
ok(dl.length === 0, 'مفيش ولا لينك تحميل ملف في الصفحة', dl.join(' · '));
const storeLinks = hrefs.filter((h) => /^https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.(client|staff|partner)$/.test(h));
ok(storeLinks.length === 3, 'تلات أزرار متجر بالظبط (واحد لكل تطبيق)', 'count=' + storeLinks.length);

// ---------- السيرفر: صفحة /download لسه بتتولد، والملفات القديمة بتحوّل على المتجر ----------
const dlRoute = (SRV.match(/cleanPth === '\/download'\)[^\n]*/) || [''])[0];
ok(/catch \(e\)[\s\S]{0,400}writeHead\(503/.test(dlRoute) || /writeHead\(503/.test(dlRoute), 'لو توليد الصفحة فشل بيرد 503 واضح مش صفحة الهبوط', dlRoute.slice(0, 80));
ok(dlRoute.indexOf('return res.end(H)') > 0, 'المسار لسه بيرد الصفحة عند النجاح');
ok(/download\\\/diziel-\(client\|partner\|staff\)[\s\S]{0,400}writeHead\(301/.test(SRV), 'الروابط القديمة للملفات بتحوّل 301 (مش بتخدم ملف)', '');
ok(SRV.indexOf('dlalias') === -1, 'مفيش alias بيرجّع ملف تطبيق من السيرفر');

fs.rmSync(DIR, { recursive: true, force: true });
console.log(fails ? '\nFAILED download — ' + fails + '/' + checks : '\nOK download — ' + checks + '/' + checks + ' فحص: كل التطبيقات على Google Play، ومفيش ملف تحميل مباشر');
process.exit(fails ? 1 : 0);
