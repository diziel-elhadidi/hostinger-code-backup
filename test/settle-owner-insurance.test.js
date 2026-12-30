'use strict';
// ============================================================================
// test/settle-owner-insurance.test.js — ٢٠٢٦-١٢-٣٠
//   قرار محمد ٣٠/١٢ ٩:٤٩ص (عبر main): «نسبة مقطوعة للتأمين ١٣٪ من المالك».
//   القاعدة اللي بيثبتها الفحص:
//     ١) إجمالي العميل مايزيدش قرش بسبب التأمين (التأمين مش بند على الفاتورة).
//     ٢) نصيب المالك ينقص بقيمة القسط بالظبط.
//     ٣) نصيب ديزل مايتأثرش بالتأمين خالص.
//     ٤) الحساب بيتوازن: صافي المالك + التأمين + الوكيل + ديزل = سعر العميل.
//   node test/settle-owner-insurance.test.js
// ============================================================================
const path = require('node:path'); const os = require('node:os'); const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-settleins');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const { settle } = require('../settle');
const R = (o) => Object.fromEntries(Object.entries(o).map(([k, val]) => [k, { value: val }]));
const ratesFor = (ins, agent) => R({ admin_fee_pct: 0.03, agent_commission_pct: agent, insurance_pct: ins, min_diziel_pct: 0.08, vat_rate: 0.14, truck_pct: 0.80, paper_bol_fee: 250, vat_base_mode: 'total' });
const op = (code, P, cost) => ({ code, c_rate: P, s_rate: cost, c_vat: 'لا' });

const cases = [
  { n: '١٠ آلاف · عربية ٨ آلاف · وكيل ٢٪', op: op('T1', 10000, 8000), ins: 0.13, agent: 0.02 },
  { n: '٢٥ ألف · عربية ٢٠ ألف · وكيل ٢٪', op: op('T2', 25000, 20000), ins: 0.13, agent: 0.02 },
  { n: 'تخصيص ٣٥ ألف · عربية ٢٧٬٥٠٠ · وكيل ٢٪', op: op('T3', 35000, 27500), ins: 0.13, agent: 0.02 },
  { n: 'من غير وكيل (٠٪) · ١٨ ألف · عربية ١٤٬٤٠٠', op: op('T4', 18000, 14400), ins: 0.13, agent: 0 },
  { n: 'من غير سعر مورد ⇒ عربية ٨٠٪ من السعر', op: op('T5', 20000, 0), ins: 0.13, agent: 0.02 }
];

for (const c of cases) {
  const withIns = settle(c.op.code, { op: c.op, rates: ratesFor(c.ins, c.agent) });
  const noIns = settle(c.op.code, { op: c.op, rates: ratesFor(0, c.agent) });
  const P = withIns.price, admin = withIns.admin;
  const prem = Math.round(P * c.ins * 100) / 100;
  ok(withIns.subtotal === noIns.subtotal, c.n + ' — إجمالي العميل مااتغيرش بسبب التأمين', withIns.subtotal + ' vs ' + noIns.subtotal);
  ok(withIns.subtotal === Math.round((P + admin) * 100) / 100, c.n + ' — الفاتورة = السعر + الإداري (مفيش بند تأمين)', withIns.subtotal);
  ok(withIns.diesel === noIns.diesel, c.n + ' — نصيب ديزل مايتأثرش بالتأمين', withIns.diesel + ' vs ' + noIns.diesel);
  ok(withIns.owner_insurance === prem, c.n + ' — القسط = ١٣٪ من السعر', withIns.owner_insurance + ' vs ' + prem);
  ok(withIns.truck_net === Math.round((noIns.truck_net - prem) * 100) / 100, c.n + ' — صافي المالك نقص القسط بالظبط', withIns.truck_net + ' vs ' + noIns.truck_net);
  ok(withIns.check === true, c.n + ' — الحساب متوازن', JSON.stringify({ net: withIns.truck_net, ins: withIns.owner_insurance, agent: withIns.agent, diesel: withIns.diesel, P }));
}

// التأمين أكبر من نصيب العربية ⇒ مرفوض برسالة واضحة مش رقم سالب
let rejected = null;
try { settle('T6', { op: op('T6', 10000, 900), rates: ratesFor(0.13, 0.02) }); } catch (e) { rejected = e.code; }
ok(rejected === 'OWNER_INSURANCE_OVER_SHARE', 'تأمين أكبر من نصيب العربية ⇒ رفض OWNER_INSURANCE_OVER_SHARE', rejected);

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
