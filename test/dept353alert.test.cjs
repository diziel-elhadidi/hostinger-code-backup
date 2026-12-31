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
// 2026-12-23 (أمر-٢٥١): السكيما بقت كاملة وفيها dept_plans بشكل تاني (dept/period/target/actual)،
// فـCREATE TABLE IF NOT EXISTS مكانش بيعمل حاجة. بنمسح الجدول من قاعدة الدريل الأول عشان
// التيست يختبر شكله هو (نفس نمط uj-claim-ensure). الدريل معزول، مش برود.
D.db.exec("DROP TABLE IF EXISTS dept_plans");
D.db.exec("CREATE TABLE IF NOT EXISTS dept_plans(month TEXT, department TEXT, metric TEXT, target REAL, actual REAL, explained_at TEXT, explained_by TEXT, explain_note TEXT)");
D.db.prepare("INSERT INTO dept_plans(month,department,metric,target,actual) VALUES('2026-12','النقلات','نقلات مسلّمة',40,47)").run();
D.db.prepare("INSERT INTO dept_plans(month,department,metric,target,actual,explained_at) VALUES('2026-12','العملاء','عملاء جدد',10,8,'2026-12-18')").run();
const keys = K.alerts(ADM).items.map((a) => a.key);
ok(keys.some((k) => k.startsWith('dept:2026-12:النقلات')), 'فرق مش مفسّر → تنبيه', keys.join(','));
ok(!keys.some((k) => k.includes('العملاء')), 'فرق مفسّر → مفيش تنبيه');
const a = K.alerts(ADM).items.find((x) => x.key.startsWith('dept:2026-12:النقلات'));
ok(a && /فرق 7/.test(a.detail), 'نص التنبيه فيه الفرق', a && a.detail);
const SALES = { id: 2, username: 's1', role: 'sales', name: 's1' };
ok(!K.alerts(SALES).items.some((x) => x.key.startsWith('dept:')), 'السيلز مش بياخد تنبيه خطط الأقسام');
// DEF-DEPT353-V-UNDEFINED (٣١ ديسمبر ٢٠٢٦): الكراش كان ReferenceError: v is not defined —
//   سطر `const v = DP.variance(...)` كان ملزوق في تعليق آخر نفس السطر، فالـfor بقت من غير v.
const SRC = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
const loopLine = SRC.split('\n').find((l) => l.includes('DP.pending(_plans')) || '';
ok(!/\/\/[^\n]*const v\s*=/.test(loopLine), 'تعريف v مش ملزوق في تعليق', loopLine.slice(0, 120));
ok(/const v = DP\.variance\(/.test(SRC), 'v متعرّف من DP.variance قبل الاستخدام');
let threw = null; try { K.alerts(ADM); } catch (e) { threw = e; }
ok(!threw, 'alerts() بتشتغل من غير كراش والجدول موجود', threw && threw.message);

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
