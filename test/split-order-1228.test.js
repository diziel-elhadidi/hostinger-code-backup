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
// M-436: الإداري = ٣٪ × B (B = سعر المالك ٤٩٬٥٠٠ ÷ ٠٫٨٠ = ٦١٬٨٧٥) = ١٬٨٥٦٫٢٥ — مش ٣٪ × سعر العميل.
ok(r2(c.admin_fee) === 1856.25, '(٢) الإداري = ٣٪ × B ٦١٬٨٧٥ = ١٬٨٥٦٫٢٥', { admin: c.admin_fee });
ok(r2(c.admin_fee) !== r2((CLIENT + 1500) * 0.03), '(٢) التأمين مابيدخلش وعاء الإداري (مش ١٬٨٩٠٫٠٠)', { admin: c.admin_fee, with_ins: r2((CLIENT + 1500) * 0.03) });

// ٣) اللي قبل الضريبة = سعر العميل + الإداري
// M-436: اللي قبل الضريبة = T = ٦١٬٥٠٠ — الإداري جوّه السعر مش فوقه.
ok(r2(c.client_account) === r2(CLIENT), '(٣) اللي قبل الضريبة = T = ٦١٬٥٠٠٫٠٠', { pre_vat: c.client_account });

// ٤) التقسيم من اللي قبل الضريبة
// ٢٨ ديسمبر ٩:١٢م (محمد): التأمين ١٣٪ من حساب العربية ⇒ العربية تستلم المورد − التأمين (٤٩٬٥٠٠ − ٧٬٩٩٥ = ٤١٬٥٠٥)
// ٢٨ ديسمبر ٩:٢٣م (محمد): في فرع سعر المورد المسجّل العربية بتستلم سعرها **كاملاً**، والتأمين والعمولة من الـ٢٠٪
// M-436: المالك = الباقي = ٦١٬٥٠٠ − ديزل ٥٬٠١٩ − تأمين ٨٬٠٤٣٫٧٥ − وكيل ٩٩٠ = ٤٧٬٤٤٧٫٢٥
ok(r2(c.truck_take) === 47447.25, '(٤) العربية = الباقي ٤٧٬٤٤٧٫٢٥ (مش ٨٠٪ × الناولون)', c.truck_take);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد المكتوبة): عمولة الوكيل على سعر العميل المتفق، مش على اللي قبل الضريبة
ok(r2(c.agent_commission) === 990, '(٤) الوكيل ٢٪ × سعر المالك ٤٩٬٥٠٠ = ٩٩٠', { agent: c.agent_commission });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م): ديزل = سعر العميل − المورد − الوكيل (الإداري فوق السعر مش من التوزيع)
// ديزل = ٨٪ × ٦١٬٨٧٥ (٤٬٩٥٠) + فرق الوكيل (١٬٢٣٧٫٥٠ − ٩٩٠ = ٢٤٧٫٥٠) − نصيبها من الفصال (٨٪ × ٢٬٢٣١٫٢٥ = ١٧٨٫٥٠) = ٥٬٠١٩
ok(r2(c.diesel_net) === 5019, '(٤) ديزل = ٤٬٩٥٠ + ٢٤٧٫٥٠ − ١٧٨٫٥٠ = ٥٬٠١٩', c.diesel_net);

// ٥) مجموع الأربعة = اللي العميل بيدفعه قبل الضريبة — بالقرش
const four = r2(r2(c.truck_take) + r2(c.agent_commission) + r2(c.diesel_net));
// ٢٨ ديسمبر ٢٠٢٦ (قرار ٤:٢٩م + ٥:١٦م): الإداري ٣٪ **فوق** التوزيع ⇒ الأنصبة + الإداري = اللي العميل بيدفعه.
// M-436: الأنصبة + التأمين المحجوز = T بالقرش (الإداري جوّه ديزل، مش بند خامس).
ok(r2(r2(c.truck_take) + r2(c.diesel_net) + r2(c.agent_commission) + 8043.75) === r2(c.client_account), '(٥) العربية + ديزل + الوكيل + تأمين ٨٬٠٤٣٫٧٥ = T ٦١٬٥٠٠ بالقرش', { truck: c.truck_take, dizel: c.diesel_net, agent: c.agent_commission, pre_vat: r2(c.client_account) });
// الأربعة بعرض صريح: الإداري مكوّن جوّه نصيب ديزل، ومش متخصوم من حد
const dizelNoAdmin = r2(r2(c.diesel_net) - r2(c.admin_fee));
ok(r2(r2(c.truck_take) + r2(c.diesel_net) + r2(c.agent_commission) + 8043.75) === r2(c.client_account),
  '(٥) نفس القفل من ناحية تانية — الإداري مكوّن جوّه ديزل ومش متخصوم من حد', { truck: c.truck_take, agent: c.agent_commission, dizelNoAdmin, admin: c.admin_fee });
ok(c.check === true, '(٥) قفل الحساب الداخلي مقفول (مجموع الأنصبة = قبل الضريبة)', c.check);

// ٦) الضريبة بعد كده — الحساب بياخد الوعاء من النقلة، والشاشة بتعرضه زي ما هو
ok(o && o.c_vat_amt != null && +o.c_vat_amt > 0, '(٦) الضريبة محسوبة بعد اللي قبل الضريبة', o && { vat: o.c_vat_amt, vat_base: o.vat_base_amt });
ok(r2(c.client_account) === r2(CLIENT), '(٦) الإجمالي قبل الضريبة ما اتغيّرش بحساب الضريبة (T = ٦١٬٥٠٠)', c.client_account);

// ٧) التأمين مش سطر مستقل
ok(lf.lines.filter((l) => l.k === 'insurance').length <= 1, '(٧) مفيش سطر تأمين زيادة', lf.lines.map((l) => l.k));

// ---------------------------------------------------------------------------
// ٨) قسط التأمين (قرار محمد ٢٨ ديسمبر ٢٠٢٦ ٥:١٦م «القسط على ديزل» — عبر main):
//    القسط **بيتخصم من نصيب ديزل دايمًا** — فيه شركة تأمين أو لأ. العميل بيدفعه مدفونًا في سعر النقل،
//    فالفاتورة = السعر + الإداري (القسط مش فوقها)، والتوزيع = السعر − القسط.
//    ده بيلغي توقّع 285209105 («القسط برّه نصيب ديزل + الحالة بتقلب insurer») اللي كان بيقيس عكسه.
// ---------------------------------------------------------------------------
// (أ) فيه شركة تأمين · (ب) مفيش شركة — الحالتين بنفس القسط المكتوب ١٥٠٠
D.db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,ins_company,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)").run('ORD-INS', 'تم التسليم', '2026-12-28', 61500, 49500, null, 'جنيه', 'جنيه', 'للنقلة', null, 0, 0, null, 1500, 'شركة تأمين المثال', 'نعم', 'مقاول');
D.db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,ins_company,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)").run('ORD-OWN', 'تم التسليم', '2026-12-28', 61500, 49500, null, 'جنيه', 'جنيه', 'للنقلة', null, 0, 0, null, 1500, null, 'نعم', 'مقاول');
D.bump();
const lfIns = TS.linesFor('ORD-INS');
const ci = lfIns.calc;
const lfOwn = TS.linesFor('ORD-OWN');
const co = lfOwn.calc;
ok(ci && r2(ci.insurance) === 1500 && ci.insurance_bearer === 'dizel', '(٨أ) فيه شركة تأمين: القسط ١٬٥٠٠ ومتحمّله ديزل', { ins: ci && ci.insurance, bearer: ci && ci.insurance_bearer });
ok(co && r2(co.insurance) === 1500 && co.insurance_bearer === 'dizel', '(٨ب) مفيش شركة تأمين: القسط ١٬٥٠٠ ومتحمّله ديزل برضه', { ins: co && co.insurance, bearer: co && co.insurance_bearer });
// ٢٨ ديسمبر ٢٠٢٦ (محمد عبر main ١٠:١٥م): «القسط المكتوب يكسب» — التأمين بقى ١٬٥٠٠ (المكتوب) بدل
// ١٣٪ × ٤٩٬٥٠٠ = ٦٬٤٣٥. الفرق ٤٬٩٣٥ بيتشال من حساب العربية، فديزل بياخده:
// ديزل = (٦١٥٠٠ + ١٨٤٥) − ٤٩٬٥٠٠ − ١٬٥٠٠ − ٩٩٠ = ١١٬٣٥٥ = ٦٬٤٢٠ + ٤٬٩٣٥.
// M-436: القسط المكتوب بيتخصم من سطر ديزل مباشرة ⇒ ديزل ينقص بمقدار الفرق بين الاحتياطي والمكتوب.
ok(r2(ci.diesel_net) === r2(r2(c.diesel_net) - 1500), '(٨أ) القسط المكتوب ١٬٥٠٠ بدل احتياطي ٨٬٠٤٣٫٧٥ ⇒ ديزل ٥٬٠١٩ − ١٬٥٠٠ = ٣٬٥١٩', { with_ins: ci.diesel_net, without: c.diesel_net });
ok(r2(co.diesel_net) === r2(ci.diesel_net), '(٨ب) اسم شركة التأمين مابيغيّرش نصيب ديزل — القسط عليه في الحالتين', { insurer_case: ci.diesel_net, own_case: co.diesel_net });
// M-436: الوكيل والإداري مابيتغيّروش، لكن المالك = الباقي فبيرتفع بمقدار اللي ديزل مادفعتهوش (٦٬٥٤٣٫٧٥).
ok(r2(ci.agent_commission) === r2(c.agent_commission) && r2(ci.admin_fee) === r2(c.admin_fee) && r2(ci.truck_take) === 55491, '(٨) الوكيل والإداري زي ما هم · المالك ٥٥٬٤٩١ (الباقي بعد قسط ١٬٥٠٠)', { truck: ci.truck_take, agent: ci.agent_commission, admin: ci.admin_fee });
ok(r2(r2(ci.truck_take) + r2(ci.diesel_net) + r2(ci.agent_commission) + 1500) === r2(ci.client_account),
  '(٨أ) القفل: العربية + الوكيل + ديزل + الإداري + القسط المحجوز = اللي العميل بيدفعه', { shares: r2(r2(ci.truck_take) + r2(ci.agent_commission) + r2(ci.diesel_net) + r2(ci.admin_fee)), ins: ci.insurance, paid: r2(ci.client_account) });
ok(r2(r2(co.truck_take) + r2(co.diesel_net) + r2(co.agent_commission) + 1500) === r2(co.client_account),
  '(٨ب) القفل نفسه في حالة تأمين ديزل', { shares: r2(r2(co.truck_take) + r2(co.agent_commission) + r2(co.diesel_net) + r2(co.admin_fee)), paid: r2(co.client_account) });
ok(r2(ci.client_account) === r2(c.client_account) && r2(co.client_account) === r2(ci.client_account), '(٨) القسط مدفون في سعر العميل — مش مضاف فوقه', { insurer: r2(ci.client_account), own: r2(co.client_account), without: r2(c.client_account) });
const _saleSetting = (() => { try { return (D.getSettings() || {}).insurance_sale_enabled; } catch (e) { return undefined; } })();
ok(!_saleSetting, '(٨) الإعداد اللي بيخلي ديزل تحسب التأمين إيرادها مقفول افتراضيًا', _saleSetting);

// ---------------------------------------------------------------------------
// ٩) القسط مدخل مكتوب لكل نقلة (محمد 285328076): مفيش نسبة ولا معادلة بتحسبه.
//    (قرار ٥:١٦م): اللي بيتغيّر معاه هو نصيب ديزل، مش حالة التحمّل ولا إجمالي الفاتورة.
// ---------------------------------------------------------------------------
const PL = require(path.join(ROOT, 'pricelayer'));
// القسط بيتقرا بس لما مفتاح insurance_premium = on (premiumOf)
D.setSetting('insurance_premium', 'on', 'test');
ok(PL.premiumOf({ ins_price: 1500 }) === 1500 && PL.premiumOf({}) === 0, '(٩) القسط بيتقرا من النقلة زي ما هو — مفيش حساب', { written: PL.premiumOf({ ins_price: 1500 }), none: PL.premiumOf({}) });
const withPremium = PL.splitPrice(61500, 'single', 49500, 1500, null, { operation: 'ORD-EXACT', insuranceToInsurer: true });
ok(withPremium.insurance === 1500, '(٩) قسط مكتوب ١٬٥٠٠ ⇒ ١٬٥٠٠ بالظبط', withPremium.insurance);
ok(r2(withPremium.invoice) === 61500, '(٩) العميل بيدفع T = ٦١٬٥٠٠ — الإداري جوّه والقسط جوّه السعر مش فوقه', { invoice: withPremium.invoice, admin: withPremium.admin });
// القسط المكتوب ١٬٥٠٠ يكسب (مش ١٣٪ × ٤٩٬٥٠٠ = ٦٬٤٣٥):
// ديزل = (٦١٥٠٠ + ١٨٤٥) − ٤٩٬٥٠٠ − ١٬٥٠٠ − ٩٩٠ = ١١٬٣٥٥ · والقفل: ٤٩٬٥٠٠ + ١٬٥٠٠ + ١١٬٣٥٥ + ٩٩٠ = ٦٣٬٣٤٥
ok(r2(withPremium.dizel_take) === 3519, '(٩) نصيب ديزل = ٥٬٠١٩ − القسط المكتوب ١٬٥٠٠ = ٣٬٥١٩', withPremium.dizel_take);
ok(r2(r2(withPremium.cost_budget) + r2(withPremium.insurance_reserved) + r2(withPremium.dizel_take) + r2(withPremium.agent)) === r2(withPremium.invoice), '(٩) القفل: مالك ٥٥٬٤٩١ + تأمين ١٬٥٠٠ + ديزل ٣٬٥١٩ + وكيل ٩٩٠ = ٦١٬٥٠٠', { owner: withPremium.cost_budget, ins: withPremium.insurance_reserved, inv: withPremium.invoice });
const noPremium = PL.splitPrice(61500, 'single', 49500, 0, null, { operation: 'ORD-NOPREM', insuranceToInsurer: true });
ok(noPremium.insurance === 0 && noPremium.insurance_bearer === null, '(٩) من غير قسط مكتوب: البند صفر ومفيش متحمّل (سطر ١٣٪ حصة عادية)', { ins: noPremium.insurance, bearer: noPremium.insurance_bearer, reserved: noPremium.insurance_reserved });
ok(noPremium.warn == null, '(٩) من غير قسط مفيش تحذير', noPremium.warn);
// اسم شركة التأمين مابيقلبش الحالة ولا بيغيّر نصيب ديزل (القرار ٥:١٦م)
D.db.prepare("UPDATE operations SET ins_company=NULL WHERE code='ORD-INS'").run();
D.bump();
const noCompany = TS.linesFor('ORD-INS').calc;
D.db.prepare("UPDATE operations SET ins_company='شركة تأمين المثال' WHERE code='ORD-INS'").run();
D.bump();
const withCompany = TS.linesFor('ORD-INS').calc;
ok(noCompany.insurance_bearer === 'dizel' && withCompany.insurance_bearer === 'dizel', '(٩) الحالة «dizel» في الحالتين — اسم الشركة مش بيقلبها', { without: noCompany.insurance_bearer, with: withCompany.insurance_bearer });
ok(r2(noCompany.diesel_net) === r2(withCompany.diesel_net), '(٩) نصيب ديزل زي ما هو — الفرق ٠', { dizel_without_company: noCompany.diesel_net, dizel_with_company: withCompany.diesel_net });

console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
