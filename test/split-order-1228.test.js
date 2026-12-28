'use strict';
// ============================================================================
// test/split-order-1228.test.js
//
// قرار محمد 285165102 (٢٨ ديسمبر ٢٠٢٦) عبر main:
//   «تبدأ من سعر العميل، تضيف عليه الإداري، بعدين تحاسب الباقي.»
//
// الترتيب المطلوب:
//   ١) البداية سعر العميل المتفق — مفيش حاجة قبله.
//   ٢) الإداري = ٣٪ × سعر العميل **لوحده** — التأمين مابيدخلش أي وعاء.
//   ٣) اللي قبل الضريبة = سعر العميل + الإداري.
//   ٤) التقسيم من اللي قبل الضريبة: المورد سعره بالظبط · الوكيل عمولته · ديزل الباقي.
//      الإداري مش بيتخصم من حد.
//   ٥) الضريبة بعد كده على اللي قبل الضريبة.
//
// الجدول (محمد 285187793): سعر عميل ٦١٬٥٠٠ · مورد ٤٩٬٥٠٠ · تأمين صفر · إداري ٣٪ · وكيل ٢٪
//
//   node test/split-order-1228.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-splitorder-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const D = require(path.join(ROOT, 'db'));
const TS = require(path.join(ROOT, 'tripsplit'));

D.db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)").run('ORD-REF', 'تم التسليم', '2026-12-28', 61500, 49500, null, 'جنيه', 'جنيه', 'للنقلة', null, 0, 0, null, 0, 'نعم', 'مقاول');
D.bump();

const o = require(path.join(ROOT, 'compute')).computeAll().maps.ops.get('ORD-REF');
const lf = TS.linesFor('ORD-REF');
const c = lf.calc;
const CLIENT = 61500, SUPPLIER = 49500;

// ١) البداية سعر العميل المتفق — مفيش حاجة قبله
ok(c && c.price === CLIENT, '(١) البداية سعر العميل المتفق ٦١٬٥٠٠', c && c.price);

// ٢) الإداري = ٣٪ × سعر العميل لوحده (التأمين مابيدخلش الوعاء)
ok(r2(c.admin_fee) === r2(CLIENT * 0.03), '(٢) الإداري = ٣٪ × سعر العميل = ١٬٨٤٥٫٠٠', { admin: c.admin_fee, expected: r2(CLIENT * 0.03) });
ok(r2(c.admin_fee) !== r2((CLIENT + 1500) * 0.03), '(٢) التأمين مابيدخلش وعاء الإداري (مش ١٬٨٩٠٫٠٠)', { admin: c.admin_fee, with_ins: r2((CLIENT + 1500) * 0.03) });

// ٣) اللي قبل الضريبة = سعر العميل + الإداري
ok(r2(c.client_account) === r2(CLIENT + c.admin_fee), '(٣) اللي قبل الضريبة = ٦١٬٥٠٠ + الإداري = ٦٣٬٣٤٥٫٠٠', { pre_vat: c.client_account, calc: r2(CLIENT + c.admin_fee) });

// ٤) التقسيم من اللي قبل الضريبة
ok(r2(c.truck_take) === SUPPLIER, '(٤) المورد سعره بالظبط ٤٩٬٥٠٠', c.truck_take);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد المكتوبة): عمولة الوكيل على سعر العميل المتفق، مش على اللي قبل الضريبة
ok(r2(c.agent_commission) === r2(CLIENT * 0.02), '(٤) الوكيل ٢٪ من سعر العميل المتفق = ١٬٢٣٠٫٠٠', { agent: c.agent_commission, expected: r2(CLIENT * 0.02) });
ok(r2(c.diesel_net) === r2(r2(c.client_account) - r2(c.truck_take) - r2(c.agent_commission)), '(٤) ديزل = الباقي من اللي قبل الضريبة بعد المورد والوكيل = ١٢٬٦١٥٫٠٠', c.diesel_net);

// ٥) مجموع الأربعة = اللي العميل بيدفعه قبل الضريبة — بالقرش
const four = r2(r2(c.truck_take) + r2(c.agent_commission) + r2(c.diesel_net));
ok(four === r2(c.client_account), '(٥) العربية + الوكيل + ديزل = اللي قبل الضريبة بالقرش', { sum: four, pre_vat: r2(c.client_account) });
// الأربعة بعرض صريح: الإداري مكوّن جوّه نصيب ديزل، ومش متخصوم من حد
const dizelNoAdmin = r2(r2(c.diesel_net) - r2(c.admin_fee));
ok(r2(r2(c.truck_take) + r2(c.agent_commission) + dizelNoAdmin + r2(c.admin_fee)) === r2(c.client_account),
  '(٥) العربية + الوكيل + ديزل (من غير الإداري) + الإداري = اللي قبل الضريبة بالقرش', { truck: c.truck_take, agent: c.agent_commission, dizelNoAdmin, admin: c.admin_fee });
ok(c.check === true, '(٥) قفل الحساب الداخلي مقفول (مجموع الأنصبة = قبل الضريبة)', c.check);

// ٦) الضريبة بعد كده — الحساب بياخد الوعاء من النقلة، والشاشة بتعرضه زي ما هو
ok(o && o.c_vat_amt != null && +o.c_vat_amt > 0, '(٦) الضريبة محسوبة بعد اللي قبل الضريبة', o && { vat: o.c_vat_amt, vat_base: o.vat_base_amt });
ok(r2(c.client_account) === r2(CLIENT + c.admin_fee), '(٦) الإجمالي قبل الضريبة ما اتغيّرش بحساب الضريبة', c.client_account);

// ٧) التأمين مش سطر مستقل
ok(lf.lines.filter((l) => l.k === 'insurance').length <= 1, '(٧) مفيش سطر تأمين زيادة', lf.lines.map((l) => l.k));

// ---------------------------------------------------------------------------
// ٨) قسط التأمين pass-through (محمد 285209105): بيتحصّل من العميل مدفونًا، بيطلع لشركة التأمين،
//    وصفر في نصيب ديزل وصفر في الربح.
// ---------------------------------------------------------------------------
// (أ) فيه شركة تأمين ⇒ القسط مستحق لها وبرّه نصيب ديزل
D.db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,ins_company,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)").run('ORD-INS', 'تم التسليم', '2026-12-28', 61500, 49500, null, 'جنيه', 'جنيه', 'للنقلة', null, 0, 0, null, 1500, 'شركة تأمين المثال', 'نعم', 'مقاول');
// (ب) مفيش شركة تأمين ⇒ تأمين ديزل نفسه، والقسط يفضل في نصيبه
D.db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,ins_company,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)").run('ORD-OWN', 'تم التسليم', '2026-12-28', 61500, 49500, null, 'جنيه', 'جنيه', 'للنقلة', null, 0, 0, null, 1500, null, 'نعم', 'مقاول');
D.bump();
const lfIns = TS.linesFor('ORD-INS');
const ci = lfIns.calc;
const lfOwn = TS.linesFor('ORD-OWN');
const co = lfOwn.calc;
ok(ci && r2(ci.insurance) === 1500 && ci.insurance_bearer === 'insurer', '(٨أ) فيه شركة تأمين: القسط ١٬٥٠٠ مستحق لشركة التأمين', { ins: ci && ci.insurance, bearer: ci && ci.insurance_bearer });
ok(co && co.insurance_bearer === 'dizel', '(٨ب) مفيش شركة تأمين: القسط مع ديزل', co && co.insurance_bearer);
ok(r2(ci.diesel_net) === r2(c.diesel_net), '(٨أ) نصيب ديزل نفسه بالقرش مع التأمين ومن غيره — القسط برّه نصيبه', { with_ins: ci.diesel_net, without: c.diesel_net });
ok(r2(r2(co.diesel_net) - r2(ci.diesel_net)) === 1500, '(٨ب) الحالتين: نصيب ديزل بيختلف بمقدار القسط بالظبط (١٬٥٠٠)', { insurer_case: ci.diesel_net, own_case: co.diesel_net, diff: r2(r2(co.diesel_net) - r2(ci.diesel_net)) });
ok(r2(ci.truck_take) === r2(c.truck_take) && r2(ci.agent_commission) === r2(c.agent_commission) && r2(ci.admin_fee) === r2(c.admin_fee), '(٨) العربية والوكيل والإداري زي ما هم — القسط مابيلمسش حد', { truck: ci.truck_take, agent: ci.agent_commission, admin: ci.admin_fee });
ok(r2(r2(ci.truck_take) + r2(ci.agent_commission) + r2(ci.diesel_net)) === r2(ci.client_account) - 1500,
  '(٨أ) مجموع الأنصبة + القسط = اللي العميل بيدفعه قبل الضريبة', { shares: r2(r2(ci.truck_take) + r2(ci.agent_commission) + r2(ci.diesel_net)), ins: ci.insurance, paid: r2(ci.client_account) });
ok(r2(r2(co.truck_take) + r2(co.agent_commission) + r2(co.diesel_net)) === r2(co.client_account),
  '(٨ب) مجموع الأنصبة = اللي العميل بيدفعه قبل الضريبة (القسط جوّه نصيب ديزل)', { shares: r2(r2(co.truck_take) + r2(co.agent_commission) + r2(co.diesel_net)), paid: r2(co.client_account) });
ok(r2(ci.client_account) === r2(r2(c.client_account) + 1500) && r2(co.client_account) === r2(ci.client_account), '(٨) القسط بيتحصّل من العميل في الحالتين (مدفون، مش سطر مستقل)', { insurer: ci.client_account, own: co.client_account });
const _saleSetting = (() => { try { return (D.getSettings() || {}).insurance_sale_enabled; } catch (e) { return undefined; } })();
ok(!_saleSetting, '(٨) الإعداد اللي بيخلي ديزل تحسب التأمين إيرادها مقفول افتراضيًا', _saleSetting);

// ---------------------------------------------------------------------------
// ٩) التأمين مدخل مكتوب لكل نقلة (محمد 285328076): مفيش نسبة ولا معادلة بتحسبه، والشركة بتحدد الحالة
// ---------------------------------------------------------------------------
const PL = require(path.join(ROOT, 'pricelayer'));
ok(PL.premiumOf({ ins_price: 1500 }) === 1500 && PL.premiumOf({}) === 0, '(٩) القسط بيتقرا من النقلة زي ما هو — مفيش حساب', { written: PL.premiumOf({ ins_price: 1500 }), none: PL.premiumOf({}) });
// نفس النقلة بقسط مكتوب ١٥٠٠ ⇒ ١٥٠٠ بالظبط (لا ١٤٩٩ ولا محسوب)
const withPremium = PL.splitPrice(61500, 'single', 49500, 1500, null, { operation: 'ORD-EXACT', insuranceToInsurer: true });
ok(withPremium.insurance === 1500, '(٩) قسط مكتوب ١٬٥٠٠ ⇒ ١٬٥٠٠ بالظبط', withPremium.insurance);
ok(r2(withPremium.invoice) === r2(61500 + withPremium.admin + 1500), '(٩) العميل بيدفع القسط المكتوب بالقرش', { invoice: withPremium.invoice, admin: withPremium.admin });
// نقلة من غير قسط ⇒ صفر ومفيش تحذير
const noPremium = PL.splitPrice(61500, 'single', 49500, 0, null, { operation: 'ORD-NOPREM', insuranceToInsurer: true });
ok(noPremium.insurance === 0 && noPremium.insurance_bearer === null, '(٩) من غير قسط ⇒ صفر', { ins: noPremium.insurance, bearer: noPremium.insurance_bearer });
ok(noPremium.warn == null, '(٩) من غير قسط مفيش تحذير', noPremium.warn);
// تغيير اسم الشركة ⇒ الحالة بتتقلب والفرق = القسط بالظبط
D.db.prepare("UPDATE operations SET ins_company=NULL WHERE code='ORD-INS'").run();
D.bump();
const noCompany = TS.linesFor('ORD-INS').calc;
D.db.prepare("UPDATE operations SET ins_company='شركة تأمين المثال' WHERE code='ORD-INS'").run();
D.bump();
const withCompany = TS.linesFor('ORD-INS').calc;
ok(noCompany.insurance_bearer === 'dizel' && withCompany.insurance_bearer === 'insurer', '(٩) اسم الشركة بيقلب الحالة', { without: noCompany.insurance_bearer, with: withCompany.insurance_bearer });
ok(r2(r2(noCompany.diesel_net) - r2(withCompany.diesel_net)) === r2(withCompany.insurance), '(٩) فرق نصيب ديزل = القسط بالظبط', { dizel_without_company: noCompany.diesel_net, dizel_with_company: withCompany.diesel_net, premium: withCompany.insurance });

console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
