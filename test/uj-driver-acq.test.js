'use strict';
// ============================================================================
// UJ-AQD-6 · UJ-AQD-7 · UJ-AQD-7.3 — استقطاب السواق
//   node test/uj-driver-acq.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujdrv');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const AQA = require('../agentacq');
const AR = require('../agentrules');
const CR = require('../candrules');
const AA = require('../appapi');
AA.ensureTables();

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

// سواق مستقطب من ١٢٠ يوم، رخصته سارية، ونفّذ ٣ نقلات
const DR1 = 'DR-AQD';
D.db.prepare("INSERT INTO drivers(code,name,phone,status,license_no,license_exp,national_id,acquired_at) VALUES(?,?,?,?,?,?,?,?)")
  .run(DR1, 'سواق مستقطب', '01000000501', 'نشط', 'LIC-D1', '2030-01-01', '29001011234567', daysAgo(120));
// سواق جديد لسه من غير رخصة ولا نقلة
const DR2 = 'DR-NEW';
D.db.prepare("INSERT INTO drivers(code,name,phone,status,acquired_at) VALUES(?,?,?,?,?)")
  .run(DR2, 'سواق جديد', '01000000502', 'نشط', daysAgo(5));
// سواق بموبايل مكرر (مانع) — بيكرر موبايل سواق مسجّل قبله
D.db.prepare("INSERT INTO drivers(code,name,phone,status,license_no,license_exp,acquired_at) VALUES(?,?,?,?,?,?,?)")
  .run('DR-OLD', 'سواق قديم', '01000000599', 'نشط', 'LIC-D0', '2030-01-01', daysAgo(200));
const DR3 = 'DR-DUP';
D.db.prepare("INSERT INTO drivers(code,name,phone,status,license_no,license_exp,acquired_at) VALUES(?,?,?,?,?,?,?)")
  .run(DR3, 'سواق مكرر', '01000000599', 'نشط', 'LIC-D3', '2030-01-01', daysAgo(3));

const P = D.insert('parties', { name: 'عميل سواق', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000503', is_test: 0 }, 'test');
const TR = D.insert('trucks', { head_plate: 'س ت ق 6001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const mkOp = (drv, date, status) => D.insert('operations', { client: P, truck: TR, driver: drv, start_date: date, delivery_date: status === 'تم التسليم' ? date : null, status, approval: 'معتمد' }, 'test');
const op1 = mkOp(DR1, daysAgo(110), 'تم التسليم');
mkOp(DR1, daysAgo(50), 'تم التسليم');
mkOp(DR1, daysAgo(3), 'جاري التنفيذ');

(async () => {
  await t('UJ-AQD-6 أول نقلة للسواق: بتاريخها وبعد كام يوم من الاستقطاب', () => {
    const f = AQA.firstTrip(DR1, 'driver');
    ok(f.done === true && f.trip === op1, 'أول نقلة: ' + JSON.stringify(f));
    ok(f.at === daysAgo(110), 'تاريخ أول نقلة: ' + f.at);
    ok(f.days_from_join === 10, 'بعد كام يوم من الاستقطاب: ' + f.days_from_join);
    ok(f.trips_executed === 2, 'النقلات المنفذة: ' + f.trips_executed);
  });

  await t('UJ-AQD-6 الاستمرارية للسواق: نقلات الشهور والشهور النشطة وآخر نقلة', () => {
    const c = AQA.continuity(DR1, 6, 'driver');
    ok(c.trips === 2, 'النقلات: ' + c.trips);
    ok(c.active_months >= 2, 'الشهور النشطة: ' + c.active_months);
    ok(c.last_trip === daysAgo(50), 'آخر نقلة: ' + c.last_trip);
    ok(c.at_risk === false, 'سواق شغال اتقال عليه في خطر');
  });

  await t('UJ-AQD-6 سواق جديد من غير نقلات: في خطر، ومفيش أرقام مخترعة', () => {
    const c = AQA.continuity(DR2, 6, 'driver');
    ok(c.trips === 0 && c.at_risk === true, 'الحالة: ' + JSON.stringify({ t: c.trips, r: c.at_risk }));
    ok(c.last_trip === null && c.idle_days === null, 'في تاريخ مخترع: ' + JSON.stringify({ l: c.last_trip, i: c.idle_days }));
  });

  await t('UJ-AQD-7 الافتراضي فيه شروط إجبارية للسواق (بطاقة + رخصة + موبايل)', () => {
    const mand = CR.list().rules.filter((r) => r.kind === 'driver' && r.level === 'mandatory').map((r) => r.field + ':' + (r.value || ''));
    ok(mand.some((m) => m === 'doc_ok:بطاقة الرقم القومي'), 'البطاقة مش إجبارية');
    ok(mand.some((m) => m === 'doc_ok:رخصة القيادة'), 'الرخصة مش إجبارية');
    ok(mand.some((m) => m === 'phone:'), 'الموبايل مش إجباري');
  });

  await t('UJ-AQD-7 سواق مستنداته كاملة → مقبول', () => {
    const s = Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,status,created_at) VALUES(0,'driver','سواق مستقطب','01000000501','جديد',?)").run(D.now()).lastInsertRowid);
    for (const ttl of ['بطاقة الرقم القومي', 'رخصة القيادة']) D.db.prepare("INSERT INTO signup_docs(signup_id,title,status,stored) VALUES(?,?,'معتمد','f.pdf')").run(s, ttl);
    const d = AR.decide(DR1, 'driver');
    ok(d.ok && d.decision === 'accept', 'القرار: ' + JSON.stringify({ d: d.decision, r: d.reasons }));
    ok(d.pct === null, 'السواق اتحسبله نسبة مش موجودة في الداتا');
  });

  await t('UJ-AQD-7.3 سواق ناقص مستند إجباري: مفيش قبول + السبب بالنص', () => {
    const d = AR.decide(DR2, 'driver');
    ok(d.decision === 'hold' && d.can_accept === false, 'القرار: ' + d.decision);
    ok(d.reasons.length > 0 && d.reasons.some((r) => r.includes('ناقص إجباري')), 'الأسباب: ' + JSON.stringify(d.reasons));
  });

  await t('UJ-AQD-7.2 موبايل سواق مستخدم في حساب تاني → مانع ورفض', () => {
    const d = AR.decide(DR3, 'driver');
    ok(d.decision === 'reject', 'القرار: ' + d.decision);
    ok(d.reasons.some((r) => r.includes('مانع')), 'الأسباب: ' + JSON.stringify(d.reasons));
  });

  await t('UJ-AQD-6/7 اللوحة بترجع السواقين بقراراتهم واستمراريتهم', () => {
    const b = AQA.board(50, 'driver');
    const row = b.find((x) => x.agent === DR1);
    ok(row && row.kind === 'driver', 'صف السواق مش موجود');
    ok(row.decision === 'accept', 'القرار: ' + row.decision);
    ok(row.trips === 2 && row.first_trip_at === daysAgo(110), 'الاستمرارية: ' + JSON.stringify({ t: row.trips, f: row.first_trip_at }));
    ok(row.pct_effective === null, 'السواق اتحسبله نسبة');
  });

  await t('UJ-AQD-6 الراوت بيرد على السواقين وعلى سواق واحد', async () => {
    const mk = (qs) => {
      const u = new URL('http://x/api/agent-acq' + qs);
      let out = null, code = 200;
      const ctx = { req: { url: u.pathname + u.search, headers: {} }, res: {}, url: u, p: ['agent-acq'], method: 'GET', u: { id: 1, username: 'qa', role: 'admin' },
        send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
      return { ctx, get: () => ({ code, out }) };
    };
    const a = mk('?kind=driver'); await AA.route(a.ctx);
    ok(a.get().code === 200 && a.get().out.kind === 'driver' && a.get().out.agents.some((x) => x.agent === DR1), 'لوحة السواقين: ' + JSON.stringify(a.get().out).slice(0, 150));
    const b = mk('?kind=driver'); b.ctx.p = ['agent-acq', DR1]; await AA.route(b.ctx);
    ok(b.get().code === 200 && b.get().out.rules && b.get().out.rules.decision === 'accept', 'سواق واحد: ' + b.get().code);
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
