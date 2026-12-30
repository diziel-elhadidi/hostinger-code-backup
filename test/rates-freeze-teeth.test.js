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
// ٢٨ ديسمبر ٢٠٢٦ — التوقعات على النموذج الحالي (التيست شغال والمنتج اتغيّر، مش ترقيع):
//   القديم كان 12,566 / 8,000 / 200 / 2,166 / 366 (نموذج ٨٧/٨/٥ مع التأمين كنسبة).
//   الحالي: التأمين = القسط المكتوب ٢٬٢٠٠ من حساب العربية · إداري ٣٪ على أجر النقل ·
//   عربية = ٠٫٨٠P − ٢٬٢٠٠ = 8,000 − 2,200 = 5,800 · وكيل ٢٪ = 200 · ديزل = 10,300 − 8,000 − 200 = 2,100.
//   القفل: 5,800 + 2,200 + 200 + 2,100 = 10,300 ✓
const A_WANT = { inv: 10300, owner: 5800, agent: 200, dizel: 2100, admin: 300 };
ok(eq(a, A_WANT), 'أ) بدون snapshot: الفاتورة بالنسب الجديدة (١٠٬٣٠٠ / ٥٬٨٠٠ / ٢٠٠ / ٢٬١٠٠ / ٣٠٠)', JSON.stringify(a));
const noRow = D.db.prepare("SELECT COUNT(*) c FROM op_split WHERE operation='OP-TH-SKIP'").get().c;
ok(Number(noRow) === 0, 'أ) مفيش صف نسب للنقلة دي (اللي بيخليها تتسعّر بالجديد)', noRow);
setCases(OLD); OP('OP-TH-SNAP');
const dbPath = path.join(process.env.DATA_DIR, 'app.db');
const run = cp.spawnSync(process.execPath, [SCRIPT, '--db', dbPath, '--apply'], { encoding: 'utf8' });
ok(run.status === 0, 'ب) سكربت الترحيل اشتغل (snapshot + تغيير الإعدادات)', run.stdout + run.stderr);
try { D.bump(); } catch (e) {}
const b = amt('OP-TH-SNAP');
//   ومع snapshot النسب القديمة (١٢٪ إداري · ٥٪ ديزل · ٣٪ وكيل): إداري 1,200 · عميل 11,200 ·
//   عربية 9,500 − 2,200 = 7,300 · وكيل 300 · ديزل 11,200 − 9,500 − 300 = 1,400 · القفل = 11,200 ✓
const B_WANT = { inv: 11200, owner: 7300, agent: 300, dizel: 1400, admin: 1200 };
ok(eq(b, B_WANT), 'ب) مع snapshot: الفاتورة بالنسب القديمة (١١٬٢٠٠ / ٧٬٣٠٠ / ٣٠٠ / ١٬٤٠٠ / ١٬٢٠٠)', JSON.stringify(b));
ok(!eq(a, b), 'الحالتين مختلفتين — خطوة الـsnapshot هي اللي بتحمي', JSON.stringify({ skipped: a, applied: b }));
console.log('\nRATES-FREEZE-TEETH: ' + (fail ? 'FAILED ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
