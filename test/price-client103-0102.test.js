'use strict';
// ============================================================================
// test/price-client103-0102.test.js
// قرار محمد ٢ يناير ٢٠٢٧ (عبر main، رسالة 12:03 ص + 12:05 ص):
//   «العميل بيدفع سعر العربية + ٣٪» · «المالك ٨٠٪ · الوكيل ٢٪ من المالك · ديزل تاخد الباقي
//    وتحاسب التأمين مهما كان المبلغ وتسجله فوق حساب المالك كتكلفة ميتحاسبش عليها»
//   «مصاريف الطريق بند إضافات منفصل عن الـ٣٪»
//
// اللي التيست بيثبته:
//   ١) معامل الـ١٫٢٠ (٢٠٪) اتشال من التسعير — الفرق على سعر العربية = ٣٪ بس.
//   ٢) النقلة المرجعية: ناولون ١٠٠٬٠٠٠ ⇒ عميل ١٠٣٬٠٠٠ · مالك ٨٠٬٠٠٠ · وكيل ١٬٦٠٠ · تأمين ١٣٬٣٩٠ · ديزل ٨٬٠١٠.
//   ٣) التوزيع بيقفل على القرش على ١٠٠ · ١٠٠٬٠٠٠ · ١١٥٬٠٠٠ (الفرق صفر).
//   ٤) التأمين = ١٣٪ × سعر العميل بالجنيه.
//   ٥) تأمين ٢٠٬٠٠٠ ⇒ المالك يفضل ٨٠٬٠٠٠ بالظبط، والتأمين كله على ديزل.
//   ٦) مصاريف طريق ٥٬٠٠٠ ⇒ بند منفصل: إجمالي العميل يزيد ٥٬٠٠٠ بس، والأنصبة ما بتتغيّرش.
//   ٧) مفيش خصم تأمين من حساب المالك في pricelayer (owner_net = نصيبه كامل).
//   ٨) قيمة ٠٫٢٠ قديمة متخزّنة في الإعدادات مابتحركش السعر (clientMarkupPct = الإداري).
//
//   node test/price-client103-0102.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-client103-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok CLIENT103: ' + l); } else { fail++; console.log('x CLIENT103: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 320) : '')); } };
const near = (a, b) => Math.abs(+a - +b) < 0.005;
const D = require(path.join(ROOT, 'db'));
const MR = require(path.join(ROOT, 'moneyrule'));
const RD = require(path.join(ROOT, 'ratedefaults'));
const PL = require(path.join(ROOT, 'pricelayer'));
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const S = { truck_pct: 0.8, insurance_reserve_pct: 0.13, diesel_pct: 0.08, agent_commission_pct: 0.02, admin_fee_pct: 0.03, vat_rate: 0.14, money_pct_basis: 'm436' };

// ---- ١) الافتراضيات: مفيش ٢٠٪
ok('١) افتراضي الفرق على سعر العربية = ٣٪ (كان ٠٫٢٠)', near(RD.DEFAULT_CLIENT_MARKUP_PCT, 0.03), { got: RD.DEFAULT_CLIENT_MARKUP_PCT });

// ---- ٢) النقلة المرجعية: ناولون ١٠٠٬٠٠٠ (مالك ٨٠٬٠٠٠)
const ref = MR.build(100000, { settings: S });
ok('٢) الحساب اشتغل', ref.ok === true, ref);
ok('٣) سعر العميل = ١٠٣٬٠٠٠', near(ref.client_price, 103000), { got: ref.client_price });
ok('٤) المالك = ٨٠٪ × ١٠٠٬٠٠٠ = ٨٠٬٠٠٠', near(ref.owner, 80000), { got: ref.owner });
ok('٥) الوكيل = ٢٪ × المالك = ١٬٦٠٠', near(ref.agent, 1600), { got: ref.agent });
ok('٦) التأمين = ١٣٪ × سعر العميل = ١٣٬٣٩٠', near(ref.insurance_reserve, 13390), { got: ref.insurance_reserve });
ok('٧) ديزل (إجمالي) = الباقي = ٨٬٠١٠', near(ref.diesel, 8010), { got: ref.diesel });
ok('٨) صافي ديزل بعد الإداري ٣٬٠٠٠ = ٥٬٠١٠', near(ref.commission_net, 5010), { got: ref.commission_net });
ok('٩) التوزيع بيقفل على سعر العميل', ref.closes === true && near(r2(ref.owner + ref.insurance_reserve + ref.diesel + ref.agent), ref.client_price), { sum: r2(ref.owner + ref.insurance_reserve + ref.diesel + ref.agent), T: ref.client_price });

// ---- ٣) تلات أحجام: الفرق صفر + العميل = ناولون + ٣٪ بالجنيه
for (const B of [100, 100000, 115000]) {
  const P = r2(B * 0.8);
  const r = MR.build(B, { settings: S });
  const T = r2(B * 1.03);
  ok('١٠) ناولون ' + B + ': العميل = ناولون × ١٫٠٣ = ' + T, r.ok === true && near(r.client_price, T), { got: r.client_price, want: T });
  ok('١١) ناولون ' + B + ': المالك = ٨٠٪ × الناولون = ' + P, near(r.owner, P), { got: r.owner });
  ok('١١ب) ناولون ' + B + ': الوكيل = ٢٪ × نصيب المالك = ' + r2(P * 0.02), near(r.agent, r2(P * 0.02)), { got: r.agent });
  ok('١٢) ناولون ' + B + ': التأمين = ١٣٪ × العميل = ' + r2(r.client_price * 0.13), near(r.insurance_reserve, r2(r.client_price * 0.13)), { got: r.insurance_reserve });
  ok('١٣) ناولون ' + B + ': الأنصبة − العميل = صفر', near(r2(r2(r.owner + r.insurance_reserve) + r.diesel + r.agent), r.client_price), { sum: r2(r2(r.owner + r.insurance_reserve) + r.diesel + r.agent), T: r.client_price });
}

// ---- ٣ب) B = ٨٠٬٠٠٠ (اللي طلبه محمد بالحرف)
const b80 = MR.build(80000, { settings: S });
ok('١٣ب) B ٨٠٬٠٠٠: مالك ٦٤٬٠٠٠ · عميل ٨٢٬٤٠٠ · وكيل ١٬٢٨٠ · تأمين ١٠٬٧١٢ · ديزل ٦٬٤٠٨',
  near(b80.owner, 64000) && near(b80.client_price, 82400) && near(b80.agent, 1280) && near(b80.insurance_reserve, 10712) && near(b80.diesel, 6408),
  { owner: b80.owner, client: b80.client_price, agent: b80.agent, ins: b80.insurance_reserve, diesel: b80.diesel });
ok('١٣ج) B ٨٠٬٠٠٠: الفرق صفر', b80.closes === true && near(r2(r2(b80.owner + b80.insurance_reserve) + b80.diesel + b80.agent), 82400), { sum: r2(r2(b80.owner + b80.insurance_reserve) + b80.diesel + b80.agent) });

// ---- ٤) تأمين ٢٠٬٠٠٠ على النقلة: المالك ما بيتغيّرش
const big = MR.split(103000, 100000, { settings: Object.assign({}, S, { insurance_mode: 'fixed', insurance_fixed_amount: 20000 }) });
ok('١٤) تأمين ٢٠٬٠٠٠: الحساب اشتغل (مفيش رفض — «مهما كان المبلغ»)', big.ok === true, big);
ok('١٤ب) تأمين ٢٠٬٠٠٠: تحذير صافي ديزل بالسالب بدل رفض', big.ok === true && (big.warnings || []).some((w) => /بالسالب/.test(w)), { warnings: big && big.warnings });
ok('١٥) تأمين ٢٠٬٠٠٠: المالك فضل ٨٠٬٠٠٠ بالظبط', near(big.owner, 80000), { got: big.owner });
ok('١٦) تأمين ٢٠٬٠٠٠: التأمين كله على ديزل', near(big.insurance_reserve, 20000), { got: big.insurance_reserve });
ok('١٧) تأمين ٢٠٬٠٠٠: ديزل = ١٠٣٬٠٠٠ − ٨٠٬٠٠٠ − ٢٠٬٠٠٠ − ١٬٦٠٠ = ١٬٤٠٠', near(big.diesel, 1400), { got: big.diesel });
ok('١٨) تأمين ٢٠٬٠٠٠: بيقفل', big.closes === true && near(r2(r2(big.owner + big.insurance_reserve) + big.diesel + big.agent), 103000), { sum: r2(r2(big.owner + big.insurance_reserve) + big.diesel + big.agent) });

// ---- ٤ب) البريميوم المسجّل بيحل محل الـ١٣٪ (قرار محمد ٢ يناير ٢٠٢٧، 12:08 ص)
const prem = MR.split(103000, 100000, { settings: Object.assign({}, S, { insurance_mode: 'fixed', insurance_fixed_amount: 5000 }) });
ok('١٤ج) بريميوم ٥٬٠٠٠: الحساب اشتغل', prem.ok === true, prem);
ok('١٤د) بريميوم ٥٬٠٠٠: المالك ٨٠٬٠٠٠ بالظبط', near(prem.owner, 80000), { got: prem.owner });
ok('١٤هـ) بريميوم ٥٬٠٠٠: الوكيل ١٬٦٠٠', near(prem.agent, 1600), { got: prem.agent });
ok('١٤و) بريميوم ٥٬٠٠٠: التأمين ٥٬٠٠٠ (المبلغ الفعلي مش ١٣٪)', near(prem.insurance_reserve, 5000), { got: prem.insurance_reserve });
ok('١٤ز) بريميوم ٥٬٠٠٠: ديزل = ١٦٬٤٠٠ (الباقي كله)', near(prem.diesel, 16400), { got: prem.diesel });
ok('١٤ح) بريميوم ٥٬٠٠٠: بيقفل على ١٠٣٬٠٠٠', prem.closes === true && near(r2(r2(prem.owner + prem.insurance_reserve) + prem.diesel + prem.agent), 103000), { sum: r2(r2(prem.owner + prem.insurance_reserve) + prem.diesel + prem.agent) });

// ---- ٤ج) عمولة الوكيل بند تكلفة (قرار محمد ٢ يناير ٢٠٢٧، 12:15 ص)
const agDef = MR.build(100000, { settings: S });
const agRec = MR.build(100000, { settings: S, agentAmount: 5000 });
const agBoth = MR.split(103000, 100000, { settings: Object.assign({}, S, { insurance_mode: 'fixed', insurance_fixed_amount: 5000 }), agentAmount: 5000 });
ok('١٤ط) وكيل ٢٪ ⇒ ١٬٦٠٠ وديزل ٨٬٠١٠', near(agDef.agent, 1600) && near(agDef.diesel, 8010), { agent: agDef.agent, diesel: agDef.diesel });
ok('١٤ي) وكيل ٥٬٠٠٠ مسجّل ⇒ ديزل ٤٬٦١٠', near(agRec.agent, 5000) && near(agRec.diesel, 4610), { agent: agRec.agent, diesel: agRec.diesel });
ok('١٤ك) وكيل ٥٬٠٠٠ + بريميوم ٥٬٠٠٠ ⇒ ديزل ١٣٬٠٠٠', near(agBoth.agent, 5000) && near(agBoth.insurance_reserve, 5000) && near(agBoth.diesel, 13000), { agent: agBoth.agent, ins: agBoth.insurance_reserve, diesel: agBoth.diesel });
ok('١٤ل) المالك ٨٠٬٠٠٠ في التلاتة', near(agDef.owner, 80000) && near(agRec.owner, 80000) && near(agBoth.owner, 80000), { a: agDef.owner, b: agRec.owner, c: agBoth.owner });
ok('١٤م) الفرق صفر في التلاتة', agDef.closes === true && agRec.closes === true && agBoth.closes === true, { a: agDef.closes, b: agRec.closes, c: agBoth.closes });
ok('١٤ن) ديزل سالب = تحذير مش رفض', (() => { const x = MR.split(103000, 100000, { settings: Object.assign({}, S, { insurance_mode: 'fixed', insurance_fixed_amount: 30000 }), agentAmount: 5000 }); return x.ok === true && x.diesel < 0 && (x.warnings || []).length > 0; })(), {});
ok('١٤س) مسار العروض بيدي ٨٬٠١٠ لديزل على ١٠٠٬٠٠٠', near(MR.build(100000, {}).diesel, 8010), { got: MR.build(100000, {}).diesel });

// ---- ٥) مصاريف طريق ٥٬٠٠٠: بند إضافات منفصل
const road = MR.build(100000, { settings: S, extras: 5000 });
ok('١٩) مصاريف طريق: العميل قبل الضريبة = ١٠٣٬٠٠٠ + ٥٬٠٠٠', near(road.pre_vat, 108000), { got: road.pre_vat });
ok('٢٠) مصاريف طريق: الأنصبة زي ما هي (مالك/تأمين/ديزل/وكيل)', near(road.owner, 80000) && near(road.insurance_reserve, 13390) && near(road.diesel, 8010) && near(road.agent, 1600), { owner: road.owner, ins: road.insurance_reserve, diesel: road.diesel, agent: road.agent });
ok('٢١) مصاريف طريق: قبل الضريبة زاد ٥٬٠٠٠ بالظبط (الضريبة ١٤٪ بتتحسب فوق الكل زي أي بند)', near(r2(road.pre_vat - ref.pre_vat), 5000) && near(r2(road.total - ref.total), r2(5000 * 1.14)), { pre: r2(road.pre_vat - ref.pre_vat), total: r2(road.total - ref.total) });
ok('٢٢) مصاريف طريق: متسجلة كبند extras مش داخل النسب', near(road.extras, 5000), { got: road.extras });

// ---- ٦) مفيش خصم تأمين من حساب المالك في pricelayer
D.setSetting('pricing', { sales_layer: { enabled: false, profit_pct: 0.07, admin_pct: 0.03, list_markup: 0.10, fuel_on: true, round: 'nearest', insurance_pct: 0.10, insurance_base: 'trip' } });
const sp = PL.splitPrice(103000, 'single', 100000);
ok('٢٣) pricelayer: الحساب اشتغل', sp && sp.ok === true, sp && { code: sp.code, message: sp.message });
ok('٢٤) pricelayer: تأمين المالك مسجّل للعرض (' + (sp && sp.owner_insurance) + ')', sp && sp.owner_insurance > 0, sp && { oi: sp.owner_insurance });
ok('٢٥) pricelayer: صافي المالك = نصيبه كامل ٨٠٬٠٠٠ (مفيش خصم)', sp && near(sp.owner_net, 80000), sp && { owner_net: sp.owner_net, cost_budget: sp.cost_budget });
ok('٢٦) pricelayer: علَم «مش متحمّله» = ٠', sp && sp.owner_insurance_charged === 0, sp && { charged: sp.owner_insurance_charged });

// ---- ٦ب) نفس الحالتين من مسار pricelayer (البريميوم المكتوب على النقلة)
const spPrem = PL.splitPrice(103000, 'single', 100000, 5000);
ok('٢٦ب) pricelayer ببريميوم ٥٬٠٠٠: ديزل ١٦٬٤٠٠ والمالك ٨٠٬٠٠٠', spPrem && spPrem.ok === true && near(spPrem.dizel_take, 16400) && near(spPrem.cost_budget, 80000), spPrem && { dizel: spPrem.dizel_take, owner: spPrem.cost_budget, ins: spPrem.insurance });
const spPct = PL.splitPrice(103000, 'single', 100000);
ok('٢٦ج) pricelayer بلا بريميوم: التأمين ١٣٬٣٩٠ وديزل ٨٬٠١٠', spPct && spPct.ok === true && near(spPct.insurance_reserved, 13390) && near(spPct.dizel_take, 8010), spPct && { ins: spPct.insurance_reserved, dizel: spPct.dizel_take });

// ---- ٦ج) صافي المالك = ٨٠٪ × B لما فيه قسط تأمين متسجل (مفيش خصم من المالك)
const spPrem10 = PL.splitPrice(103000, 'single', 100000, 10000);
ok('٢٦د) قسط ١٠٬٠٠٠: صافي المالك ٨٠٬٠٠٠ بالظبط (مش ٧٠٬٠٠٠)', spPrem10 && spPrem10.ok === true && near(spPrem10.owner_net, 80000), spPrem10 && { owner_net: spPrem10.owner_net, owner_insurance: spPrem10.owner_insurance });
ok('٢٦هـ) صافي المالك = ٨٠٪ × B بالجنيه', spPrem10 && near(spPrem10.owner_net, r2(100000 * 0.8)), spPrem10 && { owner_net: spPrem10.owner_net });
ok('٢٦و) تأمين المالك المسجّل للعرض مش متحمّل عليه', spPrem10 && spPrem10.owner_insurance_charged === 0 && spPrem10.owner_insurance > 0, spPrem10 && { charged: spPrem10.owner_insurance_charged, oi: spPrem10.owner_insurance });
ok('٢٦ز) ديزل بعد قسط ١٠٬٠٠٠ = ١١٬٤٠٠', spPrem10 && near(spPrem10.dizel_take, 11400), spPrem10 && { dizel: spPrem10.dizel_take });

// ---- ٧) قيمة ٠٫٢٠ قديمة في الإعدادات مابتحركش السعر
D.setSetting('client_markup_pct', 0.20);
ok('٢٧) clientMarkupPct = ٣٪ رغم إن الإعدادات فيها ٠٫٢٠', near(PL.clientMarkupPct(), 0.03), { got: PL.clientMarkupPct() });

// ---- ٨) مسار العروض: نفس المحرك بالحرف (قرار محمد ٢ يناير ٢٠٢٧، 12:11 ص — «زي المحرك»)
const Q = require(path.join(ROOT, 'quotes'));
const M = require(path.join(ROOT, 'meta'));
ok('٢٨) quoteMarkup = ٣٪ (مش (١+إداري)/(١−عمولة))', near(M.quoteMarkup({}), 0.03), { got: M.quoteMarkup({}) });
const fEgp = { currency: 'جنيه', s_currency: 'جنيه', tons: 28 };
for (const sup of [80000, 100000, 50000]) {
  const qp = Q.clientPrice({ price: sup, basis: 'للنقلة' }, fEgp);
  const ep = MR.build(sup, {}).client_price;
  ok('٢٩) سعر مورد ' + sup + ': العروض = المحرك = ' + ep, near(qp, ep), { quotes: qp, engine: ep });
}
ok('٣٠) سعر مورد ١٠٠٬٠٠٠ ⇒ ١٠٣٬٠٠٠ على المسارين', near(Q.clientPrice({ price: 100000, basis: 'للنقلة' }, fEgp), 103000) && near(MR.build(100000, {}).client_price, 103000), { quotes: Q.clientPrice({ price: 100000, basis: 'للنقلة' }, fEgp), engine: MR.build(100000, {}).client_price });
ok('٣١) مفيش مضاربة: ٥٠٬٠٠٠ ⇒ ٥١٬٥٠٠ على المسارين', near(Q.clientPrice({ price: 50000, basis: 'للنقلة' }, fEgp), 51500) && near(MR.build(50000, {}).client_price, 51500), { quotes: Q.clientPrice({ price: 50000, basis: 'للنقلة' }, fEgp), engine: MR.build(50000, {}).client_price });

console.log('\n== PRICE-CLIENT103-0102: ' + pass + ' نجح · ' + fail + ' فشل');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
