'use strict';
// test/partnerdesk.test.js — مساحة إدارة المالك والوكيل: العزل على السيرفر، وممنوعات الأرقام الحساسة
// التشغيل: DATA_DIR=<مجلد بيانات تيست/تدريب> node test/partnerdesk.test.js
const assert = require('node:assert');
const D = require('../db');
const PD = require('../partnerdesk');
const K = require('../compute');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); }
  catch (e) { fail++; console.log('✗ ' + name + ' — ' + (e && e.message ? e.message : e)); }
}

const stamp = Date.now().toString(36);
const nowISO = () => new Date().toISOString();
// إدخال مباشر بأعمدة قليلة: الاختبار بيهتم بالعزل مش بمحرك الإنشاء الكامل
const ins = (table, cols, vals) => { const q = 'INSERT INTO "' + table + '" (' + cols.map((c) => '"' + c + '"').join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')'; D.db.prepare(q).run(...vals); return vals[0]; };
const mk = (code, type, name) => ins('parties', ['code', 'type', 'name', 'phone', 'status', 'created_at'], [code, type, name, '0100' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0'), 'نشط', nowISO()]);
const user = (role, party, name) => {
  const u = 'u_' + role + '_' + stamp + '_' + Math.floor(Math.random() * 1000);
  const id = Number(D.db.prepare('INSERT INTO users(username,name,role,party,active,perms,created_at) VALUES(?,?,?,?,1,?,?)').run(u, name, role, party, '{}', nowISO()).lastInsertRowid);
  return { id, username: u, role, party, name, perms: '{}' };
};
const truck = (code, plate, supplier) => ins('trucks', ['code', 'head_plate', 'type', 'body_type', 'supplier', 'status', 'approval', 'created_at'], [code, plate, 'تريلا ستارة', 'ستائر', supplier, 'نشط', 'معتمد', nowISO()]);
const op = (code, truckCode) => ins('operations', ['code', 'truck', 'status', 'start_date', 'delivery_date', 's_cur', 's_rate', 'created_at'], [code, truckCode, 'تم التسليم', K.todayISO(), K.todayISO(), 'EGP', 10000, nowISO()]);

const ownerA = mk('T-PDA-' + stamp, 'مالك فرد', 'مالك أ');
const ownerB = mk('T-PDB-' + stamp, 'مالك فرد', 'مالك ب');
const client = mk('T-PDC-' + stamp, 'عميل مباشر', 'عميل');
const truckA = truck('TR-PDA-' + stamp, 'PDA' + stamp.slice(-4), ownerA);
const truckB = truck('TR-PDB-' + stamp, 'PDB' + stamp.slice(-4), ownerB);
op('OP-PDA-' + stamp, truckA);
op('OP-PDB-' + stamp, truckB);
const uA = user('portal', ownerA, 'حساب المالك أ');
const uB = user('portal', ownerB, 'حساب المالك ب');
const uC = user('portal', client, 'حساب عميل');
const agentCode = 'AG-T' + stamp.slice(-4);
ins('agents', ['code', 'name', 'phone', 'status', 'reg_fee', 'trip_pct', 'join_date', 'created_at'], [agentCode, 'وكيل تجربة', '0100000' + stamp.slice(-3), 'نشط', 500, 2, K.todayISO(), nowISO()]);
const uAgent = user('agent', agentCode, 'حساب الوكيل');
const uStaff = user('admin', '', 'مدير');

const deepKeys = (o, acc) => {
  acc = acc || new Set();
  if (o && typeof o === 'object') {
    if (Array.isArray(o)) { for (const x of o) deepKeys(x, acc); return acc; }
    for (const k of Object.keys(o)) { acc.add(k); deepKeys(o[k], acc); }
  }
  return acc;
};
const FORBIDDEN = ['margin', 'commission_pct', 'diesel_profit', 'net_profit', 'bank', 'bank_name', 'bank_account', 'iban', 'wallet'];

t('مالك أ يشوف عربياته بس', () => {
  const d = PD.ownerDesk(uA);
  const codes = d.trucks.map((x) => x.code);
  assert.ok(codes.includes(truckA), 'عربية المالك أ لازم تكون موجودة');
  assert.ok(!codes.includes(truckB), 'عربية مالك تاني ممنوعة');
});

t('مالك ب ما يشوفش عربية مالك أ', () => {
  const d = PD.ownerDesk(uB);
  assert.ok(!d.trucks.some((x) => x.code === truckA));
  assert.ok(d.trucks.some((x) => x.code === truckB));
});

t('نقلات المالك من عربياته بس', () => {
  const d = PD.ownerDesk(uA);
  assert.ok(d.trips.every((x) => x.truck === truckA), 'فيه نقلة مش على عربية المالك');
});

t('مفيش أرقام ديزل الداخلية في رد المالك', () => {
  const keys = deepKeys(PD.ownerDesk(uA));
  const bad = FORBIDDEN.filter((k) => keys.has(k));
  assert.deepStrictEqual(bad, [], 'مفاتيح ممنوعة ظهرت: ' + bad.join(','));
});

t('حساب عميل مالوش شاشة إدارة مالك', () => {
  assert.throws(() => PD.ownerDesk(uC), (e) => e && e.status === 403);
});

t('الوكيل يشوف عربياته وعربيات الغير بموافقتها بس', () => {
  const d = PD.agentDesk(uAgent);
  const own = (d.trucks.own || []).map((x) => x.code);
  const managed = (d.trucks.managed || []).map((x) => x.code);
  assert.ok(!own.includes(truckB) && !managed.includes(truckB), 'عربية مالك بره الوكالة ظهرت');
});

t('مفيش أرقام ديزل الداخلية في رد الوكيل', () => {
  const keys = deepKeys(PD.agentDesk(uAgent));
  const bad = FORBIDDEN.filter((k) => keys.has(k));
  assert.deepStrictEqual(bad, [], 'مفاتيح ممنوعة ظهرت: ' + bad.join(','));
});

t('الوكيل ما ياخدش شاشة المالك والعكس', () => {
  assert.throws(() => PD.agentDesk(uA), (e) => e && e.status === 403);
  assert.throws(() => PD.ownerDesk(uAgent), (e) => e && e.status === 403);
});

t('طلبات الوكيل كعميل: مفيش شراء بشروط الوكيل قبل قرار محمد', () => {
  const d = PD.agentDesk(uAgent);
  assert.strictEqual(d.orders.available, false);
  assert.ok(/قرار/.test(String(d.orders.note || '')), 'لازم الشاشة تقول إنها محتاجة قرار');
});

const routeCtx = (u, p) => ({ u, p, method: 'GET', res: {}, send: () => {}, forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; } });
async function routeTests() {
  const run = async (name, fn) => { try { await fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + ' — ' + (e && e.message ? e.message : e)); } };
  await run('المسار: مالك بوابة يعدي على /api/portal/manage', async () => {
    assert.strictEqual(await PD.route(routeCtx(uA, ['portal', 'manage'])), true);
  });
  await run('المسار: موظف يترفض على /api/portal/manage', async () => {
    await assert.rejects(() => PD.route(routeCtx(uStaff, ['portal', 'manage'])), (e) => e && e.status === 403);
  });
  await run('المسار: وكيل يعدي على /api/agent/manage', async () => {
    assert.strictEqual(await PD.route(routeCtx(uAgent, ['agent', 'manage'])), true);
  });
  await run('المسار: مالك ما يعديش على /api/agent/manage', async () => {
    await assert.rejects(() => PD.route(routeCtx(uA, ['agent', 'manage'])), (e) => e && e.status === 403);
  });
}
routeTests().then(() => {
  console.log('\nPASSED — ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
});
