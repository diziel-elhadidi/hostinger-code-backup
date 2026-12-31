'use strict';
// test/trip-split-87-8-5.test.js — محرك تقسيم السعر: إداري فوق السعر · عمولة ديزل · وكيل من نصيب ديزل،
//   والتأمين بيتخصم من السعر قبل التوزيع.
//
//   ⚠️ الأرقام هنا **مش مكتوبة بالإيد**: كلها بتتقرا من `ratedefaults.js` (RD) — نفس المصدر اللي
//   pricelayer بيقرا منه. القرار اتغيّر مرتين (٨٧/٨/٥ → ٨٠/١٢/٥/٣ → ٣ فوق السعر/٢٠/٢)، وكل مرة
//   التيست كان بيقع لأنه كان فيه أرقام قديمة مكتوبة. من ٢٥ ديسمبر ٢٠٢٦ التيست بيحسب المتوقع من النسب
//   السارية، فأي قرار جديد بيمشي لوحده.
//   السبب في السطر ده: `splitPrice` نفسها بتقرا من `ratesFor()` اللي بيدمج إعدادات مخزّنة فوق
//   الافتراضي، فالتيست بيثبت **العلاقة** (الوعاء × النسبة) مش رقم قرار واحد بعينه.
//
//   node test/trip-split-87-8-5.test.js
//   بره شجرة النشر (envguard): mkdir -p /tmp/dz-test-8785 && touch /tmp/dz-test-8785/.drill && touch ../.dz-test-env
//   وبعدين: DATA_DIR=/tmp/dz-test-8785 node test/trip-split-87-8-5.test.js
require('./_harness').prepare('tripsplit8785');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const PL = require('../pricelayer');
const TS = require('../tripsplit');
const RD = require('../ratedefaults');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(+a - +b) < 0.005;
const r2 = (n) => +(Math.round(+n * 100) / 100).toFixed(2);

// النسب السارية (من الكود، مش من القرار المكتوب)
const ADMIN = RD.DEFAULT_ADMIN_ON_TOP_PCT, COMM = RD.DEFAULT_COMM_PCT, AGENT = RD.DEFAULT_AGENT_PCT;

const r = PL.ratesFor('single');
ok(near(r.admin_pct, ADMIN), 'نسبة الإداري = الافتراضي الساري (' + ADMIN + ') من pricelayer', r.admin_pct);
ok(near(r.comm_pct, COMM), 'نسبة عمولة ديزل = الافتراضي الساري (' + COMM + ') من pricelayer', r.comm_pct);
ok(near(r.agent_pct, AGENT), 'نسبة الوكيل = الافتراضي الساري (' + AGENT + ') من pricelayer', r.agent_pct);

// المتوقع محسوب من النسب: الوعاء × النسبة، والعربية = الوعاء − العمولة، وديزل = إداري + عمولة − وكيل
const P = 10000;
const B1 = P;
const owner1 = r2(B1 * RD.DEFAULT_TRUCK_PCT), ins1 = r2(B1 * RD.DEFAULT_INSURANCE_RESERVE_PCT);
const admin1 = r2(B1 * r.admin_pct), agent1 = r2(B1 * r.agent_pct);
const comm1 = r2(P - owner1 - ins1 - agent1), dizel1 = r2(comm1 + admin1), inv1 = r2(P + admin1);
const cost1 = owner1;

const a = PL.splitPrice(P, 'single');
ok(a && a.ok === true, 'splitPrice(10000) بترجع ok');
ok(near(a.cost_budget, cost1), 'المالك بياخد سعره كامل = ' + cost1, a && a.cost_budget);
ok(near(a.insurance_reserved, ins1), 'التأمين المحجوز ١٣٪ × B = ' + ins1, a && a.insurance_reserved);
ok(near(a.dizel_take, dizel1), 'صافي ديزل = العمولة + الإداري = ' + dizel1, a && a.dizel_take);
ok(near(a.agent, agent1), 'عمولة الوكيل = ' + agent1, a && a.agent);
ok(near(a.admin, admin1) && near(a.comm, comm1), 'الإداري ' + admin1 + ' والعمولة ' + comm1, a && [a.admin, a.comm]);
ok(near(a.invoice, inv1), 'فاتورة العميل = السعر + الإداري فوقه = ' + inv1, a && a.invoice);
ok(near(a.cost_budget + a.insurance_reserved + a.agent + a.dizel_take, inv1), 'المالك + التأمين + الوكيل + ديزل = سعر العميل', a && [a.cost_budget, a.insurance_reserved, a.agent, a.dizel_take]);

// نفس النقلة بتأمين مكتوب — القسط المكتوب بيكسب على نسبة الـ١٣٪، وبيفضل جوّه سعر العميل
const INS = 2000;
const comm2 = r2(P - owner1 - INS - agent1), dizel2 = r2(comm2 + admin1), inv2 = r2(P + admin1);
const cost2 = owner1, agent2 = agent1;

const b = PL.splitPrice(P, 'single', null, INS);
ok(b && b.ok === true, 'splitPrice(10000, تأمين ' + INS + ') بترجع ok');
ok(near(b.base, inv2), 'اللي قبل الضريبة = السعر + الإداري = ' + inv2, b && b.base);
ok(near(b.cost_budget, cost2), 'المالك ما اتغيّرش بالقسط = ' + cost2, b && b.cost_budget);
ok(near(b.insurance_reserved, INS), 'القسط المكتوب ' + INS + ' هو المحجوز', b && b.insurance_reserved);
ok(near(b.dizel_take, dizel2), 'صافي ديزل ' + dizel2, b && b.dizel_take);
ok(near(b.agent, agent2), 'عمولة الوكيل ' + agent2, b && b.agent);
ok(near(b.admin, admin1) && near(b.comm, comm2), 'الإداري ' + admin1 + ' والعمولة ' + comm2, b && [b.admin, b.comm]);

// النسبة الخاصة لنقلة واحدة بتدخل من نفس الباب (ratesOverride) — الإداري بيتقرا منها، والعمولة بقت من الباقي
const c = PL.splitPrice(P, 'single', null, 0, { admin_pct: ADMIN, comm_pct: 0.05, agent_pct: AGENT });
ok(c && c.ok === true && near(c.cost_budget, owner1) && near(c.agent, agent1) && near(c.admin, r2(P * ADMIN)),
  'ratesOverride: المالك ' + owner1 + ' والوكيل ' + agent1 + ' زي ما هما، الإداري ' + r2(P * ADMIN), c && [c.comm, c.cost_budget, c.agent]);

// حماية: تأمين أكبر من السعر مرفوض قبل أي توزيع
const d = PL.splitPrice(1000, 'single', null, 2000);
ok(d && d.ok === false && d.code === 'INSURANCE_OVER_PRICE', 'تأمين أكبر من السعر → مرفوض', d && d.code);

// tripsplit بقى طبقة عرض: بياخد من pricelayer ومفيهوش نسبة مكتوبة
const src = fs.readFileSync(path.join(ROOT, 'tripsplit.js'), 'utf8');
ok(/require\('\.\/pricelayer'\)/.test(src), 'tripsplit.js بينده pricelayer');
ok(/PL\.splitPrice\(/.test(src), 'tripsplit.js بيحسب بـPL.splitPrice');
ok(!/admin_fee_pct:\s*0?\.0[0-9]/.test(src) && !/diesel_margin_pct:\s*0?\.0[0-9]/.test(src), 'مفيش نسبة مكتوبة جوّه tripsplit.js');

// نفس الحساب من واجهة tripsplit (اللي /api/trip-split وشاشة فلوس العربية بيقروا منها)
const t1 = TS.calc(P, null, 0);
ok(t1 && near(t1.truck_take, cost1) && near(t1.diesel_net, dizel1) && near(t1.agent_commission, agent1) && near(t1.client_account, inv1),
  'tripsplit.calc(' + P + '): عربية ' + cost1 + ' · ديزل ' + dizel1 + ' · وكيل ' + agent1 + ' · العميل ' + inv1, t1 && [t1.truck_take, t1.diesel_net, t1.agent_commission, t1.client_account]);
ok(t1 && t1.check === true, 'السطور بتجمع: الوعاء − إداري − عمولة − وكيل = اللي العربية بتاخده');
const t2 = TS.calc(P, null, INS);
ok(t2 && near(t2.truck_take, cost2) && near(t2.diesel_net, dizel2) && near(t2.agent_commission, agent2) && near(t2.client_account, inv2),
  'tripsplit.calc(' + P + ', تأمين ' + INS + '): عربية ' + cost2 + ' · ديزل ' + dizel2 + ' · وكيل ' + agent2 + ' · العميل ' + inv2, t2 && [t2.truck_take, t2.diesel_net, t2.agent_commission, t2.client_account]);
ok(t2 && t2.check === true, 'السطور بتجمع مع التأمين كمان');
const lf = TS.linesFor('T-TEST', P, INS);
ok(lf && lf.lines.length >= 6 && lf.lines.some(x => x.k === 'insurance' && near(x.amount, INS)), 'linesFor بيرجّع سطر التأمين بقيمته');

console.log(fails ? '\nFAILED trip-split-87-8-5 — ' + fails + '/' + checks : '\nOK trip-split-87-8-5 — ' + checks + '/' + checks + ' فحص: التوزيع محسوب من النسب السارية في ratedefaults (' + ADMIN + '/' + COMM + '/' + AGENT + ') والتأمين قبل التوزيع، والمصدر الواحد pricelayer');
process.exit(fails ? 1 : 0);
