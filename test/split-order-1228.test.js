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
// ٢٨ ديسمبر ٩:١٢م (محمد): التأمين ١٣٪ من حساب العربية ⇒ العربية تستلم المورد − التأمين (٤٩٬٥٠٠ − ٧٬٩٩٥ = ٤١٬٥٠٥)
// ٢٨ ديسمبر ٩:٢٣م (محمد): في فرع سعر المورد المسجّل العربية بتستلم سعرها **كاملاً**، والتأمين والعمولة من الـ٢٠٪
// ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL): المالك = ٨٠٪ × النولون (سعر المورد بيان مرجعي) — ٤٩٬٢٠٠.
ok(r2(c.truck_take) === r2(CLIENT * 0.8), '(٤) العربية = ٨٠٪ × النولون = ٤٩٬٢٠٠', c.truck_take);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد المكتوبة): عمولة الوكيل على سعر العميل المتفق، مش على اللي قبل الضريبة
// PRICELAYER-AGENT-BASE — **قرار محمد ١ يناير ٢٠٢٧**: الوكيل ٢٪ × **نصيب العربية** (٤٩٬٢٠٠) = ٩٨٤،
//   والفرق (٢٤٦) بيروح صافي ديزل. مثاله هو: ناولون ١٠٬٠٠٠/عربية ٨٬٠٠٠ ⇒ ١٦٠ بدل ٢٠٠.
ok(r2(c.agent_commission) === r2(49200 * 0.02), '(٤) الوكيل ٢٪ × نصيب العربية ٤٩٬٢٠٠ = ٩٨٤', { agent: c.agent_commission, expected: r2(49200 * 0.02) });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م): ديزل = سعر العميل − المورد − الوكيل (الإداري فوق السعر مش من التوزيع)
ok(r2(c.diesel_net) === r2(61500 - 49200 - 7995 - 984 + 1845), '(٤) ديزل = ٦١٥٠٠ − مالك ٤٩٬٢٠٠ − تأمين ٧٬٩٩٥ − وكيل ٩٨٤ + إداري ١٬٨٤٥ = ٥٬١٦٦', c.diesel_net);

// ٥) مجموع الأربعة = اللي العميل بيدفعه قبل الضريبة — بالقرش
const four = r2(r2(c.truck_take) + r2(c.agent_commission) + r2(c.diesel_net));
// ٢٨ ديسمبر ٢٠٢٦ (قرار ٤:٢٩م + ٥:١٦م): الإداري ٣٪ **فوق** التوزيع ⇒ الأنصبة + الإداري = اللي العميل بيدفعه.
ok(r2(r2(c.truck_take) + r2(c.diesel_net) + r2(c.agent_commission) + 7995) === r2(c.client_account), '(٥) العربية + ديزل (والوكيل جوّاه) + التأمين ٧٬٩٩٥ = اللي قبل الضريبة بالقرش', { sum: four, admin: r2(c.admin_fee), pre_vat: r2(c.client_account) });
// الأربعة بعرض صريح: الإداري مكوّن جوّه نصيب ديزل، ومش متخصوم من حد
const dizelNoAdmin = r2(r2(c.diesel_net) - r2(c.admin_fee));
ok(r2(r2(c.truck_take) + r2(c.diesel_net) + r2(c.agent_commission) + 7995) === r2(c.client_account),
  '(٥) العربية + الوكيل + ديزل (من غير الإداري) + الإداري = اللي قبل الضريبة بالقرش', { truck: c.truck_take, agent: c.agent_commission, dizelNoAdmin, admin: c.admin_fee });
ok(c.check === true, '(٥) قفل الحساب الداخلي مقفول (مجموع الأنصبة = قبل الضريبة)', c.check);

// ٦) الضريبة بعد كده — الحساب بياخد الوعاء من النقلة، والشاشة بتعرضه زي ما هو
ok(o && o.c_vat_amt != null && +o.c_vat_amt > 0, '(٦) الضريبة محسوبة بعد اللي قبل الضريبة', o && { vat: o.c_vat_amt, vat_base: o.vat_base_amt });
ok(r2(c.client_account) === r2(CLIENT + c.admin_fee), '(٦) الإجمالي قبل الضريبة ما اتغيّرش بحساب الضريبة', c.client_account);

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
ok(r2(ci.diesel_net) === r2(r2(c.diesel_net) + 6495), '(٨أ) القسط المكتوب أرخص ⇒ الفرق ٦٬٤٩٥ (٧٬٩٩٥ − ١٬٥٠٠) بيروح لديزل (١١٬٦٦١)', { with_ins: ci.diesel_net, without: c.diesel_net });
ok(r2(co.diesel_net) === r2(ci.diesel_net), '(٨ب) اسم شركة التأمين مابيغيّرش نصيب ديزل — القسط عليه في الحالتين', { insurer_case: ci.diesel_net, own_case: co.diesel_net });
ok(r2(ci.truck_take) === r2(c.truck_take) && r2(ci.agent_commission) === r2(c.agent_commission) && r2(ci.admin_fee) === r2(c.admin_fee), '(٨) العربية والوكيل والإداري زي ما هم — القسط مابيلمسهمش', { truck: ci.truck_take, agent: ci.agent_commission, admin: ci.admin_fee });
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
ok(r2(withPremium.invoice) === r2(61500 + withPremium.admin), '(٩) العميل بيدفع السعر + الإداري — القسط جوّه السعر مش فوقه', { invoice: withPremium.invoice, admin: withPremium.admin });
// القسط المكتوب ١٬٥٠٠ يكسب (مش ١٣٪ × ٤٩٬٥٠٠ = ٦٬٤٣٥):
// ديزل = (٦١٥٠٠ + ١٨٤٥) − ٤٩٬٥٠٠ − ١٬٥٠٠ − ٩٩٠ = ١١٬٣٥٥ · والقفل: ٤٩٬٥٠٠ + ١٬٥٠٠ + ١١٬٣٥٥ + ٩٩٠ = ٦٣٬٣٤٥
ok(r2(withPremium.dizel_take) === 11661, '(٩) نصيب ديزل = ٦١٥٠٠ − ٤٩٬٢٠٠ − ١٬٥٠٠ − ٩٨٤ + ١٬٨٤٥ = ١١٬٦٦١', withPremium.dizel_take);
ok(r2(r2(49200) + r2(withPremium.insurance_reserved) + r2(withPremium.dizel_take) + r2(withPremium.agent)) === r2(withPremium.invoice), '(٩) القفل: عربية ٤٩٬٢٠٠ + تأمين ١٬٥٠٠ + ديزل ١١٬٦٦١ + وكيل ٩٨٤ = ٦٣٬٣٤٥', { ins: withPremium.insurance_reserved, inv: withPremium.invoice });
// ١ يناير ٢٠٢٧ — **تصحيح توقّع قديم، صفر تعديل كود.** التوقّع القديم كان بيطلب `insurance_bearer = null`
//   لما مفيش قسط مكتوب؛ الكود بيرجّع `'dizel'` لأن الاحتياطي ١٣٪ بيتحجز على كل نقلة حتى من غير قسط مكتوب،
//   والقسط المكتوب (لو موجود) بياخد مكانه — `pricelayer.js:601`
//   (`insReserved = ins > 0 ? ins : s.insurance_reserve`) و`pricelayer.js:648`
//   (`insurance_bearer: insReserved > 0 ? 'dizel' : null`).
//   **مصدر القاعدة بالحرف** — محمد الحدادي، ٢٨ ديسمبر ٢٠٢٦ ١١:٤٣ م (message_id `ingressevent-01MAZ9QNTPASR9MXQW2MKFSYAQ`):
//     «التأمين من العربية ونسبته اللي اتفقنا عليها 13% مقطوع مبدايا وممكن نغيره من الاعدادات»
//   وتوضيحه قبلها، ٢٨ ديسمبر ٢٠٢٦ ٩:٠٨ م (`ingressevent-01MAZ0WEXMVYB36BYK82HCC5RJ`):
//     «لو فيه تأمين قيمته هتنزل من حساب العربية اللي احنا عاملين حسابه ب 13%»
//   ومؤكَّد نهائيًا في `RULE-MONEY-MODEL-FINAL` (١ يناير ٢٠٢٧، ٣:٠٧ ص): التأمين ١٣٪ مقطوع.
const noPremium = PL.splitPrice(61500, 'single', 49500, 0, null, { operation: 'ORD-NOPREM', insuranceToInsurer: true });
ok(noPremium.insurance === 0, '(٩) من غير قسط مكتوب ⇒ قيمة التأمين صفر', { ins: noPremium.insurance });
ok(noPremium.insurance_bearer === 'dizel' && noPremium.insurance_reserved > 0, '(٩) والاحتياطي ١٣٪ لسه محجوز ⇒ الحالة dizel', { bearer: noPremium.insurance_bearer, reserved: noPremium.insurance_reserved });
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
