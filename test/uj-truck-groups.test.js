'use strict';
// ============================================================================
// UJ-AGENT-10 · UJ-AGENT-11 · UJ-TRUCK-17 · UJ-TRUCK-18
//   فصل «عربياتي» عن «عربيات الغير» في حساب العربية، سجل الأعطال، ودفعة الصيانة على العربية.
//   node test/uj-truck-groups.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujtruck');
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
const CA = require('../caracct');
const TD = require('../truckdefects');
const AA = require('../appapi');
AA.ensureTables();   // جداول truck_agents / agent_owner_links / repair_payments بتتعمل هنا

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

// وكيل له طرف خاص + مالك تاني بيدير له عربيته
const AGP = D.insert('parties', { name: 'وكيل أسطول', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000701', is_test: 0 }, 'test');
const OWN_P = D.insert('parties', { name: 'أسطول الوكيل الخاص', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000702', is_test: 0 }, 'test');
const OTH = D.insert('parties', { name: 'مالك تاني', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000703', is_test: 0 }, 'test');
try { D.db.prepare('ALTER TABLE agents ADD COLUMN own_party TEXT'); } catch (e) {}
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,own_party) VALUES(?,?,?,?,?,?)").run('AG-FL', 'وكيل أسطول', '01000000701', 'نشط', 'عام', OWN_P);

const T_MINE = D.insert('trucks', { head_plate: 'أ ب ج 1001', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: OWN_P, owner1: OWN_P, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const T_OTHER = D.insert('trucks', { head_plate: 'د هـ و 1002', type: 'تريلا قلاب', body_type: 'قلاب', tons: 25, supplier: OTH, owner1: OTH, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
// العربية التانية بيديرها الوكيل لمالكها — لازم رابط مالك مفعّل مع الوكيل، زي الإنتاج
try { D.db.prepare("INSERT INTO agent_owner_links(agent,party,initiated_by,status,created_at) VALUES(?,?,'owner','active',?)").run('AG-FL', OTH, D.now()); } catch (e) {}
try { D.db.prepare("INSERT INTO truck_agents(truck,agent,party,status,created_at) VALUES(?,?,?,'active',?)").run(T_OTHER, 'AG-FL', OTH, D.now()); } catch (e) {}
try { D.db.prepare("INSERT INTO truck_agent_links(truck,agent_party,kind,status,created_at) VALUES(?,?,'ملك غيره','نشط',?)").run(T_OTHER, 'AG-FL', D.now()); } catch (e) {}

const h = D.hashPw('Pw123456!');
const uAgent = D.db.prepare('SELECT * FROM users WHERE id=?').get(Number(D.db.prepare("INSERT INTO users(username,name,role,party,salt,hash,active,must_change,perms) VALUES(?,?,'agent',?,?,?,1,0,?)").run('ag-fl', 'ag-fl', OWN_P, h.salt, h.hash, '{}').lastInsertRowid));

const today = new Date().toISOString().slice(0, 10);

(async () => {
// ---------- UJ-AGENT-10 ----------
await t('UJ-AGENT-10 عربية الوكيل الخاصة بتقع في مجموعة «عربياتي»', () => {
  ok(CA.groupOf('agent', OWN_P, T_MINE) === 'own', 'عربية الوكيل مش own: ' + CA.groupOf('agent', OWN_P, T_MINE));
});

await t('UJ-AGENT-10 عربية مالك تاني بتقع في «عربيات الغير»', () => {
  ok(CA.groupOf('agent', OWN_P, T_OTHER) === 'managed', 'عربية الغير مش managed: ' + CA.groupOf('agent', OWN_P, T_OTHER));
});

await t('UJ-AGENT-10 كشف حساب العربية بيقول كل رقم على أنهي مجموعة + فلتر مستقل', () => {
  const all = CA.summary({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31' });
  ok(all.trucks.length === 2, 'عدد العربيات في الكشف: ' + all.trucks.length);
  ok(all.trucks.every((x) => x.group && x.group_label), 'فيه عربية من غير مجموعة');
  const own = CA.summary({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31', group: 'own' });
  ok(own.trucks.length === 1 && own.trucks[0].truck === T_MINE, 'فلتر «عربياتي» رجّع ' + own.trucks.map((x) => x.truck).join(','));
  const managed = CA.summary({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31', group: 'managed' });
  ok(managed.trucks.length === 1 && managed.trucks[0].truck === T_OTHER, 'فلتر «عربيات الغير» غلط');
});

// ---------- UJ-AGENT-11 ----------
await t('UJ-AGENT-11 كل مبلغ مربوط بمجموعته — مجموع المجموعتين = الإجمالي', () => {
  CA.add({ side: 'agent', code: OWN_P, body: { truck: T_MINE, kind: 'expense', category: 'وقود', amount: 1000, date: today }, bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) });
  CA.add({ side: 'agent', code: OWN_P, body: { truck: T_OTHER, kind: 'expense', category: 'وقود', amount: 400, date: today }, bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) });
  const s = CA.summary({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31' });
  ok(s.groups && s.groups.own && s.groups.managed, 'مفيش تجميع للمجموعات');
  ok(s.groups.own.totals.expenses === 1000, 'مصروف عربياتي: ' + s.groups.own.totals.expenses);
  ok(s.groups.managed.totals.expenses === 400, 'مصروف عربيات الغير: ' + s.groups.managed.totals.expenses);
  ok(s.total.expenses === 1400, 'الإجمالي مش مجموع المجموعتين: ' + s.total.expenses);
  const l = CA.list({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31' });
  ok(l.every((e) => e.group && e.group_label), 'قيد من غير مجموعة في القايمة');
});

// ---------- UJ-TRUCK-17 ----------
await t('UJ-TRUCK-17 سجل عطل كامل: نوع، تاريخ، ورشة، تكلفة، حالة، مرفق', () => {
  const r = TD.add({ side: 'agent', code: OWN_P, body: { truck: T_MINE, kind: 'فرامل', date: today, workshop: 'ورشة النور', cost: 2500, status: 'قيد الإصلاح', note: 'تيل فرامل' }, bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) });
  ok(r.id && r.defect, 'العطل ما اتسجلش');
  const d = r.defect;
  ok(d.kind === 'فرامل' && d.workshop === 'ورشة النور' && d.cost === 2500 && d.status === 'قيد الإصلاح' && d.date === today, 'حقول العطل ناقصة: ' + JSON.stringify(d));
  const l = TD.list({ side: 'agent', code: OWN_P, truck: T_MINE });
  ok(l.length === 1 && l[0].id === r.id, 'العطل مش في السجل');
});

await t('UJ-TRUCK-17 العطل على عربيات المالك/الوكيل هو بس — عربية مش على حسابه ممنوعة', () => {
  let thrown = null;
  try { TD.add({ side: 'agent', code: OWN_P, body: { truck: 'TR-NOT-MINE', kind: 'موتور', date: today }, bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) }); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 404, 'العطل اتسجل على عربية مش على حسابه');
});

await t('UJ-TRUCK-17 مرفق العطل لازم يكون على نفس العربية', () => {
  let thrown = null;
  try { TD.add({ side: 'agent', code: OWN_P, body: { truck: T_MINE, kind: 'كهرباء', date: today, attachment_id: 999999 }, bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) }); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 400, 'مرفق مش على العربية عدّى');
});

// ---------- UJ-TRUCK-18 ----------
await t('UJ-TRUCK-18 دفعة الصيانة بتتحسب على العربية وبتظهر في كشفها', () => {
  D.db.prepare('INSERT INTO repair_payments(truck,date,workshop,description,amount,status,by_kind,by_code,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(T_MINE, today, 'ورشة النور', 'فرامل', 700, 'مدفوع', 'agent', AGP, D.now());
  const s = CA.summary({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31' });
  const row = s.trucks.find((x) => x.truck === T_MINE);
  ok(row && row.expenses.repairs === 700, 'دفعة الصيانة مش في الكشف: ' + JSON.stringify(row && row.expenses));
  ok(row.expenses.total >= 700, 'الإجمالي مش شامل الصيانة');
  ok(row.expenses.defects === 2500, 'تكلفة العطل مش في الكشف: ' + row.expenses.defects);
});

await t('UJ-TRUCK-18 العطل ودفعة الصيانة مايتحسبوش مرتين — الدفعة المربوطة بالعطل بتحل مكان تكلفته', async () => {
  const r = TD.add({ side: 'agent', code: OWN_P, body: { truck: T_MINE, kind: 'كهرباء', date: today, workshop: 'ورشة الكهرباء', cost: 900, status: 'تم الإصلاح' }, bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) });
  const before = CA.summary({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31' }).trucks.find((x) => x.truck === T_MINE).expenses;
  ok(before.defects >= 900, 'تكلفة العطل مش محسوبة قبل الدفعة: ' + before.defects);
  const totalBefore = before.total;
  // دفعة صيانة مربوطة بالعطل: الفلوس تتحسب من الدفعة، والعطل يبقى مرجع
  D.db.prepare('INSERT INTO repair_payments(truck,date,workshop,description,amount,status,by_kind,by_code,created_at,breakdown_id) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(T_MINE, today, 'ورشة الكهرباء', 'كهرباء', 900, 'مدفوع', 'agent', OWN_P, D.now(), r.id);
  const after = CA.summary({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31' }).trucks.find((x) => x.truck === T_MINE).expenses;
  ok(after.defects === before.defects - 900, 'العطل المربوط لسه بيتحسب في سجل الأعطال: ' + after.defects + ' (قبل ' + before.defects + ')');
  ok(after.repairs === before.repairs + 900, 'الدفعة مش محسوبة: ' + after.repairs);
  ok(after.total === totalBefore, 'الإجمالي اتغيّر — نفس الفلوس اتحسبت مرتين: ' + after.total + ' vs ' + totalBefore);
});

await t('UJ-TRUCK-18 دفعة الصيانة على عربيات الغير ممنوعة للوكيل (403 من الراوت)', async () => {
  let out = null, code = 200;
  const ctx = {
    req: { url: '/api/agent/repair-payments', headers: {} }, res: {}, url: new URL('http://x/api/agent/repair-payments'), p: ['agent', 'repair-payments'], method: 'POST', u: uAgent,
    send: (r, c, b) => { out = b; code = c; },
    readBody: async () => ({ truck: T_OTHER, workshop: 'ورشة تانية', amount: 500, status: 'غير مدفوع', date: today }),
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }),
  };
  try { await AA.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  ok(code === 403, 'الدفعة على عربية الغير عدّت: ' + code + ' ' + JSON.stringify(out).slice(0, 200));
  ok(/عربيات الغير/.test((out && out.error) || ''), 'رسالة الرفض مش واضحة: ' + (out && out.error));
});

await t('UJ-TRUCK-18 دفعة الصيانة على عربية الوكيل نفسه مسموحة', async () => {
  let out = null, code = 200;
  const ctx = {
    req: { url: '/api/agent/repair-payments', headers: {} }, res: {}, url: new URL('http://x/api/agent/repair-payments'), p: ['agent', 'repair-payments'], method: 'POST', u: uAgent,
    send: (r, c, b) => { out = b; code = c; },
    readBody: async () => ({ truck: T_MINE, workshop: 'ورشة النور', amount: 300, status: 'مدفوع', date: today }),
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }),
  };
  try { await AA.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  ok(code === 200 && out && out.id, 'الدفعة على عربية الوكيل اتمنعت: ' + code + ' ' + JSON.stringify(out).slice(0, 200));
});

await t('UJ-AGENT-10 فلتر المجموعة شغال على سجل الأعطال ودفعات الصيانة', async () => {
  const mk = (pp) => {
    let out = null, code = 200;
    const ctx = {
      req: { url: '/api/agent/' + pp.join('/'), headers: {} }, res: {}, url: new URL('http://x/api/agent/' + pp.join('/')), p: ['agent', ...pp], method: 'GET', u: uAgent,
      send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}),
      bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }),
    };
    try { return AA.route(ctx).then(() => ({ code, out })); } catch (e) { return Promise.resolve({ code: e.status || 500, out: { error: e.message } }); }
  };
  const d1 = await mk(['truck-defects']);
  ok(d1.code === 200 && Array.isArray(d1.out.defects), 'سجل الأعطال مش راجع: ' + JSON.stringify(d1).slice(0, 200));
  ok(d1.out.defects.every((x) => x.group), 'عطل من غير مجموعة');
  const r1 = await mk(['repair-payments']);
  ok(r1.code === 200 && Array.isArray(r1.out.payments), 'دفعات الصيانة مش راجعة');
  ok(r1.out.payments.every((x) => x.group), 'دفعة من غير مجموعة');
});

await t('UJ-ORG-20 المراجع بيشوف أرقام مجمعة لكل عربية (مش كشف بكل سطر)', async () => {
  const h2 = D.hashPw('Pw123456!');
  const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,party,salt,hash,active,must_change,perms) VALUES('ag-rev','ag-rev','portal',?,?,?,1,0,?)").run(OWN_P, h2.salt, h2.hash, JSON.stringify({ member: true, finance_read: true })).lastInsertRowid);
  const uRev = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  let out = null, code = 200;
  const ctx = { req: { url: '/api/portal/car-entries', headers: {} }, res: {}, url: new URL('http://x/api/portal/car-entries'), p: ['portal', 'car-entries'], method: 'GET', u: uRev,
    send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
  try { await AA.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  ok(code === 200, 'المراجع ما قدرش يفتح الكشف: ' + code + ' ' + JSON.stringify(out).slice(0, 150));
  ok(out.aggregated === true, 'المراجع شاف كشف بكل سطر مش أرقام مجمعة');
  ok(Array.isArray(out.trucks) && out.trucks.every((x) => typeof x.income === 'number'), 'الأرقام المجمعة ناقصة');
});

await t('UJ-TRUCK-18 العطل من غير تكلفة «غير مقيّم» مش صفر', () => {
  TD.add({ side: 'agent', code: OWN_P, body: { truck: T_MINE, kind: 'أخرى', date: today, status: 'مفتوح' }, bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) });
  const row = CA.summary({ side: 'agent', code: OWN_P, from: '2000-01-01', to: '2099-12-31' }).trucks.find((x) => x.truck === T_MINE);
  ok(row.expenses.defects_unpriced >= 1, 'العطل غير المقيّم مش معدود: ' + row.expenses.defects_unpriced);
  ok(row.expenses.defects > 0, 'تكاليف الأعطال المقيّمة اختفت');
});

console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
process.exit(fail ? 1 : 0);
})();
