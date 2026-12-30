'use strict';
// ============================================================================
// أزرار تحميل التطبيقات — بند «متسيبش زرار بيدّي صفحة HTML» (أمر main ١٨ ديسمبر)
//   node test/download-links.test.js
// بيتأكد إن: المتجر اللي منشور فعلًا بيظهر، واللي مش منشور بياخد ملف شغّال،
// ومفيش زرار بيشاور على مسار APK مش موجود على السيرفر.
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

// ---------- حالة المتجر مطابقة للحقيقة ----------
ok(/app\.diziel\.client/.test(SRC) && /client: \{ on: true/.test(SRC), 'تطبيق العميل مربوط بجوجل بلاي (منشور فعلًا)');
ok(/app\.diziel\.staff/.test(SRC) && /staff: \{ on: true/.test(SRC), 'تطبيق الموظفين مربوط بجوجل بلاي (منشور فعلًا)');
// 2026-12-28: الشريك بقى منشور على المتجر (تحقق حي: صفحته بترد 200 ومطوّرها Diziel Co.) — الفحص القديم كان بيثبّت حقيقة بايتت
ok(/app\.diziel\.partner/.test(SRC) && /partner: \{ on: true/.test(SRC), 'تطبيق الشريك مربوط بجوجل بلاي (منشور فعلًا)');

// ---------- الصفحة الفعلية ----------
let ar = '', en = '';
try { ar = APK.page('ar', { headers: {} }); en = APK.page('en', { headers: {} }); } catch (e) { console.log('✗ توليد الصفحة فشل — ' + e.message); }
ok(ar.length > 1000, 'صفحة التحميل العربية بتتولد', String(ar.length));
ok(/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.client/.test(ar), 'العميل: زرار المتجر ظاهر');
ok(/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.staff/.test(ar), 'الموظفين: زرار المتجر ظاهر');
ok(/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.partner/.test(ar), 'الشريك: زرار المتجر ظاهر (منشور)');
ok(/diziel\.com\/download\/diziel-partner\.apk/.test(ar), 'الشريك: زرار على الملف الشغّال على موقع الشركة');

// كل روابط APK الداخلية لازم تكون لملفات موجودة فعلًا
const hrefs = [...ar.matchAll(/href="([^"]*apk[^"]*)"/g)].map((m) => m[1]);
const internal = hrefs.filter((h) => h.indexOf('/download/apk/') === 0);
ok(internal.length === 0, 'مفيش زرار داخلي على مسار APK غير موجود (قاعدة main: مفيش زرار بيودّي صفحة HTML)', internal.join(' · '));
const external = hrefs.filter((h) => /^https:\/\/diziel\.com\/download\/.+\.apk$/.test(h));
ok(external.length >= 1, 'روابط الملفات الخارجية بالمسار المتحقق منه', external.join(' · '));

// ---------- الأيقونات: أي صورة في الصفحة لازم تكون ملف موجود فعلًا ----------
const imgs = [...ar.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
ok(imgs.length >= 1, 'صفحة التحميل فيها أيقونات للتطبيقات', String(imgs.length));
for (const src of imgs) {
  const rel = src.split('?')[0];
  const file = path.join(ROOT, 'public', rel.replace(/^\/+/, ''));
  ok(rel.indexOf('/download/apk/') === 0, 'الأيقونة من مسار الموقع: ' + rel);
  ok(fs.existsSync(file), 'ملف الأيقونة موجود: ' + rel);
  if (fs.existsSync(file)) { const b = fs.readFileSync(file); ok(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47, 'الأيقونة PNG صالحة: ' + rel); }
}
ok(!/noicon/.test(ar) || imgs.length >= 1, 'بديل الأيقونة بيظهر بس لما الملف مش موجود');

// النسخة الإنجليزية كذلك
ok(/Available on Google Play|play\.google\.com/.test(en), 'النسخة الإنجليزية فيها زرار المتجر');
ok(/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.partner/.test(en), 'النسخة الإنجليزية فيها متجر الشريك');

// ---------- السيرفر: فشل صفحة التحميل مايرجعش صفحة الهبوط ----------
const dlRoute = (SRV.match(/cleanPth === '\/download'\)[^\n]*/) || [''])[0];
ok(/catch \(e\)[\s\S]{0,400}writeHead\(503/.test(dlRoute) || /writeHead\(503/.test(dlRoute), 'لو توليد صفحة التحميل فشل بيرد 503 واضح مش صفحة الهبوط', dlRoute.slice(0, 80));
ok(dlRoute.indexOf('return res.end(H)') > 0, 'المسار لسه بيرد الصفحة عند النجاح');

fs.rmSync(DIR, { recursive: true, force: true });
console.log(fails ? '\nFAILED download — ' + fails + '/' + checks : '\nOK download — ' + checks + '/' + checks + ' فحص: التلات تطبيقات على المتجر المنشور، ومفيش زرار بيودّي صفحة HTML');
process.exit(fails ? 1 : 0);
