'use strict';
// COMM-20-MIGRATION — القيمة في الكود مش كفاية لو الإعدادات المخزّنة فيها القديم.
//   node test/comm-pct-20-migration.test.js
const path = require('node:path');
const H = require('./_evharness').boot('comm20mig');
const M = require(path.join(__dirname, '..', 'ops', 'migrations', '2026-12-25-comm-pct-20.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
// القيم القديمة اللي على برود فعلًا: 12 / 5 / 3
H.D.setSetting('pricing', { enabled: true, sales_layer: { enabled: false, cases: { single: { admin_pct: 0.12, comm_pct: 0.05, agent_pct: 0.03 }, consolidated: { admin_pct: 0.12, comm_pct: 0.05, agent_pct: 0.03 } } } });
const dry = M.run({});
ok(dry.ok && dry.dry_run && dry.changes.length === 6, 'المعاينة بتلاقي ٦ تغييرات (٣ حقول × ٢ حالة)', JSON.stringify(dry.changes));
const s0 = (H.D.getSettings().pricing || {});
ok(Number(s0.sales_layer.cases.single.comm_pct) === 0.05, 'المعاينة مابتكتبش حاجة', s0.sales_layer.cases.single.comm_pct);
const ap = M.run({ apply: true });
ok(ap.ok && ap.applied && ap.changes.length === 6, 'الترحيل بيتطبق', JSON.stringify(ap.changes));
const s1 = H.D.getSettings().pricing || {};
ok(Number(s1.sales_layer.cases.single.comm_pct) === 0.20 && Number(s1.sales_layer.cases.consolidated.comm_pct) === 0.20, 'العمولة بقت ٠٫٢٠ في الحالتين', JSON.stringify(s1.sales_layer.cases));
ok(Number(s1.sales_layer.cases.single.agent_pct) === 0.02 && Number(s1.sales_layer.cases.consolidated.agent_pct) === 0.02, 'الوكيل بقى ٠٫٠٢', JSON.stringify(s1.sales_layer.cases));
ok(Number(s1.sales_layer.cases.single.admin_pct) === 0.03 && Number(s1.sales_layer.cases.consolidated.admin_pct) === 0.03, 'الإداري بقى ٠٫٠٣ (قرار 256271767)', JSON.stringify(s1.sales_layer.cases));
const bk = (H.D.getSettings() || {}).__backup_pricing_before_comm20 || {};
ok(Number(((bk.sales_layer || {}).cases || {}).single.comm_pct) === 0.05, 'نسخة القيمة القديمة محفوظة', JSON.stringify(bk).slice(0, 120));
const again = M.run({ apply: true });
ok(again.ok && again.applied === false && again.changes.length === 0, 'الترحيل idempotent — التشغيل التاني مابيكتبش', JSON.stringify(again));
console.log('\nCOMM-20-MIGRATION: ' + (fail ? 'FAILED ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
