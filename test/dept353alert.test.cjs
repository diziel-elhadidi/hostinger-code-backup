'use strict';
// test/dept353alert.test.cjs — تنبيه «فرق مش مفسّر» على جدول dept_plans (بيظهر لما الجدول موجود).
const path = require('node:path'); const fs = require('node:fs');
// قاعدة الاختبار: لو DATA_DIR متحدد من البيئة نستخدمه زي ما هو (وما نمسحوش — مش بتاعنا)،
// وإلا نعمل مجلد جوّه الشجرة. كده الاختبار بيشتغل لو الشجرة تحت /tmp (حاجز db.js بيمنع /tmp).
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.D353_DIR || path.join(__dirname, '..', '.testdata-353');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const K = require('../compute');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
D.db.exec('CREATE TABLE IF NOT EXISTS alert_seen(key TEXT, user_id INTEGER)');
const ADM = { id: 1, username: 'adm', role: 'admin', name: 'adm' };
ok(!K.alerts(ADM).items.some((a) => a.key.startsWith('dept:')), 'من غير جدول dept_plans: مفيش تنبيه ومفيش عطل');
// TEST-EDIT-CITES-DECISION: 5822d2bb (schemafix.js:63) — مخطط برود الحقيقي dept/period، مش month/department/metric.
// explained_at مش موجود في برود (فجوة مسجلة: deptplan.pending() بترجّع true دايمًا).
D.db.exec("CREATE TABLE IF NOT EXISTS dept_plans(id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, period TEXT NOT NULL, target REAL, actual REAL)");
D.db.prepare("INSERT INTO dept_plans(dept,period,target,actual) VALUES('النقلات','2026-12',40,47)").run();
D.db.prepare("INSERT INTO dept_plans(dept,period,target,actual) VALUES('العملاء','2026-12',10,8)").run();
const keys = K.alerts(ADM).items.map((a) => a.key);
ok(keys.some((k) => k === 'dept:النقلات:2026-12'), 'فرق مش مفسّر → تنبيه بمفتاح dept:<القسم>:<الفترة>', keys.join(','));
// explained_at مش في برود، فمفيش «فرق مفسّر» دلوقتي — الفجوة مسجلة ومحتاجة صف أمر قبل أي إضافة عمود.
ok(keys.some((k) => k === 'dept:العملاء:2026-12'), 'مفيش explained_at في برود → التنبيه بيفضل شغال لكل الصفوف (فجوة مسجلة)');
const a = K.alerts(ADM).items.find((x) => x.key === 'dept:النقلات:2026-12');
ok(a && /فرق 7/.test(a.detail), 'نص التنبيه فيه الفرق', a && a.detail);
const SALES = { id: 2, username: 's1', role: 'sales', name: 's1' };
ok(!K.alerts(SALES).items.some((x) => x.key.startsWith('dept:')), 'السيلز مش بياخد تنبيه خطط الأقسام');
console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
