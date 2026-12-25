'use strict';
// admin-upload-limit-mismatch.test.js — ADMIN-UPLOAD-LIMIT-MISMATCH
// كان في الشاشات رقم مكتوب ٨ ميجا والسيرفر بيقبل ٢٥ (والفيديو ٢٥٠) — فالأدمن كان بيترفض على ملفات
// السيرفر نفسه بيقبلها. الحد بقى من مصدر واحد (uploadlimits.js) والواجهة بتقراه من /api/upload-limits.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const U = require(path.join(ROOT, 'uploadlimits'));
const DOCS = require(path.join(ROOT, 'documents'));
const MB = 1024 * 1024;

ok(U.NORMAL === 25 * MB, 'حد الملفات العادي ٢٥ ميجا', U.NORMAL / MB);
ok(U.VIDEO === 250 * MB, 'حد الفيديو ٢٥٠ ميجا', U.VIDEO / MB);
ok(U.limitFor('pdf') === U.NORMAL && U.limitFor('docx') === U.NORMAL, 'PDF وورد على الحد العادي', U.limitFor('pdf') / MB);
ok(U.limitFor('mp4') === U.VIDEO && U.limitFor('.MOV') === U.VIDEO, 'الفيديو على حد الفيديو (بأي صيغة)', U.limitFor('mp4') / MB);
ok(U.mb(U.NORMAL) === 25 && U.mb(U.VIDEO) === 250, 'الأرقام بالميجا للعرض', [U.mb(U.NORMAL), U.mb(U.VIDEO)]);
ok(DOCS.LIMIT_NORMAL === U.NORMAL && DOCS.LIMIT_VIDEO === U.VIDEO, 'موديول المستندات بياخد نفس الحد (مصدر واحد مش رقمين)', [DOCS.LIMIT_NORMAL, DOCS.LIMIT_VIDEO]);
ok(U.NORMAL > 8 * MB, 'الحد العادي أكبر من الـ٨ ميجا القديمة', U.NORMAL / MB);

// الواجهة: مفيش رقم مكتوب، وبتقرا الحد من السيرفر
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(app.indexOf('8 * 1024 * 1024') < 0, 'مفيش فحص حجم مكتوب ٨ ميجا في الواجهة', app.indexOf('8 * 1024 * 1024'));
ok(app.indexOf('8 ميجا') < 0 && app.indexOf('٨ ميجا') < 0, 'ومفيش نص «٨ ميجا» مكتوب', true);
ok(app.indexOf('function upLimit()') > 0 && app.indexOf("api('upload-limits')") > 0, 'الواجهة بتقرا الحد من /api/upload-limits', true);
ok((app.match(/upLimit\(\)/g) || []).length >= 8, 'وكل فحوص الحجم بقت على نفس الدالة', (app.match(/upLimit\(\)/g) || []).length);

// ملف ١٢ ميجا: السيرفر بيقبله، والواجهة بقت بتقبله كمان (قبل كده كان بيترفض على ٨)
const f = 12 * MB;
ok(f < U.NORMAL && f < DOCS.LIMIT_NORMAL, 'ملف ١٢ ميجا مسموح على السيرفر', f / MB);
ok(U.mb(U.NORMAL) >= 12, 'والواجهة بتعرض حد يقبله', U.mb(U.NORMAL));
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
