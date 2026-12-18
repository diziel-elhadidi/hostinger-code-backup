'use strict';
// test/salesquote-181.test.cjs — بند ١٨١: عرض سعر للعميل بترقيم وPDF.
// الميزة موجودة في salesquotes.js؛ الاختبار ده بيثبت الترقيم (فريد/متسلسل/بيتصفّر كل يوم) ووجود عرض PDF.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.SQ_DIR || path.join(__dirname, '..', '.testdata-sq181');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const SQ = require('../salesquotes');
SQ.init();

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

// ---- ١) الشكل: بادئة العلامة - سنة - يوم - تسلسل ----
const brand = Object.keys(SQ.BRANDS)[0];
const prefix = SQ.BRANDS[brand].prefix;
const no1 = SQ.nextNo(brand, '2026-12-18');
ok(new RegExp('^' + prefix + '-2026-1218-\\d{2}$').test(no1), 'شكل الرقم: ' + prefix + '-YYYY-MMDD-NN', no1);
ok(no1.endsWith('-01'), 'أول عرض في اليوم = 01', no1);

// ---- ٢) التسلسل ----
const ins = (no, code, date) => db.prepare("INSERT INTO sales_quotes(code,no,date,brand,status,client,client_name,lines,info,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
  .run(code, no, date, brand, 'مرسل للعميل', 'CL-1', 'عميل', '[]', '{}', new Date().toISOString(), new Date().toISOString());
ins(no1, 'SQ9001', '2026-12-18');
const no2 = SQ.nextNo(brand, '2026-12-18');
ok(no2 === no1.slice(0, -2) + '02', 'التاني في نفس اليوم = 02', no2);
ins(no2, 'SQ9002', '2026-12-18');
const no3 = SQ.nextNo(brand, '2026-12-18');
ok(no3.endsWith('-03'), 'التالت = 03', no3);

// ---- ٣) يوم جديد = تصفير ----
const other = SQ.nextNo(brand, '2026-12-19');
ok(other.endsWith('-01') && other.includes('-1219-'), 'يوم جديد بيبدأ من 01', other);

// ---- ٤) الأرقام القديمة (بدون لاحقة / بلاحقة -2) بتتحسب صح ----
db.prepare("INSERT INTO sales_quotes(code,no,date,brand,status,client_name,lines,info,created_at,updated_at) VALUES('SQ9003',?,'2026-12-20',?,'مرسل للعميل','عميل','[]','{}',?,?)").run(prefix + '-2026-1220', brand, new Date().toISOString(), new Date().toISOString());
const n4 = SQ.nextNo(brand, '2026-12-20');
ok(n4 === prefix + '-2026-1220-02', 'رقم قديم بدون لاحقة = 1، فالجديد 02', n4);

// ---- ٥) التفرد: رقم ما يتكررش ----
ins(n4, 'SQ9004', '2026-12-20');
const n5 = SQ.nextNo(brand, '2026-12-20');
ok(n5 === prefix + '-2026-1220-03', 'بعد 02 يجي 03 (مفيش تكرار)', n5);
const dup = db.prepare('SELECT no, COUNT(*) c FROM sales_quotes WHERE no IS NOT NULL GROUP BY no HAVING c>1').all();
ok(dup.length === 0, 'مفيش رقم عرض مكرر في الجدول');

// ---- ٦) عرض PDF للعميل: زر الإصدار + عارض PDF في الواجهة ----
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/إصدار العرض PDF/.test(app), 'الواجهة فيها زر «إصدار العرض PDF»');
ok(/function sqOpen|const sqOpen/.test(app), 'فيه عارض عرض السعر (sqOpen)');
ok(/عرض PDF/.test(app), 'زر «عرض PDF» ظاهر في القايمة');
ok(/function printSheet|const printSheet/.test(app), 'طباعة/حفظ PDF عبر printSheet');
const sqRoute = fs.readFileSync(path.join(__dirname, '..', 'salesquotes.js'), 'utf8');
ok(/act === 'issue'/.test(sqRoute) && /nextNo\(q\.brand, q\.date\)/.test(sqRoute), 'الإصدار بيدّي رقم من nextNo على تاريخ العرض');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
