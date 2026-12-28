'use strict';
// test/money-routes.test.js — 2026-12-28
// حراس مسارات الفلوس (قاعدة اللي بيدفع فلوس هوا اللي يشوفها):
//   1) kpis.filterKpis: متوسط هامش النقلة (ربح ديزل) ما يوصلش لمدير المبيعات ولا مدير التشغيل.
//   2) tripsplit: الراوت مش لأطراف النقلة (403)، وكل سطر ليه أهله (هامش ديزل · عمولة الوكيل · نصيب العربية).
//   3) truckmoney.canSeeProfit: المدير المالي بيشوف ربح العربية.
const path = require('node:path');
const Module = require('node:module');
const ROOT = path.join(__dirname, '..');
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
const noRows = { all: () => [], get: () => null, run: () => ({ changes: 0 }) };
const empRows = { all: () => [], get: () => ({ name: 'موظف أ' }), run: () => ({ changes: 0 }) };
stub('db', { db: { prepare: (q) => (String(q).indexOf('FROM employees') >= 0 ? empRows : noRows), exec: () => { } }, getSettings: () => ({}), setSetting: () => { }, noTest: () => '', now: () => '2026-12-28T00:00:00Z', audit: () => { }, bump: () => { }, tx: (f) => f(), isTestEnv: () => true, reqCtx: { getStore: () => ({}) } });
stub('ratedefaults', { RATES: {} });
stub('pct', { pctText: () => '' });
stub('moneyfail', { throwMoney: () => { } });
stub('compute', { computeAll: () => ({ maps: { ops: new Map([['OP-1', { code: 'OP-1', driver: 'DR-1', offer: 'OF-1', client: 'CD-1', supplier: 'SP-1' }]]), off: new Map([['OF-1', { code: 'OF-1' }]]), par: new Map([['CD-1', { code: 'CD-1', acc_emp: 'EMP-A' }], ['SP-1', { code: 'SP-1', acc_emp: 'EMP-A' }]]) } }) });
stub('agentcomm', { ofOperation: () => ({ agent: 'AG-1' }) });   // OP-1 وكيلها AG-1

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ---------- ١) لوحة المؤشرات ----------
const K = require(path.join(ROOT, 'kpis'));
const KPIS = [{ key: 'trips_month' }, { key: 'avg_margin' }, { key: 'overdue' }];
const keys = (role) => K.filterKpis(KPIS, role).map((k) => k.key);
ok(!keys('sales_mgr').includes('avg_margin'), 'مدير المبيعات ما يشوفش متوسط هامش النقلة', keys('sales_mgr'));
ok(!keys('ops_mgr').includes('avg_margin'), 'مدير التشغيل ما يشوفش متوسط هامش النقلة', keys('ops_mgr'));
ok(!keys('accountant').includes('avg_margin'), 'المحاسب العادي ما يشوفش الهامش', keys('accountant'));
ok(keys('fin_mgr').includes('avg_margin'), 'المدير المالي يشوف الهامش');
ok(keys('admin').includes('avg_margin') && keys('executive').includes('avg_margin'), 'الإدارة تشوف الهامش');
ok(keys('sales_mgr').includes('trips_month') && keys('sales_mgr').includes('overdue'), 'باقي المؤشرات زي ما هي لمدير المبيعات', keys('sales_mgr'));

// ---------- ٢) حساب النقلة ----------
const TS = require(path.join(ROOT, 'tripsplit'));
const forbid = (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 });
const nf = () => Object.assign(new Error('not found'), { status: 404 });
function call(role, op, extra) {
  let sent = null;
  const ctx = { req: { url: '/api/trip-split/' + op, headers: {} }, res: {}, url: new URL('https://x/api/trip-split/' + op + (extra || '')), p: ['trip-split', op], method: 'GET', u: { id: 1, role, party: role === 'driver' ? 'DR-1' : 'AG-1' }, send: (r, s, b) => { sent = b; return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid, nf };
  return TS.route(ctx).then(() => ({ ok: true, sent })).catch((e) => ({ ok: false, status: e.status }));
}
// السطور: مين يشوف إيه
const line = (role, key) => TS.canLine({ id: 1, role, party: 'AG-1' }, key, 'OP-1');
ok(line('operations', 'truck_take') === true, 'الأوبريشن تشوف نصيب العربية');
ok(TS.canLine({ id: 1, role: 'accountant', employee: 'EMP-A' }, 'truck_take', 'OP-1') === true, 'الحسابات (المسؤولة) تشوف نصيب العربية (282541444)');
ok(line('operations', 'diesel_margin') === false, 'الأوبريشن ما تشوفش هامش ديزل');
ok(line('operations', 'admin_fee') === false, 'الأوبريشن ما تشوفش المصاريف الإدارية');
ok(line('operations', 'client_account') === false, 'الأوبريشن ما تشوفش سعر العميل');
ok(line('fin_mgr', 'diesel_margin') === true && line('admin', 'diesel_margin') === true && line('executive', 'diesel_margin') === true, 'الإدارة والمالية تشوف هامش ديزل');
ok(TS.canLine({ id: 1, role: 'accountant', employee: 'EMP-A' }, 'diesel_margin', 'OP-1') === false, 'المحاسب ما يشوفش هامش ديزل حتى لو مسؤول');
ok(TS.canLine({ id: 1, role: 'accountant', employee: 'EMP-A' }, 'client_account', 'OP-1') === true, 'المحاسب المسؤول يشوف سعر العميل');
ok(line('sales', 'client_account') === true && line('sales', 'truck_take') === false, 'المبيعات: سعر العميل بس');
ok(line('agent', 'agent_commission') === true, 'الوكيل يشوف عمولة نقلته هو');
ok(line('agent', 'truck_take') === true, 'الوكيل يشوف ناولون العربية لنقلته (282541444)');
ok(TS.canLine({ id: 1, role: 'agent', party: 'AG-9' }, 'truck_take', 'OP-1') === false, 'الوكيل ما يشوفش ناولون نقلة مش بتاعته');
ok(TS.canLine({ id: 1, role: 'driver', party: 'DR-1' }, 'truck_take', 'OP-1') === true, 'السواق يشوف ناولون عربيته');
ok(TS.canLine({ id: 1, role: 'driver', party: 'DR-9' }, 'truck_take', 'OP-1') === false, 'السواق ما يشوفش ناولون عربية تانية');
ok(line('agent', 'diesel_margin') === false && line('agent', 'admin_fee') === false, 'الوكيل ما يشوفش هامش ديزل ولا المصاريف الإدارية');



// المحاسب: الأطراف المسندة له بس (قرار محمد 282507354)
ok(TS.canLine({ id: 1, role: 'accountant', employee: 'EMP-A' }, 'client_account', 'OP-1') === true, 'المحاسب المسؤول عن الطرف يشوف سعر العميل');
ok(TS.canLine({ id: 1, role: 'accountant', employee: 'EMP-B' }, 'client_account', 'OP-1') === false, 'محاسب تاني ما يشوفش سعر عميل مش مسند له');
ok(TS.canLine({ id: 1, role: 'accountant', employee: '' }, 'client_account', 'OP-1') === false, 'محاسب بلا إسناد ما يشوفش');
ok(TS.canLine({ id: 1, role: 'accountant', employee: 'EMP-A' }, 'truck_take', 'OP-1') === true, 'المحاسب المسؤول يشوف نصيب العربية');
ok(TS.canLine({ id: 1, role: 'accountant', employee: 'EMP-B' }, 'truck_take', 'OP-1') === true, 'أي محاسب يشوف نصيب العربية على كل النقلات (قرار 282541444: الحسابات تشوف النولون كامل)');
ok(TS.canLine({ id: 1, role: 'accountant', employee: '' }, 'truck_take', 'OP-1') === true, 'محاسب بلا إسناد برضه يشوف نصيب العربية — الإسناد بيحكم سعر العميل مش النولون');

// أجر السواق في pricelayer
const PL = require(path.join(ROOT, 'pricelayer'));
ok(Math.abs(+PL.ratesFor('single').driver_pct - 0.15) < 1e-9, 'أجر السواق الافتراضي 15% في pricelayer', PL.ratesFor('single').driver_pct);


// ---------- ٤) لوحة المبيعات (قرار محمد 282547953) ----------
const KB = require(path.join(ROOT, 'kpi'));
const BOARD = { month: '2026-11', totals: { ops: 3, revenue: 300, margin: 90, employees: 2 }, rows: [
  { name: 'موظف أ', ops: 2, revenue: 200, cost: 140, margin: 60, margin_pct: 30, clients: 2 },
  { name: 'موظف ب', ops: 1, revenue: 100, cost: 70, margin: 30, margin_pct: 30, clients: 1 },
] };
const sB = KB.filterSalesBoard(BOARD, { role: 'sales', employee: 'EMP-1' });
ok(sB.rows.length === 1 && sB.rows[0].name === 'موظف أ', 'موظف المبيعات يشوف صفه هو بس', sB.rows.map((r) => r.name));
ok(sB.rows[0].margin === undefined && sB.rows[0].cost === undefined && sB.rows[0].margin_pct === undefined, 'مفيش هامش ولا تكلفة لموظف المبيعات', sB.rows[0]);
ok(sB.rows[0].revenue === 200 && sB.rows[0].ops === 2 && sB.rows[0].clients === 2, 'الإيراد والعدد والعملاء ظاهرين');
ok(sB.totals.margin === undefined, 'إجمالي الهامش مش بيروح لموظف المبيعات', sB.totals);
const aB = KB.filterSalesBoard(BOARD, { role: 'fin_mgr' });
ok(aB.rows.length === 2 && aB.rows[0].margin === 60, 'المدير المالي يشوف اللوحة كاملة بالهامش');
const eB = KB.filterSalesBoard(BOARD, { role: 'sales' });
ok(eB.rows.length === 0, 'موظف مبيعات بلا كود موظف ما يشوفش صفوف حد', eB.rows);

(async () => {
  for (const role of ['client', 'portal', 'sales']) {
    const r = await call(role, 'OP-1');
    ok(r.ok === false && r.status === 403, 'حساب النقلة ممنوع على ' + role, r);
  }
  for (const role of ['admin', 'executive', 'fin_mgr', 'operations', 'accountant', 'agent', 'driver']) {
    const r = await call(role, 'OP-1');
    ok(r.ok === true, 'حساب النقلة متاح لـ' + role, r);
  }
  // settings: نسب الشركة
  const setCall = async (role) => {
    const ctx = { req: { url: '/api/trip-split/settings', headers: {} }, res: {}, url: new URL('https://x/api/trip-split/settings'), p: ['trip-split', 'settings'], method: 'GET', u: { id: 1, role }, send: () => true, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid, nf };
    return TS.route(ctx).then(() => ({ ok: true })).catch((e) => ({ ok: false, status: e.status }));
  };
  ok((await setCall('operations')).status === 403, 'نسب التوزيع ممنوعة على الأوبريشن');
  ok((await setCall('accountant')).status === 403, 'نسب التوزيع ممنوعة على المحاسب');
  ok((await setCall('fin_mgr')).ok === true, 'نسب التوزيع للمدير المالي');

  // ---------- ٣) ربح العربية ----------
  const TM = require(path.join(ROOT, 'truckmoney'));
  ok(TM.canSeeProfit({ role: 'fin_mgr' }) === true, 'المدير المالي بيشوف ربح العربية');
  ok(TM.canSeeProfit({ role: 'accountant' }) === false, 'المحاسب العادي ما يشوفش ربح العربية');
  ok(TM.canSeeProfit({ role: 'operations' }) === false, 'الأوبريشن ما يشوفش ربح العربية');
  console.log('money-routes: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
