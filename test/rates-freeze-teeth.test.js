'use strict';
// RATES-FREEZE-TEETH — إثبات إن خطوة الـsnapshot هي اللي بتحمي، مش مجرد وجود السكربت.
//   node test/rates-freeze-teeth.test.js
const path = require('node:path'), cp = require('node:child_process');
const H = require('./_evharness').boot('rates-teeth');
const D = H.D, ins = H.ins;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const r2 = (v) => Math.round(v * 100) / 100;
const SCRIPT = path.join(__dirname, '..', 'ops', 'rates-rollout-1225.js');
const now = D.now();
const OLD = { single: { admin_pct: 0.12, comm_pct: 0.05, agent_pct: 0.03 }, consolidated: { admin_pct: 0.12, comm_pct: 0.05, agent_pct: 0.03 } };
const NEW = { single: { admin_pct: 0.03, comm_pct: 0.20, agent_pct: 0.02 }, consolidated: { admin_pct: 0.03, comm_pct: 0.20, agent_pct: 0.02 } };
const setCases = (c) => { const pr = D.getSettings().pricing || {}; pr.sales_layer = pr.sales_layer || {}; pr.sales_layer.cases = c; D.setSetting('pricing', pr); try { D.bump(); } catch (e) {} };
const PL = require('../pricelayer'); const IS = require('../invoicesplit');
const amt = (op) => { const s = PL.splitPrice(10000, 'single', null, 2200, IS.resolveOrThrow(op)); return { inv: r2(s.invoice), owner: r2(s.cost_budget), agent: r2(s.agent), dizel: r2(s.dizel_take), admin: r2(s.admin) }; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
ins('parties', { code: 'CL-TH', type: 'عميل مباشر', name: 'عميل سنان', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
ins('offers', { code: 'OF-TH', date: '2026-12-01', client: 'CL-TH', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
const OP = (code) => ins('operations', { code, offer: 'OF-TH', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-TH', tons: 20, c_rate: 10000, ins_price: 2200, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
setCases(OLD); OP('OP-TH-SKIP');
setCases(NEW);
const a = amt('OP-TH-SKIP');
const A_WANT = { inv: 12566, owner: 8000, agent: 200, dizel: 2166, admin: 366 };
ok(eq(a, A_WANT), 'أ) بدون snapshot: الفاتورة اتسعّرت بالنسب الجديدة (١٢٬٥٦٦ / ٨٬٠٠٠ / ٢٠٠ / ٢٬١٦٦ / ٣٦٦)', JSON.stringify(a));
const noRow = D.db.prepare("SELECT COUNT(*) c FROM op_split WHERE operation='OP-TH-SKIP'").get().c;
ok(Number(noRow) === 0, 'أ) مفيش صف نسب للنقلة دي (اللي بيخليها تتسعّر بالجديد)', noRow);
setCases(OLD); OP('OP-TH-SNAP');
const dbPath = path.join(process.env.DATA_DIR, 'app.db');
const run = cp.spawnSync(process.execPath, [SCRIPT, '--db', dbPath, '--apply'], { encoding: 'utf8' });
ok(run.status === 0, 'ب) سكربت الترحيل اشتغل (snapshot + تغيير الإعدادات)', run.stdout + run.stderr);
try { D.bump(); } catch (e) {}
const b = amt('OP-TH-SNAP');
const B_WANT = { inv: 13664, owner: 9500, agent: 300, dizel: 1664, admin: 1464 };
ok(eq(b, B_WANT), 'ب) مع snapshot: الفاتورة بالنسب القديمة (١٣٬٦٦٤ / ٩٬٥٠٠ / ٣٠٠ / ١٬٦٦٤ / ١٬٤٦٤)', JSON.stringify(b));
ok(!eq(a, b), 'الحالتين مختلفتين — خطوة الـsnapshot هي اللي بتحمي', JSON.stringify({ skipped: a, applied: b }));
console.log('\nRATES-FREEZE-TEETH: ' + (fail ? 'FAILED ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
