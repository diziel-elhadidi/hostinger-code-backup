'use strict';
// test/partyroles.test.cjs — WP-01: مصفوفة صلاحيات الأدوار + عمولة الوكيل على طلبه
// بيشتغل على قاعدة فاضية في .testdata (زي money-gates) — مش على test ولا prod.
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.PARTYROLES_TEST_DIR || path.join(__dirname, '..', '.testdata-pr');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) },
};

const PR = require('../partyroles');
const AC = require('../agentcomm');
let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); } };

// ---- ١) مصفوفة الأدوار: كل دور بياخد اللي يخصه بس ----
const owner = PR.permsFor('owner', {});
ok(owner.fleet === true && owner.request === false && owner.approve_truck === false, 'المالك: أسطول بدون طلب نقل أو موافقة عربية', owner);
const client = PR.permsFor('client', {});
ok(client.request === true && client.approve_truck === true && client.fleet === false && client.quote === false, 'العميل: طلب وموافقة عربية بدون أسطول', client);
const agent = PR.permsFor('agent', {});
ok(agent.request === true && agent.fleet === true && agent.approve_truck === false, 'الوكيل: طلب نقل + أسطول بدون موافقة عربية', agent);
const drv = PR.permsFor('driver', {});
ok(drv.request === false && drv.accounts === false, 'السائق: مفيش طلبات ولا فلوس', drv);

// ---- ٢) ملف الحساب بيقفل/يفتح في حدود الدور ----
ok(PR.permsFor('client', { request: false }).request === false, 'إقفال صريح للطلب على العميل بيتنفذ');
ok(PR.permsFor('owner', { request: true }).request === false, 'صاحب الحساب ماياخدش صلاحية برّه دوره (مالك بطلب نقل)');
ok(PR.permsFor('client', { fleet: true }).fleet === false, 'صلاحية برّه الدور مرفوضة (عميل بأسطول)');
ok(PR.permsFor('client', { accounts: true }).accounts === true, 'الفلوس (accounts) صريحة: مكتوبة = مسموح');
ok(PR.permsFor('client', {}).accounts === false, 'الفلوس (accounts) صريحة: غايبة = ممنوع');
ok(PR.permsFor('owner', { trusted: true }).trusted === false, 'الآجل للعميل بس مش للمالك');
ok(PR.permsFor('client', { trusted: 'نعم' }).trusted === true, 'الآجل للعميل المعتمد');

// ---- ٣) العضو مش أكتر من دوره ----
const mem = PR.permsFor('client', { member: true, request: true, fleet: true });
ok(mem.request === true && mem.fleet === false && mem.owner === false, 'العضو: اللي المفوَّض فعّله له وفي حدود الدور', mem);

// ---- ٤) عمولة الوكيل على طلبه (قرار محمد 2026-12-20) ----
const offer = { code: 'ORD-1', agent_code: 'AG-001', agent_pct: 2 };
const op = { code: 'OP-1', offer: 'ORD-1', supplier_price: 10000, s_cur: 'EGP' };
const c1 = AC.ofOperation(op, offer);
ok(c1 && c1.amount === 200 && c1.base === 10000 && c1.agent === 'AG-001', 'عمولة ٢٪ على تكلفة ١٠٠٠٠ = ٢٠٠', c1);
ok(AC.ofOperation({ code: 'OP-2', offer: 'ORD-2', supplier_price: 5000 }, { code: 'ORD-2' }) === null, 'طلب مش بتاع وكيل: مفيش عمولة');
ok(AC.ofOperation(op, { code: 'ORD-1', agent_code: 'AG-001', agent_pct: 0 }) === null, 'نسبة صفر: مفيش عمولة');
ok(AC.ofOperation({ code: 'OP-3', offer: 'ORD-1', sinv: 4000 }, offer).amount === 80, 'لو التكلفة مش متسعّرة بتيجي من فاتورة المورد (sinv)');

console.log('\nنجح ' + pass + ' · فشل ' + fail);
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
