'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// UJ-SEED-01 — زرع بيانات تشغيل: ١٠٠ رحلة على ٦٠ عربية
//   node test/uj-seed-01.test.js
//
// العيب اللي بيتقفل: مفيش أي زرع تشغيلي بالحجم ده — demo.js بيزرع ٣ عربيات و٨ نقلات،
// فشاشات التشغيل والتقارير (الالتزام، استخدام العربيات، الغرامة) بتطلع فاضية على قاعدة جديدة.
// ============================================================================
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-seed01');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const S = require('../scripts/seedops');

(async () => {
  await t('الخطة: ١٠٠ رحلة على ٦٠ عربية بأعداد وتوزيع صح', () => {
    const p = S.plan(100, 60);
    eq(p.trips, 100, 'عدد الرحلات');
    eq(p.trucks, 60, 'عدد العربيات');
    eq(p.rows.length, 100, 'عدد الصفوف');
    ok(new Set(p.rows.map((r) => r.truckIndex)).size === 60, 'العربيات مش كلها مستخدمة');
    ok(p.rows.filter((r) => r.done).length > 30, 'نقلات مسلّمة قليلة');
    ok(p.rows.filter((r) => r.delivery_date && r.delivery_date > r.promised).length > 5, 'مفيش نقلات متأخرة (تقرير الغرامة هيفضل فاضي)');
    ok(new Set(p.rows.map((r) => r.status)).size >= 4, 'حالات النقلات مش متنوعة');
  });

  await t('الزرع بيكتب ٦٠ عربية و١٠٠ رحلة كلها موسومة تجريبي', () => {
    const r = S.seed({ trips: 100, trucks: 60, user: 'tester' });
    ok(r.ok, 'الزرع فشل: ' + JSON.stringify(r));
    eq(r.n.trucks, 60, 'عربيات');
    eq(r.n.operations, 100, 'نقلات');
    const ops = D.db.prepare("SELECT COUNT(*) n FROM operations WHERE CAST(COALESCE(is_test,0) AS REAL)<>0 AND notes=?").get(S.MARK).n;
    eq(ops, 100, 'النقلات الموسومة');
    const trucks = D.db.prepare("SELECT COUNT(*) n FROM trucks WHERE CAST(COALESCE(is_test,0) AS REAL)<>0 AND notes=?").get(S.MARK).n;
    eq(trucks, 60, 'العربيات الموسومة');
    const bad = D.db.prepare("SELECT COUNT(*) n FROM operations WHERE notes=? AND CAST(COALESCE(is_test,0) AS REAL)=0").get(S.MARK).n;
    eq(bad, 0, 'في صفوف من غير وسم تجريبي');
  });

  await t('كل نقلة مربوطة بعربية من الستين وليها ميعاد متفق عليه', () => {
    const rows = D.db.prepare("SELECT o.truck, o.offer, o.start_date FROM operations o WHERE o.notes=?").all(S.MARK);
    const trucks = new Set(D.db.prepare("SELECT code FROM trucks WHERE notes=?").all(S.MARK).map((r) => r.code));
    ok(rows.every((r) => trucks.has(r.truck)), 'في نقلة على عربية مش من الزرع');
    const offers = D.db.prepare("SELECT code, deliver_by FROM offers WHERE notes=?").all(S.MARK);
    ok(offers.length === 100 && offers.every((o) => !!o.deliver_by), 'العروض ناقصة أو من غير ميعاد تسليم');
  });

  await t('إعادة التشغيل آمنة: مش بيضاعف البيانات', () => {
    const r = S.seed({ trips: 100, trucks: 60, user: 'tester' });
    ok(r.ok === false, 'الزرع اتنفذ تاني وضاعف الداتا');
    eq(D.db.prepare("SELECT COUNT(*) n FROM operations WHERE notes=?").get(S.MARK).n, 100, 'العدد اتغير');
  });

  await t('--force بيعيد الزرع من غير مضاعفة، والمسح بيرجّع الداتا لأصلها', () => {
    const r = S.seed({ trips: 100, trucks: 60, force: true, user: 'tester' });
    ok(r.ok, 'force فشل');
    eq(D.db.prepare("SELECT COUNT(*) n FROM operations WHERE notes=?").get(S.MARK).n, 100, 'العدد بعد force');
    const p = S.purge('tester');
    ok(p.ok, 'المسح فشل');
    eq(D.db.prepare("SELECT COUNT(*) n FROM operations WHERE notes=?").get(S.MARK).n, 0, 'نقلات فضلت');
    eq(D.db.prepare("SELECT COUNT(*) n FROM trucks WHERE notes=?").get(S.MARK).n, 0, 'عربيات فضلت');
  });

  await t('مش بيلمس أي صف حقيقي', () => {
    const real = D.db.prepare("INSERT INTO trucks (code, head_plate, type, status, approval, is_test) VALUES ('TK-REAL-1','ح ق ي 1234','تريلا','متاحة','معتمد',0)").run();
    const before = D.db.prepare('SELECT COUNT(*) n FROM trucks').get().n;
    S.seed({ trips: 10, trucks: 5, user: 'tester' });
    const after = D.db.prepare('SELECT COUNT(*) n FROM trucks').get().n;
    eq(after - before, 5, 'عدد العربيات المضافة');
    ok(D.db.prepare("SELECT 1 FROM trucks WHERE code='TK-REAL-1'").get(), 'الصف الحقيقي اتلمس');
    S.purge('tester');
    ok(D.db.prepare("SELECT 1 FROM trucks WHERE code='TK-REAL-1'").get(), 'الصف الحقيقي اتمسح مع المسح');
  });

  console.log('\nuj-seed-01: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
