'use strict';
// ============================================================================
// UJ-AQD-6 — استمرارية السواق بعد القبول
//   node test/uj-aqd-6-driver-continuity.test.js
//
// البند: بعد قبول السواق، النظام بيتابع استمراريته — أول نقلة، النقلات في آخر
// ٦ شهور، الشهور النشطة، آخر نقلة، وخطر التوقف. التيست بينادي agentacq الحقيقي
// بمساره للسواق (kind='driver') على قاعدة بيانات فيها نقلات فعلية.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-aqd6');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const A = require('../agentacq');

const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

const DRV = D.insert('drivers', { name: 'سواق الاستمرارية', phone: '01000000811', status: 'نشط', approval: 'معتمد', license_no: 'L-11', license_exp: '2030-01-01', acquired_at: daysAgo(120), is_test: 0 }, 'test');
const TR = D.insert('trucks', { head_plate: 'س س ت 9001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const mkOp = (date, status) => D.insert('operations', { truck: TR, driver: DRV, start_date: date, delivery_date: status === 'تم التسليم' ? date : null, status, approval: 'معتمد', is_test: 0 }, 'test');
mkOp(daysAgo(80), 'تم التسليم');
mkOp(daysAgo(40), 'تم التسليم');
mkOp(daysAgo(5), 'جاري التنفيذ');

let CONT = null;
t('السواق بيتقرا من جدول السواقين مش الوكلاء', () => {
  ok(A.recordOf(DRV, 'driver') && A.recordOf(DRV, 'driver').code === DRV, 'سجل السواق مش موجود');
  ok(A.recordOf(DRV, 'agent') === null, 'السواق اتقرا كأنه وكيل');
});

t('نقلات السواق بتتقرا من operations.driver', () => {
  const trips = A.tripsOf(DRV, 'driver');
  ok(trips.length === 3, 'عدد النقلات غلط: ' + trips.length);
  ok(trips.filter((x) => x.executed).length === 2, 'المنفذة مش ٢');
});

t('أول نقلة للسواق بتتحدد بتاريخها', () => {
  const f = A.firstTrip(DRV, 'driver');
  ok(f && f.done === true, 'أول نقلة مش محددة');
  ok(String(f.at || '').slice(0, 10) === daysAgo(80), 'تاريخ أول نقلة غلط: ' + f.at);
});

t('الاستمرارية: ٦ شهور · شهرين نشطين · آخر نقلة · خطر التوقف', () => {
  CONT = A.continuity(DRV, 6, 'driver');
  ok(CONT.ok !== false, 'الاستمرارية رجعت خطأ: ' + JSON.stringify(CONT).slice(0, 100));
  ok(CONT.trips === 2, 'النقلات في آخر ٦ شهور غلط: ' + CONT.trips);
  ok(CONT.active_months >= 2, 'الشهور النشطة ' + CONT.active_months + ' مش ٢');
  ok(CONT.last_trip && String(CONT.last_trip).slice(0, 10) === daysAgo(40), 'آخر نقلة غلط: ' + CONT.last_trip);
  ok(CONT.idle_days >= 39 && CONT.idle_days <= 42, 'أيام السكون غلط: ' + CONT.idle_days);
  ok(CONT.at_risk === false, 'السواق النشط اتحسب في خطر');
});

t('سواق من غير نقلات: في خطر ومفيش آخر نقلة', () => {
  const D2 = D.insert('drivers', { name: 'سواق جديد', phone: '01000000812', status: 'نشط', approval: 'معتمد', license_no: 'L-12', license_exp: '2030-01-01', is_test: 0 }, 'test');
  const c = A.continuity(D2, 6, 'driver');
  ok(c.trips === 0, 'السواق الجديد عنده نقلات');
  ok(c.at_risk === true, 'السواق الجديد مش في خطر');
  ok(c.last_trip === null || c.last_trip === undefined || c.last_trip === '', 'فيه آخر نقلة لسواق جديد');
});

t('اللوحة بترجع صف لكل سواق بمصادره', () => {
  const b = A.board(50, 'driver');
  const row = b.find((r) => r.agent === DRV);
  ok(row, 'السواق مش في اللوحة');
  ok(row.kind === 'driver', 'نوع الصف غلط: ' + row.kind);
  ok(typeof row.verified === 'string' && row.total >= 1, 'اللوحة مفيهاش إثبات');
  ok(row.active_months >= 2, 'اللوحة مفيهاش استمرارية صح: ' + row.active_months);
});

console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
process.exit(fail ? 1 : 0);
