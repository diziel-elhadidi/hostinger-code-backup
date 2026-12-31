'use strict';
// ============================================================================
// test/ui-227-pod-geo.test.js — UI-227 · POD بتوقيع وموقع ووقت (جزء الموقع والوقت)
//
// البند: إثبات التسليم في التطبيق لازم يبقى بتوقيع وموقع ووقت. السيرفر كان بياخد صورة/PDF بس
//   (driver.js:323) — مفيش مكان ولا وقت تسليم. الإصلاح (٣١ ديسمبر ٢٠٢٦): أعمدة صريحة
//   pod_lat · pod_lng · pod_at على النقلة + ترحيل، والرفع من غير إحداثيات بيتسجل «مفيش موقع» (null) مش صفر.
// دليل الإغلاق: حارس كود + فحص السكيما · الإثبات السلوكي من التطبيق بعد النشر.
//
//   node test/ui-227-pod-geo.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-podgeo-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };
const DRV = fs.readFileSync(path.join(ROOT, 'driver.js'), 'utf8');
const SCH = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');

console.log('\n== ١) السكيما: الأعمدة موجودة بالاسم الصريح');
const D = require(path.join(ROOT, 'db'));
let cols = [];
try { cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name); } catch (e) { cols = []; }
ok(cols.includes('pod_lat'), 'pod_lat على operations (من السكيما وقت البوت)');
ok(cols.includes('pod_lng'), 'pod_lng على operations');
ok(cols.includes('pod_at'), 'pod_at على operations');
ok(/"pod_lat" REAL/.test(SCH) && /"pod_lng" REAL/.test(SCH) && /"pod_at" TEXT/.test(SCH), 'التلاتة مكتوبين في schema.sql بأنواعهم');
ok(fs.existsSync(path.join(ROOT, 'migrations', '20261231-pod-geo.sql')), 'ملف ترحيل موجود لبرود');

console.log('\n== ٢) الترقية على قاعدة قديمة: الأعمدة بتتضاف لوحدهما');
ok(/PRAGMA table_info\(operations\)/.test(DRV) && /ALTER TABLE operations ADD COLUMN/.test(DRV), 'ensure بيتأكد ويضيف الأعمدة لو ناقصة');
ok(/_podColsReady\(\);/.test(DRV), 'الـensure بيتنادى جوه مسار الرفع');

console.log('\n== ٣) الرفع بيسجل المكان والوقت');
ok(/const _plat = Number\.isFinite\(\+b\.lat\) && \+b\.lat !== 0 \? \+b\.lat : null;/.test(DRV), 'خط العرض من الجسم، والصفر/المش رقم ⇒ null');
ok(/const _plng = Number\.isFinite\(\+b\.lng\) && \+b\.lng !== 0 \? \+b\.lng : null;/.test(DRV), 'خط الطول نفس القاعدة');
ok(/const _pat = D\.now\(\);/.test(DRV), 'وقت التسليم بيتسجل وقت الرفع نفسه');
ok(/D\.update\('operations', o\.code, \{ pod_lat: _plat, pod_lng: _plng, pod_at: _pat, pod_sig: _sigPath \}/.test(DRV), 'الأربعة بيتكتبوا على النقلة');
ok(/geo: \(_plat != null && _plng != null\) \? 'ok' : 'missing'/.test(DRV), 'التدقيق بيفرّق بين «موقع» و«مفيش موقع» — مفيش سكوت');
ok(/pod_at: _pat, pod_lat: _plat, pod_lng: _plng/.test(DRV), 'والقيم نفسها في سطر التدقيق');
ok(/\} catch \(e\) \{[^\n]*عمود مش موجود/.test(DRV), 'لو الكتابة فشلت الرفع مايفشلش — والمرفق بيتحفظ');

console.log('\n== ٤) الرفع من غير إحداثيات مسموح ومعلّم');
ok(!/if \(!_plat[^\n]*throw/.test(DRV), 'مفيش رفض للرفع بسبب غياب الإحداثيات (السواق في مكان مافيهوش GPS مايتقفلش عليه)');
ok(/geo: 'missing'/.test(DRV) || /: 'missing'/.test(DRV), 'وبيتسجل missing');


console.log('\n== ٥) توقيع مرسوم على POD (قرار main ٣١ ديسمبر)');
ok(cols.includes('pod_sig'), 'pod_sig على operations (من السكيما وقت البوت)');
ok(/"pod_sig" TEXT/.test(SCH), 'pod_sig مكتوب في schema.sql');
ok(/\['pod_sig', 'TEXT'\]/.test(DRV), 'وضمن أعمدة الترقية وقت التشغيل');
ok(/data:image\\\/png;base64/.test(DRV), 'بيقبل توقيع data:image/png;base64 من الشاشة');
ok(/EX\.storeUpload\('pod-sign-/.test(DRV), 'التوقيع بيتحفظ كملف PNG عبر نفس مخزن المرفقات');
ok(/'توقيع إثبات التسليم'/.test(DRV), 'وبنوع صريح «توقيع إثبات التسليم» في المرفقات');
ok(/pod_sig: _sigPath/.test(DRV), 'ومساره على النقلة جنب pod_at/pod_lat/pod_lng');
ok(/sig: _sigPath \? 'ok' : 'missing'/.test(DRV), 'والتدقيق بيفرّق بين توقيع و«مفيش توقيع»');
ok(!/if \(!_sigPath\)[^\n]*throw/.test(DRV), 'من غير توقيع الرفع مايفشلش — بس بيتسجل missing');
ok(/catch \(e\) \{ _sigPath = null; \}/.test(DRV), 'وتوقيع تالف/مش PNG مايوقعش الرفع كله');

console.log('\nui-227-pod-geo: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
