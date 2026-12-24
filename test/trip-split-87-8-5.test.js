'use strict';
// test/trip-split-87-8-5.test.js — محرك تقسيم السعر: ٨٠٪ عربية · ١٢٪ إداري · ٥٪ عمولة · ٣٪ وكيل،
//   والتأمين بيتخصم من السعر قبل التوزيع.
//   محدّث ٢١ ديسمبر ٢٠٢٦ على قرار محمد المنفَّذ (٨٠/١٢/٥/٣) — كان قبل كده ٨٧/٨/٥ (٣ إداري + ٥ عمولة + ٥ وكيل).
//   المطلوب: pricelayer هو المصدر الوحيد، وtripsplit.js بقى طبقة عرض بتنده عليه — مفيش نسبة متكررة فيه.
//   node test/trip-split-87-8-5.test.js
require('./_harness').prepare('tripsplit8785');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const PL = require('../pricelayer');
const TS = require('../tripsplit');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(+a - +b) < 0.005;

const r = PL.ratesFor('single');
ok(near(r.admin_pct, 0.12), 'نسبة الإداري ١٢٪ من pricelayer', r.admin_pct);
ok(near(r.comm_pct, 0.05), 'نسبة عمولة ديزل ٥٪ من pricelayer', r.comm_pct);
ok(near(r.agent_pct, 0.03), 'نسبة الوكيل ٣٪ من pricelayer', r.agent_pct);

// نقلة ١٠٬٠٠٠ من غير تأمين
const a = PL.splitPrice(10000, 'single');
ok(a && a.ok === true, 'splitPrice(10000) بترجع ok');
ok(near(a.cost_budget, 8000), 'العربية بتاخد ٨٬٠٠٠', a && a.cost_budget);
ok(near(a.dizel_take, 1700), 'صافي ديزل ١٬٧٠٠ (١٬٢٠٠ إداري + ٥٠٠ عمولة)', a && a.dizel_take);
ok(near(a.agent, 300), 'عمولة الوكيل ٣٠٠', a && a.agent);
ok(near(a.admin, 1200) && near(a.comm, 500), 'الإداري ١٬٢٠٠ والعمولة ٥٠٠', a && [a.admin, a.comm]);
ok(near(a.invoice, 10000), 'فاتورة العميل ١٠٬٠٠٠ (العمولة جوه السعر)', a && a.invoice);

// نفس النقلة بتأمين ٢٬٠٠٠ — بيتخصم قبل التوزيع
const b = PL.splitPrice(10000, 'single', null, 2000);
ok(b && b.ok === true, 'splitPrice(10000, تأمين ٢٠٠٠) بترجع ok');
ok(near(b.base, 8000), 'الوعاء بعد التأمين ٨٬٠٠٠', b && b.base);
ok(near(b.cost_budget, 6400), 'العربية بتاخد ٦٬٤٠٠', b && b.cost_budget);
ok(near(b.dizel_take, 1360), 'صافي ديزل ١٬٣٦٠', b && b.dizel_take);
ok(near(b.agent, 240), 'عمولة الوكيل ٢٤٠', b && b.agent);
ok(near(b.admin, 960) && near(b.comm, 400), 'الإداري ٩٦٠ والعمولة ٤٠٠', b && [b.admin, b.comm]);

// النسبة الخاصة لنقلة واحدة بتدخل من نفس الباب (ratesOverride)
const c = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.03, comm_pct: 0.05, agent_pct: 0.02 });
ok(c && c.ok === true && near(c.agent, 200) && near(c.cost_budget, 9000), 'ratesOverride: وكيل ٢٪ → ٢٠٠ والعربية ٩٬٠٠٠', c && [c.agent, c.cost_budget]);

// حماية: تأمين أكبر من السعر مرفوض قبل أي توزيع
const d = PL.splitPrice(1000, 'single', null, 2000);
ok(d && d.ok === false && d.code === 'INSURANCE_OVER_PRICE', 'تأمين أكبر من السعر → مرفوض', d && d.code);

// tripsplit بقى طبقة عرض: بياخد من pricelayer ومفيهوش نسبة مكتوبة
const src = fs.readFileSync(path.join(ROOT, 'tripsplit.js'), 'utf8');
ok(/require\('\.\/pricelayer'\)/.test(src), 'tripsplit.js بينده pricelayer');
ok(/PL\.splitPrice\(/.test(src), 'tripsplit.js بيحسب بـPL.splitPrice');
ok(!/admin_fee_pct:\s*0?\.0[0-9]/.test(src) && !/diesel_margin_pct:\s*0?\.0[0-9]/.test(src), 'مفيش نسبة مكتوبة جوّه tripsplit.js');

// نفس الحساب من واجهة tripsplit (اللي /api/trip-split وشاشة فلوس العربية بيقروا منها)
const t1 = TS.calc(10000, null, 0);
ok(t1 && near(t1.truck_take, 8100) && near(t1.diesel_net, 1700) && near(t1.agent_commission, 200), 'tripsplit.calc(10000): عربية ٨٬١٠٠ · ديزل ١٬٧٠٠ · وكيل ٢٠٠', t1 && [t1.truck_take, t1.diesel_net, t1.agent_commission]);
ok(t1 && t1.check === true, 'السطور بتجمع: الوعاء − إداري − عمولة − وكيل = اللي العربية بتاخده');
const t2 = TS.calc(10000, null, 2000);
ok(t2 && near(t2.truck_take, 6480) && near(t2.diesel_net, 1360) && near(t2.agent_commission, 160), 'tripsplit.calc(10000, تأمين ٢٠٠٠): عربية ٦٬٤٨٠ · ديزل ١٬٣٦٠ · وكيل ١٦٠', t2 && [t2.truck_take, t2.diesel_net, t2.agent_commission]);
ok(t2 && t2.check === true, 'السطور بتجمع مع التأمين كمان');
const lf = TS.linesFor('T-TEST', 10000, 2000);
ok(lf && lf.lines.length >= 6 && lf.lines.some(x => x.k === 'insurance' && near(x.amount, 2000)), 'linesFor بيرجّع سطر التأمين بقيمته');

console.log(fails ? '\nFAILED trip-split-87-8-5 — ' + fails + '/' + checks : '\nOK trip-split-87-8-5 — ' + checks + '/' + checks + ' فحص: التوزيع ٨٧/٨/٥ والتأمين قبل التوزيع، والمصدر الواحد pricelayer');
process.exit(fails ? 1 : 0);
