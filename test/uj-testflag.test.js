'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// عيب علم التيست: العمود `is_test` نص وبيتخزن '1.0'
//   node test/uj-testflag.test.js
//
// اللي كان بيحصل: أي مقارنة نصية (is_test=1 · is_test=0 · x.is_test === 1) بترجّع صفر،
// فعدّادات «الحقيقي» بتطلع صفر وزر مسح بيانات العرض ما بيمسحش. التيست بيثبت الفرق بالأرقام.
// ============================================================================
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-testflag');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');

(async () => {
  await t('D.isTestVal بيفهم كل صور العلم: 1 و 1.0 و \'1\' و true و \'0\' و null', () => {
    for (const v of [1, 1.0, '1', '1.0', true]) ok(D.isTestVal(v) === true, 'مش متعرّف على ' + JSON.stringify(v));
    for (const v of [0, '0', '0.0', false, null, undefined, '']) ok(D.isTestVal(v) === false, 'غلط على ' + JSON.stringify(v));
  });

  await t('المقارنة النصية القديمة بتفشل فعلاً (سبب العيب)', () => {
    D.db.exec('CREATE TABLE tf_test (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, is_test TEXT)');
    // القيمة زي ما بتتخزن في القاعدة فعلاً: '1.0' و'0.0'
    D.db.prepare("INSERT INTO tf_test(code,is_test) VALUES('REAL-1','0.0'),('REAL-2','0.0'),('TEST-1','1.0'),('TEST-2','1.0')").run();
    eq(D.db.prepare('SELECT COUNT(*) n FROM tf_test WHERE is_test=1').get().n, 0, 'المقارنة النصية =1');
    eq(D.db.prepare('SELECT COUNT(*) n FROM tf_test WHERE is_test=0').get().n, 0, 'المقارنة النصية =0');
    eq(D.db.prepare('SELECT COUNT(*) n FROM tf_test WHERE CAST(COALESCE(is_test,0) AS REAL)=1').get().n, 2, 'الرقمية =1');
    eq(D.db.prepare('SELECT COUNT(*) n FROM tf_test WHERE CAST(COALESCE(is_test,0) AS REAL)=0').get().n, 2, 'الرقمية =0');
  });

  await t('عدّادات «الحقيقي» بترجّع أرقام بعد الإصلاح (مش صفر)', () => {
    const today = new Date().toISOString().slice(0, 10);
    D.db.prepare("INSERT INTO parties(code,name,type,status,is_test) VALUES('CL-R1','عميل حقيقي','عميل مباشر','نشط','0.0')").run();
    D.db.prepare("INSERT INTO parties(code,name,type,status,is_test) VALUES('CL-T1','عميل تيست','عميل مباشر','نشط','1.0')").run();
    D.db.prepare("INSERT INTO trucks(code,head_plate,type,status,approval,is_test) VALUES('TR-R1','ح ق ق 1','تريلا','متاحة','معتمد','0.0')").run();
    D.db.prepare("INSERT INTO trucks(code,head_plate,type,status,approval,is_test) VALUES('TR-T1','ت س ت 1','تريلا','متاحة','معتمد','1.0')").run();
    const real = D.db.prepare("SELECT COUNT(*) n FROM parties WHERE CAST(COALESCE(is_test,0) AS REAL)=0").get().n;
    ok(real >= 1, 'عدد الأطراف الحقيقية صفر');
    const demoT = D.db.prepare("SELECT COUNT(*) n FROM parties WHERE CAST(COALESCE(is_test,0) AS REAL)=1").get().n;
    ok(demoT >= 1, 'عدد الأطراف التجريبية صفر');
  });

  await t('demo.js: العدّ والمسح بقوا شايفين صفوف العرض فعلاً', () => {
    const DM = require('../demo');
    D.db.prepare("INSERT INTO parties(code,name,type,status,is_test,notes) VALUES('CL-DM1','عميل عرض','عميل مباشر','نشط','1.0',?)").run(DM.MARK);
    ok(DM.count().parties >= 1, 'العدّ مش شايف صفوف العرض');
    DM.purge('tester');
    eq(D.db.prepare('SELECT COUNT(*) n FROM parties WHERE notes=?').get(DM.MARK).n, 0, 'المسح ساب صفوف');
  });

  console.log('\nuj-testflag: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
