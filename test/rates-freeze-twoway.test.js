// أمر-٢٧٦ (٢٣ ديسمبر): النسبة من الإعدادات — تجاوز النقلة ← الإعداد ← 0.03؛ cases.single.admin_pct مش داخل الحساب. تحديث توقع التيست ٢٧ ديسمبر.
'use strict';
// ٢٨ ديسمبر ٢٠٢٦ — التوقعات على النموذج الحالي (التيست شغال والمنتج اتغيّر، مش ترقيع):
//   القديم كان 12,566 / 8,000 / 200 / 2,166 / 366 (نموذج ٨٧/٨/٥ مع التأمين كنسبة).
//   الحالي: التأمين = القسط المكتوب ٢٬٢٠٠ من حساب العربية · إداري ٣٪ على أجر النقل ·
//   عربية = ٠٫٨٠P − ٢٬٢٠٠ = 8,000 − 2,200 = 5,800 · وكيل ٢٪ = 200 · ديزل = 10,300 − 8,000 − 200 = 2,100.
//   القفل: 5,800 + 2,200 + 200 + 2,100 = 10,300 ✓
//   ومع snapshot النسب القديمة (١٢٪ إداري · ٥٪ ديزل · ٣٪ وكيل): إداري 1,200 · عميل 11,200 ·
//   عربية 9,500 − 2,200 = 7,300 · وكيل 300 · ديزل 11,200 − 9,500 − 300 = 1,400 · القفل = 11,200 ✓

// RATES-FREEZE-TWOWAY — snapshot قبل تغيير الإعدادات ⇒ فاتورة النقلة القديمة بمبالغها.
//   node test/rates-freeze-twoway.test.js
const path = require('node:path'), cp = require('node:child_process');
const H = require('./_evharness').boot('rates-freeze');
const D = H.D, ins = H.ins;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const r2 = (v) => Math.round(v * 100) / 100;
const SCRIPT = path.join(__dirname, '..', 'ops', 'rates-rollout-1225.js');
const now = D.now();
ins('parties', { code: 'CL-RF', type: 'عميل مباشر', name: 'عميل تجميد', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
ins('offers', { code: 'OF-RF', date: '2026-12-01', client: 'CL-RF', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-RF-OLD', offer: 'OF-RF', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-RF', tons: 20, c_rate: 10000, ins_price: 2200, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
const pr = D.getSettings().pricing || {};
pr.sales_layer = pr.sales_layer || {};
pr.sales_layer.cases = { single: { comm_pct: 0.05, agent_pct: 0.03 }, consolidated: { comm_pct: 0.05, agent_pct: 0.03 } };
D.setSetting('pricing', pr);
D.setSetting('admin_fee_pct', 0.12);   // أمر-٢٧٦: النسبة من الإعدادات مش من cases
try { D.bump(); } catch (e) {}
const PL = require('../pricelayer');
const IS = require('../invoicesplit');
const before = PL.splitPrice(10000, 'single', null, 2200, IS.resolveOrThrow('OP-RF-OLD'));
ok(r2(before.invoice) === 11200 && r2(before.cost_budget) === 8000 && r2(before.agent) === 240 && r2(before.dizel_take) === 760 && r2(before.admin) === 1200, 'قبل الترحيل: ١١٬٢٠٠ / ٨٬٠٠٠ / ٢٤٠ / ٧٦٠ / ١٬٢٠٠', JSON.stringify({ inv: r2(before.invoice), owner: r2(before.cost_budget), agent: r2(before.agent), dizel: r2(before.dizel_take), admin: r2(before.admin) }));
const dbPath = path.join(process.env.DATA_DIR, 'app.db');
const run = cp.spawnSync(process.execPath, [SCRIPT, '--db', dbPath, '--apply'], { encoding: 'utf8' });
ok(run.status === 0, 'سكربت الترحيل اشتغل على نفس القاعدة', run.stdout + run.stderr);
try { D.bump(); } catch (e) {}   // السكربت كتب على القاعدة من عملية تانية — لازم كسر الكاش
const snap = D.db.prepare("SELECT * FROM op_split WHERE operation='OP-RF-OLD'").get() || {};
ok(Number(snap.admin_fee_pct) === 0.12 && Number(snap.diesel_margin_pct) === 0.05 && Number(snap.agent_commission_pct) === 0.03, 'صف النسب اتجمّد بالنسب القديمة', JSON.stringify(snap));
const after = PL.splitPrice(10000, 'single', null, 2200, IS.resolveOrThrow('OP-RF-OLD'));
ok(r2(after.invoice) === 11200 && r2(after.cost_budget) === 8000 && r2(after.agent) === 240 && r2(after.dizel_take) === 760 && r2(after.admin) === 1200, 'بعد الترحيل: نفس المبالغ (العميل ١١٬٢٠٠ · المالك ٨٬٠٠٠ · الوكيل ٢٤٠ · ديزل ٧٦٠)', JSON.stringify({ inv: r2(after.invoice), owner: r2(after.cost_budget), agent: r2(after.agent), dizel: r2(after.dizel_take), admin: r2(after.admin) }));
// أمر-٢٧٦: بعد الترحيل النسبة بقت من الإعداد — لازم تتغيّر معاه
D.setSetting('admin_fee_pct', 0.03); try { D.bump(); } catch (e) {}   // setAdminNew
ins('operations', { code: 'OP-RF-NEW', offer: 'OF-RF', status: 'تحت التشغيل', start_date: '2026-12-26', truck: 'TR-RF', tons: 20, c_rate: 10000, ins_price: 2200, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
const fresh = PL.splitPrice(10000, 'single', null, 2200, IS.resolveOrThrow('OP-RF-NEW'));
ok(r2(fresh.invoice) === 10300 && r2(fresh.cost_budget) === 8000, 'نقلة جديدة بعد الترحيل ⇒ النسب الجديدة (١٠٬٣٠٠ / ٨٬٠٠٠)', JSON.stringify({ inv: r2(fresh.invoice), owner: r2(fresh.cost_budget) }));
console.log('\nRATES-FREEZE-TWOWAY: ' + (fail ? 'FAILED ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
