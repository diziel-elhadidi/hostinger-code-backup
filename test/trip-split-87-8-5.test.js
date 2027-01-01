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
// M-436 (قرار محمد ١ يناير ٢٠٢٧): B = سعر المالك ÷ ٠٫٨٠ · الإداري ٣٪ × B · العميل = B + الإداري ·
//   الوكيل ٢٪ × سعر المالك · ديزل = ٨٪ × B + فرق الوكيل − نصيبها من الفصال · المالك = T − ديزل − تأمين − وكيل.
//   (الصيغ القديمة: العربية = الوعاء − العمولة · ديزل = إداري + عمولة − وكيل · العميل = السعر + الإداري — اتلغت.)
const P = 10000;
const B1 = P;
const OWNER_PRICE = r2(B1 * RD.DEFAULT_TRUCK_PCT);          // ٨٬٠٠٠ — سعر المالك المسجّل
const admin1 = r2(B1 * r.admin_pct);                        // ٣٠٠
const ins1 = r2(B1 * RD.DEFAULT_INSURANCE_RESERVE_PCT);     // ١٬٣٠٠
const agent1 = r2(OWNER_PRICE * r.agent_pct);               // ١٦٠
const dieselRef = r2(r2(B1 * r.comm_pct) + r2(r2(B1 * r.agent_pct) - agent1));   // ٨٤٠
const disc1 = r2(r2(B1 + admin1) - P);                      // ٣٠٠
const dizel1 = r2(dieselRef - r2(disc1 * r.comm_pct));      // ٨١٦
const comm1 = r2(dizel1 - admin1);                          // ٥١٦
const inv1 = r2(P);                                         // T
const cost1 = r2(P - dizel1 - ins1 - agent1);               // ٧٬٧٢٤

const a = PL.splitPrice(P, 'single', OWNER_PRICE);
ok(a && a.ok === true, 'splitPrice(10000) بترجع ok');
ok(near(a.cost_budget, cost1), 'المالك بياخد سعره كامل = ' + cost1, a && a.cost_budget);
ok(near(a.insurance_reserved, ins1), 'التأمين المحجوز ١٣٪ × B = ' + ins1, a && a.insurance_reserved);
ok(near(a.dizel_take, dizel1), 'صافي ديزل = العمولة + الإداري = ' + dizel1, a && a.dizel_take);
ok(near(a.agent, agent1), 'عمولة الوكيل = ' + agent1, a && a.agent);
ok(near(a.admin, admin1) && near(a.comm, comm1), 'الإداري ' + admin1 + ' والعمولة ' + comm1, a && [a.admin, a.comm]);
ok(near(a.invoice, inv1), 'فاتورة العميل = T = ' + inv1 + ' (الإداري جوّه مش فوقه)', a && a.invoice);
ok(near(a.cost_budget + a.insurance_reserved + a.agent + a.dizel_take, inv1), 'المالك + التأمين + الوكيل + ديزل = سعر العميل', a && [a.cost_budget, a.insurance_reserved, a.agent, a.dizel_take]);

// نفس النقلة بتأمين مكتوب — القسط المكتوب بيكسب على نسبة الـ١٣٪، وبيفضل جوّه سعر العميل
// القسط المكتوب لازم يفضل أقل من نصيب ديزل (ممنوع نقلة بدون مكسب) ⇒ ٥٠٠ بدل ٢٬٠٠٠
const INS = 500;
const dizel2 = r2(dizel1 - INS), comm2 = r2(dizel2), inv2 = r2(P);   // مع قسط مكتوب الـwrapper بيرجّع dieselTotal في comm (مش صافي بعد الإداري)
const cost2 = r2(P - dizel2 - INS - agent1), agent2 = agent1;

const b = PL.splitPrice(P, 'single', OWNER_PRICE, INS);
ok(b && b.ok === true, 'splitPrice(10000, تأمين ' + INS + ') بترجع ok');
ok(near(b.base, inv2), 'اللي قبل الضريبة = السعر + الإداري = ' + inv2, b && b.base);
ok(near(b.cost_budget, cost2), 'المالك = الباقي بعد القسط = ' + cost2, b && b.cost_budget);
ok(near(b.insurance_reserved, INS), 'القسط المكتوب ' + INS + ' هو المحجوز', b && b.insurance_reserved);
ok(near(b.dizel_take, dizel2), 'صافي ديزل ' + dizel2, b && b.dizel_take);
ok(near(b.agent, agent2), 'عمولة الوكيل ' + agent2, b && b.agent);
ok(near(b.admin, admin1) && near(b.comm, comm2), 'الإداري ' + admin1 + ' والعمولة ' + comm2, b && [b.admin, b.comm]);

// النسبة الخاصة لنقلة واحدة بتدخل من نفس الباب (ratesOverride) — الإداري بيتقرا منها، والعمولة بقت من الباقي
const c = PL.splitPrice(P, 'single', OWNER_PRICE, 0, { admin_pct: ADMIN, comm_pct: 0.05, agent_pct: AGENT });
// M-436 بنسبة عمولة ٥٪: ديزل = ٥٠٠ + فرق الوكيل ٤٠ − نصيبها من الفصال ١٥ = ٥٢٥ ⇒ المالك = ٨٬٠١٥
ok(c && c.ok === true && near(c.cost_budget, 8015) && near(c.agent, agent1) && near(c.admin, r2(P * ADMIN)),
  'ratesOverride: المالك ٨٬٠١٥ والوكيل ' + agent1 + ' زي ما هما، الإداري ' + r2(P * ADMIN), c && [c.comm, c.cost_budget, c.agent]);

// حماية: تأمين أكبر من السعر مرفوض قبل أي توزيع
const d = PL.splitPrice(1000, 'single', null, 2000);
ok(d && d.ok === false && d.code === 'INSURANCE_OVER_PRICE', 'تأمين أكبر من السعر → مرفوض', d && d.code);

// tripsplit بقى طبقة عرض: بياخد من pricelayer ومفيهوش نسبة مكتوبة
const src = fs.readFileSync(path.join(ROOT, 'tripsplit.js'), 'utf8');
ok(/require\('\.\/pricelayer'\)/.test(src), 'tripsplit.js بينده pricelayer');
ok(/PL\.splitPrice\(/.test(src), 'tripsplit.js بيحسب بـPL.splitPrice');
ok(!/admin_fee_pct:\s*0?\.0[0-9]/.test(src) && !/diesel_margin_pct:\s*0?\.0[0-9]/.test(src), 'مفيش نسبة مكتوبة جوّه tripsplit.js');

// نفس الحساب من واجهة tripsplit (اللي /api/trip-split وشاشة فلوس العربية بيقروا منها)
// M-436: calc مابقتش تشتغل من غير سعر مالك ⇒ بنستخدم splitOf وبنسمّي نفس الحقول اللي الفحوص بتقراها.
const SHIM = (code, ins) => { const x = TS.splitOf({ code: code, client_price: P, supplier_price: OWNER_PRICE, ins_price: ins }, TS.resolve(code));
  return x && x.ok ? { truck_take: x.cost_budget, diesel_net: x.dizel_take, agent_commission: x.agent, client_account: x.invoice, check: Math.round((x.cost_budget + x.dizel_take + (+x.insurance_reserved || 0) + x.agent) * 100) / 100 === Math.round(x.invoice * 100) / 100 } : x; };
const t1 = SHIM('T-TEST', 0);
ok(t1 && near(t1.truck_take, cost1) && near(t1.diesel_net, dizel1) && near(t1.agent_commission, agent1) && near(t1.client_account, inv1),
  'tripsplit.calc(' + P + '): عربية ' + cost1 + ' · ديزل ' + dizel1 + ' · وكيل ' + agent1 + ' · العميل ' + inv1, t1 && [t1.truck_take, t1.diesel_net, t1.agent_commission, t1.client_account]);
ok(t1 && t1.check === true, 'السطور بتجمع: المالك + ديزل + تأمين + وكيل = T بالقرش');
const t2 = SHIM('T-TEST', INS);
ok(t2 && near(t2.truck_take, cost2) && near(t2.diesel_net, dizel2) && near(t2.agent_commission, agent2) && near(t2.client_account, inv2),
  'tripsplit.calc(' + P + ', تأمين ' + INS + '): عربية ' + cost2 + ' · ديزل ' + dizel2 + ' · وكيل ' + agent2 + ' · العميل ' + inv2, t2 && [t2.truck_take, t2.diesel_net, t2.agent_commission, t2.client_account]);
ok(t2 && t2.check === true, 'السطور بتجمع مع التأمين كمان');
// linesFor بسعر صريح من غير سعر مالك بقى يرفض صريح (PRICE-NO-OWNER-COST-BLOCKS) بدل ما يحسب بتوزيع ناقص.
let lfErr = null; try { TS.linesFor('T-TEST', P, INS); } catch (e) { lfErr = e; }
ok(lfErr && lfErr.code === 'SPLIT_INPUT_MISSING', 'linesFor بسعر صريح من غير سعر مالك ⇒ رفض صريح SPLIT_INPUT_MISSING', lfErr && lfErr.code);

console.log(fails ? '\nFAILED trip-split-87-8-5 — ' + fails + '/' + checks : '\nOK trip-split-87-8-5 — ' + checks + '/' + checks + ' فحص: التوزيع محسوب من النسب السارية في ratedefaults (' + ADMIN + '/' + COMM + '/' + AGENT + ') والتأمين قبل التوزيع، والمصدر الواحد pricelayer');
process.exit(fails ? 1 : 0);
