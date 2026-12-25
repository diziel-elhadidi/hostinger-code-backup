'use strict';
// test/trip-split-87-8-5.test.js — محرك تقسيم السعر: إداري ٣٪ فوق السعر · ٥٪ عمولة ديزل · ٢٪ وكيل من نصيب ديزل،
//   والتأمين بيتخصم من السعر قبل التوزيع.
//   محدّث ٢٥ ديسمبر ٢٠٢٦ على قرار محمد (رسالة 250146681): النموذج بقى ٣ فوق السعر / ٥ / ٢ من نصيب ديزل،
//   بعد ما كان ١٢٪ جوّه السعر / ٥ / ٣. التيست ده كان بيقيس القديم فاتغيّر أرقامه على الجديد.
//   محدّث ٢١ ديسمبر ٢٠٢٦ على قرار محمد المنفَّذ (٨٠/١٢/٥/٣) — كان قبل كده ٨٧/٨/٥ (٣ إداري + ٥ عمولة + ٥ وكيل).
//   المطلوب: pricelayer هو المصدر الوحيد، وtripsplit.js بقى طبقة عرض بتنده عليه — مفيش نسبة متكررة فيه.
//   node test/trip-split-87-8-5.test.js
//   بره شجرة النشر (envguard): mkdir -p /tmp/dz-test-8785 && touch /tmp/dz-test-8785/.drill && touch ../.dz-test-env
//   وبعدين: DATA_DIR=/tmp/dz-test-8785 node test/trip-split-87-8-5.test.js   → ٢٥/٢٥ أخضر
require('./_harness').prepare('tripsplit8785');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const PL = require('../pricelayer');
const TS = require('../tripsplit');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(+a - +b) < 0.005;

const r = PL.ratesFor('single');
ok(near(r.admin_pct, 0.03), 'نسبة الإداري ٣٪ (فوق السعر) من pricelayer', r.admin_pct);
ok(near(r.comm_pct, 0.05), 'نسبة عمولة ديزل ٥٪ من pricelayer', r.comm_pct);
ok(near(r.agent_pct, 0.02), 'نسبة الوكيل ٢٪ من pricelayer', r.agent_pct);

// نقلة ١٠٬٠٠٠ من غير تأمين
const a = PL.splitPrice(10000, 'single');
ok(a && a.ok === true, 'splitPrice(10000) بترجع ok');
ok(near(a.cost_budget, 9500), 'العربية بتاخد ٩٬٥٠٠ (السعر − ٥٪ عمولة، مفيش خصم إداري)', a && a.cost_budget);
ok(near(a.dizel_take, 600), 'صافي ديزل ٦٠٠ (٣٠٠ إداري + ٥٠٠ عمولة − ٢٠٠ وكيل)', a && a.dizel_take);
ok(near(a.agent, 200), 'عمولة الوكيل ٢٠٠ (من نصيب ديزل)', a && a.agent);
ok(near(a.admin, 300) && near(a.comm, 500), 'الإداري ٣٠٠ والعمولة ٥٠٠', a && [a.admin, a.comm]);
ok(near(a.invoice, 10300), 'فاتورة العميل ١٠٬٣٠٠ (السعر + ٣٪ إداري فوقه)', a && a.invoice);

// نفس النقلة بتأمين ٢٬٠٠٠ — بيتخصم قبل التوزيع
const b = PL.splitPrice(10000, 'single', null, 2000);
ok(b && b.ok === true, 'splitPrice(10000, تأمين ٢٠٠٠) بترجع ok');
ok(near(b.base, 8000), 'الوعاء بعد التأمين ٨٬٠٠٠', b && b.base);
ok(near(b.cost_budget, 7600), 'العربية بتاخد ٧٬٦٠٠', b && b.cost_budget);
ok(near(b.dizel_take, 480), 'صافي ديزل ٤٨٠', b && b.dizel_take);
ok(near(b.agent, 160), 'عمولة الوكيل ١٦٠', b && b.agent);
ok(near(b.admin, 240) && near(b.comm, 400), 'الإداري ٢٤٠ والعمولة ٤٠٠', b && [b.admin, b.comm]);

// النسبة الخاصة لنقلة واحدة بتدخل من نفس الباب (ratesOverride)
const c = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.03, comm_pct: 0.05, agent_pct: 0.02 });
ok(c && c.ok === true && near(c.agent, 200) && near(c.cost_budget, 9500), 'ratesOverride: وكيل ٢٪ → ٢٠٠ والعربية ٩٬٥٠٠', c && [c.agent, c.cost_budget]);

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
ok(t1 && near(t1.truck_take, 9500) && near(t1.diesel_net, 600) && near(t1.agent_commission, 200) && near(t1.client_account, 10300), 'tripsplit.calc(10000): عربية ٩٬٥٠٠ · ديزل ٦٠٠ · وكيل ٢٠٠ · العميل ١٠٬٣٠٠', t1 && [t1.truck_take, t1.diesel_net, t1.agent_commission, t1.client_account]);
ok(t1 && t1.check === true, 'السطور بتجمع: الوعاء − إداري − عمولة − وكيل = اللي العربية بتاخده');
const t2 = TS.calc(10000, null, 2000);
ok(t2 && near(t2.truck_take, 7600) && near(t2.diesel_net, 480) && near(t2.agent_commission, 160) && near(t2.client_account, 10240), 'tripsplit.calc(10000, تأمين ٢٠٠٠): عربية ٧٬٦٠٠ · ديزل ٤٨٠ · وكيل ١٦٠ · العميل ١٠٬٢٤٠ (٣٪ على الوعاء بعد التأمين)', t2 && [t2.truck_take, t2.diesel_net, t2.agent_commission, t2.client_account]);
ok(t2 && t2.check === true, 'السطور بتجمع مع التأمين كمان');
const lf = TS.linesFor('T-TEST', 10000, 2000);
ok(lf && lf.lines.length >= 6 && lf.lines.some(x => x.k === 'insurance' && near(x.amount, 2000)), 'linesFor بيرجّع سطر التأمين بقيمته');

console.log(fails ? '\nFAILED trip-split-87-8-5 — ' + fails + '/' + checks : '\nOK trip-split-87-8-5 — ' + checks + '/' + checks + ' فحص: التوزيع ٣ فوق السعر/٥/٢ والتأمين قبل التوزيع، والمصدر الواحد pricelayer');
process.exit(fails ? 1 : 0);
