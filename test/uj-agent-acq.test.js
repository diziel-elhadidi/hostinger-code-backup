'use strict';
// ============================================================================
// UJ-AQA-4 · UJ-AQA-5 · UJ-AQA-6 — قياس استقطاب الوكيل
//   node test/uj-agent-acq.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujaacq');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}

const D = require('../db');
const AQA = require('../agentacq');
const AA = require('../appapi');
AA.ensureTables();

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

// وكيل اتسجل من ٩٠ يوم، ومرتبط بمالك، وله رخصة سارية، ونفّذ ٣ نقلات
const AG = 'AG-ACQ';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date,license_no,license_exp) VALUES(?,?,?,?,?,?,?,?)")
  .run(AG, 'وكيل استقطاب', '01000000201', 'نشط', 'عام', daysAgo(90), 'LIC-9', '2030-01-01');
const P1 = D.insert('parties', { name: 'مالك استقطاب', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000202', is_test: 0 }, 'test');
D.db.prepare("INSERT INTO agent_owner_links(agent,party,initiated_by,status,created_at) VALUES(?,?,'agent','active',?)").run(AG, P1, D.now());
const CL = D.insert('parties', { name: 'عميل استقطاب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000203', is_test: 0 }, 'test');
const TR = D.insert('trucks', { head_plate: 'س ت ق 5001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const DR = D.insert('drivers', { name: 'سواق استقطاب', phone: '01000000204', status: 'نشط', approval: 'معتمد', license_no: 'L-7', license_exp: '2030-01-01', national_id: '29001011237777', is_test: 0 }, 'test');
const mkOp = (date, status) => {
  const code = D.insert('operations', { client: CL, truck: TR, driver: DR, start_date: date, delivery_date: status === 'تم التسليم' ? date : null, status, approval: 'معتمد' }, 'test');
  D.db.prepare('INSERT INTO op_agent(operation,agent,party,pct,status,created_at) VALUES(?,?,?,?,?,?)').run(code, AG, P1, 5, 'active', D.now());
  return code;
};
const op1 = mkOp(daysAgo(80), 'تم التسليم');
mkOp(daysAgo(40), 'تم التسليم');
mkOp(daysAgo(5), 'جاري التنفيذ');

// وكيل جديد لسه ما نفضش نقلة ولا رخصة
const AG2 = 'AG-NEW';
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,join_date) VALUES(?,?,?,?,?,?)").run(AG2, 'وكيل جديد', '01000000205', 'نشط', 'عام', daysAgo(3));

(async () => {
  await t('UJ-AQA-4 أول نقلة: بتتحدد بتاريخها وبعد كام يوم من التسجيل', () => {
    const f = AQA.firstTrip(AG);
    ok(f.done === true, 'أول نقلة مش متحددة');
    ok(f.trip === op1, 'أول نقلة غلط: ' + f.trip);
    ok(f.at === daysAgo(80), 'تاريخ أول نقلة غلط: ' + f.at);
    ok(f.days_from_join === 10, 'الفارق عن التسجيل: ' + f.days_from_join);
    ok(f.trips_executed === 2, 'النقلات المنفذة: ' + f.trips_executed);
  });

  await t('UJ-AQA-4 وكيل لسه ما نفضش نقلة: done=false ومفيش تاريخ', () => {
    const f = AQA.firstTrip(AG2);
    ok(f.done === false && f.at === null && f.trip === null, 'وكيل جديد اتقال عليه نفض نقلة');
  });

  await t('UJ-AQA-5 إثبات الوكيل: ٤ شروط بمصادرها — كاملة = verified', () => {
    const v = AQA.verify(AG);
    ok(v.total === 4 && v.passed === 4, 'الشروط: ' + v.passed + '/' + v.total);
    ok(v.state === 'verified', 'الحالة: ' + v.state);
    ok(v.checks.every((c) => c.source && c.label), 'شرط من غير مصدر أو تسمية');
  });

  await t('UJ-AQA-5 وكيل جديد: مش مثبت (مفيش رخصة ولا نقلة)', () => {
    const v = AQA.verify(AG2);
    ok(v.state !== 'verified', 'وكيل من غير رخصة ونقلة اتقال عليه مثبت');
    ok(v.checks.find((c) => c.key === 'license').ok === false, 'الرخصة مش منعت');
    ok(v.checks.find((c) => c.key === 'first_trip').ok === false, 'أول نقلة مش منعت');
  });

  await t('UJ-AQA-6 الاستمرارية: نقلات في الشهور، الشهور النشطة، آخر نقلة', () => {
    const c = AQA.continuity(AG, 6);
    ok(c.trips === 2, 'النقلات المنفذة: ' + c.trips);
    ok(c.active_months >= 2, 'الشهور النشطة: ' + c.active_months);
    ok(c.last_trip === daysAgo(40), 'آخر نقلة: ' + c.last_trip);
    ok(typeof c.avg_per_month === 'number', 'المتوسط مش محسوب');
    ok(c.at_risk === false, 'وكيل شغال اتقال عليه في خطر');
  });

  await t('UJ-AQA-6 وكيل ساكت أكتر من ٦٠ يوم بيتعلّم «في خطر»', () => {
    const c = AQA.continuity(AG2, 6);
    ok(c.trips === 0 && c.at_risk === true, 'وكيل من غير نقلات مش متعلّم في خطر');
  });

  await t('UJ-AQA-4/5/6 اللوحة بترجع التلاتة لكل وكيل', () => {
    const b = AQA.board(50);
    const row = b.find((x) => x.agent === AG);
    ok(row && row.verified === 'verified' && row.first_trip && row.trips === 2, 'صف اللوحة ناقص: ' + JSON.stringify(row));
  });

  await t('UJ-AQA-4/5/6 الراوت بيرد على /api/agent-acq', async () => {
    let out = null, code = 200;
    const ctx = { req: { url: '/api/agent-acq', headers: {} }, res: {}, url: new URL('http://x/api/agent-acq'), p: ['agent-acq'], method: 'GET', u: { id: 1, username: 'qa', role: 'admin' },
      send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
    try { await AA.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
    ok(code === 200 && out && Array.isArray(out.agents) && out.agents.length >= 2, 'الراوت مش شغال: ' + code + ' ' + JSON.stringify(out).slice(0, 150));
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
