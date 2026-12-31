'use strict';
// ============================================================================
// test/moneyrule-1229.test.js — قاعدة الفلوس (moneyrule.js)
//   اتكتب ٢٩ ديسمبر ٢٠٢٦ على الموديل القديم (٢٠٪ زيادة والتأمين والوكيل من سعر العربية)،
//   واتعاد كتابته ٣١ ديسمبر ٢٠٢٦ على **موديل محمد ١٠٣** (MONEY-CLIENT-PRICE-103):
//     الأساس B = سعر المالك ÷ نسبة المالك (٨٠٪)
//     تأمين ١٣٪ من B · ديزل ٨٪ من B · وكيل ٢٪ من B
//     سعر العميل = المالك + التأمين + الديزل + الوكيل  (= المالك × ١٫٢٨٧٥)
//     إداري ٣٪ فوق سعر العميل · ضريبة على (العميل + الإداري + الإضافات)
//   الفيكستشر القديم كان بيثبت موديل ملغي — بقى بيقيس الموديل الشغّال.
//   الأرقام المرجعية الوحيدة المكتوبة بإيد هي أرقام محمد نفسه (٨٠٬٠٠٠ ⇒ ١٠٣٬٠٠٠ …)؛
//   الباقي بيتقارن بمعادلة مستقلة مكتوبة هنا في التيست (رأي تاني)، مش بمخرجات المحرك.
//
//   node test/moneyrule-1229.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
const MR = require(path.join(ROOT, 'moneyrule'));
const RD = require(path.join(ROOT, 'ratedefaults'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(Math.abs(+a - +b) < 0.005, l, { got: a, want: b });
const r2 = MR.r2;

// معادلة مستقلة للموديل ١٠٣ — بتتحسب هنا في التيست ومقارنة بمخرجات moneyrule
function oracle(owner, o) {
  const x = Object.assign({
    truck_pct: RD.DEFAULT_TRUCK_PCT, ins_reserve: RD.DEFAULT_INSURANCE_RESERVE_PCT,
    diesel: RD.DEFAULT_DIESEL_COMMISSION_PCT, agent: RD.DEFAULT_AGENT_PCT,
    admin: RD.DEFAULT_ADMIN_ON_TOP_PCT, vat: RD.DEFAULT_VAT_RATE,
    ins_on: true, ins_mode: 'percent', ins_fixed: 0, hasAgent: true, extras: 0,
  }, o || {});
  const B = owner / x.truck_pct;
  const ins = !x.ins_on ? 0 : (x.ins_mode === 'fixed' ? x.ins_fixed : r2(B * x.ins_reserve));
  const agent = x.hasAgent ? r2(B * x.agent) : 0;
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): من غير وكيل، نصيبه بيتحوّل لديزل وسعر العميل ماينزلش.
  const dieselGross = r2(B * x.diesel + (x.hasAgent ? 0 : r2(B * x.agent)));
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد «والمصاريف تدخل»): المصاريف جوّه سعر العميل، والإداري على أجر النقل بس.
  const freight = r2(owner + ins + dieselGross + agent);
  const client = r2(freight + x.extras);
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746 «الإداري جوّه الـ٨٠٠»): ٣٪ من الأساس، بيتخصم من نصيب ديزل.
  const admin = r2(B * x.admin);
  const diesel = r2(dieselGross - admin);
  const preVat = client;
  const vat = r2(preVat * x.vat);
  return { B: r2(B), owner: r2(owner), ins, agent, diesel, dieselGross, freight, client, admin, preVat, vat, total: r2(preVat + vat) };
}
const same = (got, want, label) => {
  ok(r2(got.owner_net) === want.owner && r2(got.insurance_reserve) === want.ins && r2(got.diesel) === want.diesel
    && r2(got.agent) === want.agent && r2(got.client_price) === want.client
    && r2(got.admin) === want.admin && r2(got.pre_vat) === want.preVat && r2(got.vat) === want.vat && r2(got.total) === want.total,
    label, { got: { owner: got.owner_net, ins: got.insurance_reserve, diesel: got.diesel, agent: got.agent, client: got.client_price, admin: got.admin, pre_vat: got.pre_vat, vat: got.vat, total: got.total }, want });
};

// الافتراضيات (المصدر الوحيد للأرقام)
console.log('\n== الافتراضيات');
eq(RD.DEFAULT_TRUCK_PCT, 0.80, 'نسبة المالك ٨٠٪ (الأساس B = المالك ÷ ٠٫٨٠)');
eq(RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'تأمين ١٣٪ من الأساس');
eq(RD.DEFAULT_DIESEL_COMMISSION_PCT, 0.08, 'ديزل ٨٪ من الأساس');
eq(RD.DEFAULT_AGENT_PCT, 0.02, 'وكيل ٢٪ من الأساس');
eq(RD.DEFAULT_ADMIN_ON_TOP_PCT, 0.03, 'إداري ٣٪ فوق سعر العميل');
eq(RD.DEFAULT_VAT_RATE, 0.14, 'ضريبة ١٤٪');
const d = MR.cfg({}, {});
ok(d.truck_pct === 0.80 && d.ins_reserve === 0.13 && d.diesel === 0.08 && d.agent === 0.02 && d.admin === 0.03 && d.vat === 0.14, 'cfg من إعدادات فاضية = الافتراضيات', d);

// ---------------------------------------------------------------------------
console.log('\n== ١) أرقام محمد بالحرف (٣١ ديسمبر)');
const t80 = MR.build(80000, { settings: { insurance_premium: 'on' } });
eq(t80.insurance_reserve, 13000.00, 'مالك ٨٠٬٠٠٠ ⇒ تأمين ١٣٬٠٠٠');
eq(t80.diesel_gross, 8000.00, 'نصيب ديزل الإجمالي ٨٬٠٠٠');
eq(t80.admin, 3000.00, 'الإداري ٣٬٠٠٠ جوّه نصيب ديزل (٣٪ من الأساس)');
eq(t80.diesel, 5000.00, 'ديزل الصافية ٥٬٠٠٠');
eq(t80.agent, 2000.00, 'وكيل ٢٬٠٠٠ (٢٪ من الأساس ١٠٠٬٠٠٠)');
eq(t80.owner_net, 80000.00, 'المالك ٨٠٬٠٠٠ زي ما هو');
eq(t80.client_price, 103000.00, 'سعر العميل ١٠٣٬٠٠٠');
ok(t80.closes === true, 'الأنصبة بتجمع سعر العميل بالقرش');
const t40 = MR.build(40000, { settings: { insurance_premium: 'on' } });
eq(t40.client_price, 51500.00, 'مالك ٤٠٬٠٠٠ ⇒ عميل ٥١٬٥٠٠');
const t125 = MR.build(125000, { settings: { insurance_premium: 'on' } });
eq(t125.client_price, 160937.50, 'مالك ١٢٥٬٠٠٠ ⇒ عميل ١٦٠٬٩٣٧٫٥٠');

// ---------------------------------------------------------------------------
console.log('\n== ٢) المعادلة المستقلة تطابق المحرك على أسعار مختلفة');
for (const owner of [1000, 16400, 48000, 100000, 250000]) {
  const got = MR.build(owner, { settings: { insurance_premium: 'on' } });
  same(got, oracle(owner), 'مالك ' + owner + ' — كل المبالغ مطابقة للمعادلة (حتى الإداري والضريبة)');
}

// ---------------------------------------------------------------------------
console.log('\n== ٣) من غير وكيل: العميل بيدفع زي ما هو، ونصيب الوكيل بيروح لديزل (قرار محمد 322895746)');
const na = MR.build(16400, { settings: { insurance_premium: 'on' }, hasAgent: false });
const withAgent = MR.build(16400, { settings: { insurance_premium: 'on' } });
same(na, oracle(16400, { hasAgent: false }), 'مفيش وكيل — كل الأرقام مطابقة للمعادلة');
eq(na.agent, 0, 'نصيب الوكيل صفر');
eq(r2(na.client_price), r2(withAgent.client_price), 'سعر العميل مااتغيرش');
eq(r2(na.diesel), r2(withAgent.diesel + withAgent.agent), 'نصيب الوكيل اتحوّل لديزل بالظبط');
ok(na.warnings.some((w) => /مفيش وكيل/.test(w)), 'تحذير واضح إن مفيش وكيل', na.warnings);

// ---------------------------------------------------------------------------
console.log('\n== ٤) مفتاح التأمين: مقفول ⇒ العميل أقل بمقدار الاحتياطي، وديزل مايتحركش');
const onB = MR.build(16400, { settings: { insurance_premium: 'on' } });
const offB = MR.build(16400, { settings: { insurance_premium: 'off' } });
same(offB, oracle(16400, { ins_on: false }), 'المفتاح مقفول — مطابق للمعادلة');
eq(offB.insurance_reserve, 0, 'الاحتياطي صفر');
eq(r2(offB.diesel), r2(onB.diesel), 'نصيب ديزل مااتغيرش (٨٪ من الأساس)');
eq(r2(offB.client_price), r2(onB.client_price - onB.insurance_reserve), 'والعميل قل بمقدار الاحتياطي بالظبط');
ok(offB.warnings.some((w) => /مفتاح التأمين مقفول/.test(w)), 'تحذير إن المفتاح مقفول', offB.warnings);

// ---------------------------------------------------------------------------
console.log('\n== ٥) وضع المبلغ الثابت');
const fx = MR.build(16400, { settings: { insurance_premium: 'on', insurance_mode: 'fixed', insurance_fixed_amount: 500 } });
same(fx, oracle(16400, { ins_mode: 'fixed', ins_fixed: 500 }), 'المبلغ الثابت ٥٠٠ — مطابق للمعادلة');
eq(fx.insurance_reserve, 500.00, 'الاحتياطي = المبلغ الثابت');
ok(fx.insurance_mode === 'fixed', 'الوضع fixed اتفعّل', fx.insurance_mode);
ok(fx.closes === true, 'بيقفل');
ok(!fx.warnings.some((w) => /النسبة المتوقعة/.test(w)), 'مفيش تحذير كاذب عن نسبة ديزل (الديزل ٨٪ من الأساس في كل الأوضاع)', fx.warnings);

// ---------------------------------------------------------------------------
console.log('\n== ٦) المصاريف جوّه سعر العميل (قرار محمد ٣١ ديسمبر «والمصاريف تدخل»)');
const ex = MR.build(16400, { settings: { insurance_premium: 'on' }, extras: 1500 });
same(ex, oracle(16400, { extras: 1500 }), 'مصاريف ١٬٥٠٠ — مطابق للمعادلة');
eq(r2(ex.client_price), r2(onB.client_price + 1500), 'سعر العميل زاد بسعر المصاريف (مش بند مارّ)');
eq(r2(ex.admin), r2(onB.admin), 'الإداري على أجر النقل بس — المصاريف مش في وعاءه');
eq(r2(ex.freight_price), r2(onB.client_price), 'أجر النقل لوحده زي ما هو');
eq(r2(ex.pre_vat), r2(ex.client_price), 'قبل الضريبة = سعر العميل (مفيش إداري فوقه)');
ok(ex.closes === true, 'الإقفال: المالك + الأنصبة + المصاريف = سعر العميل');

// ---------------------------------------------------------------------------
console.log('\n== ٧) النسب من الإعدادات مش من الكود');
const cust = MR.build(16400, { settings: { insurance_premium: 'on', admin_fee_pct: 0.05, agent_commission_pct: 0.01, insurance_reserve_pct: 0.20, diesel_pct: 0.10, vat_rate: 0.10 } });
same(cust, oracle(16400, { admin: 0.05, agent: 0.01, ins_reserve: 0.20, diesel: 0.10, vat: 0.10 }), 'نسب معدّلة من الإعدادات — مطابق للمعادلة');
// الإعداد القديم client_markup_pct مابيحركش سعر العميل — الموديل هو اللي بيحدده
const mk20 = MR.build(16400, { settings: { insurance_premium: 'on', client_markup_pct: 0.20 } });
const mk30 = MR.build(16400, { settings: { insurance_premium: 'on', client_markup_pct: 0.30 } });
eq(r2(mk30.client_price), r2(mk20.client_price), 'client_markup_pct مابيغيّرش سعر العميل (القسمة من الموديل)');
eq(r2(mk30.pct.markup_effective), 0.2875, 'الزيادة الفعلية المعروضة ٢٨٫٧٥٪');

// ---------------------------------------------------------------------------
console.log('\n== ٨) سعر متفق عليه بالفعل: المتفق بيقفل، وأقل من القاعدة بيترفض');
const agWant = oracle(46500);
const agAtModel = r2(agWant.client);
const ag = MR.split(agAtModel, 46500, { settings: { insurance_premium: 'on' } });
ok(ag.ok === true, '٨) سعر متفق = سعر القاعدة ⇒ القسمة بتشتغل', ag.ok);
eq(ag.client_price, agAtModel, 'سعر العميل المتفق عليه زي ما هو');
eq(ag.insurance_reserve, agWant.ins, 'التأمين ١٣٪ من الأساس (المالك ÷ ٠٫٨٠)');
eq(ag.agent, agWant.agent, 'الوكيل ٢٪ من الأساس');
eq(r2(ag.diesel), r2(agWant.diesel), 'ديزل الصافية ٥٪ من الأساس (٨٪ − إداري ٣٪)');
eq(ag.admin, agWant.admin, 'الإداري ٣٪ من الأساس — جوّه نصيب ديزل');
eq(r2(ag.diff), r2(agWant.client - 46500), 'الفرق الحقيقي = سعر العميل − المالك');
ok(r2(r2(r2(r2(ag.owner_net + ag.insurance_reserve) + ag.agent) + ag.diesel) + ag.admin) === r2(ag.client_price), 'split بيقفل على سعر العميل المتفق');
// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: ديزل ماتدفعش من جيبها): سعر أقل من اللي يغطي الأنصبة = رفض برسالة
const agLow = MR.split(50000, 46500, { settings: { insurance_premium: 'on' } });
ok(agLow.ok === false && agLow.code === 'DIESEL_NEGATIVE', '٨) سعر متفق أقل من الأنصبة ⇒ مرفوض برسالة', agLow.code);
ok(agLow.shortfall > 0 && /ديزل ماتدفعش/.test(String(agLow.message)), '٨) والرسالة بتقول الناقص صريح', agLow.shortfall);

console.log('\n== ٩) حالات مرفوضة');
const noPrice = MR.build(0, {});
ok(noPrice.ok === false && noPrice.code === 'NO_TRUCK_PRICE', 'من غير سعر عربية: مرفوض بصريح العبارة', noPrice);
const neg = MR.build(-5, {});
ok(neg.ok === false, 'سعر سالب مرفوض');

// ---------------------------------------------------------------------------
console.log('\n== ١٠) بوابات الكود: مفيش نسبة مكتوبة ولا رقم داخلي على نسخة العميل');
const mrSrc = fs.readFileSync(path.join(ROOT, 'moneyrule.js'), 'utf8');
const codeOnly = mrSrc.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');   // من غير التعليقات
ok(!/(0\.93|0\.13|0\.07|0\.18|0\.90)/.test(codeOnly), 'moneyrule.js مفيهوش نسبة قديمة مكتوبة (0.93 · 0.13 · 0.07 · 0.18 · 0.90)');
ok(!/(?<![0-9.])(0\.20|0\.03|0\.02|0\.10|0\.14)(?![0-9])/.test(codeOnly.replace(/DEFAULT_[A-Z_]+/g, '')), 'moneyrule.js مفيهوش نسب مكتوبة — كلها من ratedefaults/الإعدادات');

const bolSrc = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
ok(!/base \/ 0\.93/.test(bolSrc), 'bol.js: النولون القديم (السعر ÷ ٠٫٩٣) اتشال');
ok(/require\('\.\/moneyrule'\)/.test(bolSrc), 'bol.js بيقرا من moneyrule');
// نسخة العميل: القسم بتاع LAY === 'client' لازم مايشاورش على أي رقم داخلي
const clientBlock = (() => { const i = bolSrc.indexOf("if (LAY === 'client')"); return i < 0 ? '' : bolSrc.slice(i, bolSrc.indexOf("} else if (LAY === 'carrier')", i)); })();
ok(clientBlock.length > 200, 'قسم نسخة العميل موجود واتقرا');
ok(clientBlock && !/nawlon|admin3|M\.rule|insurance_reserve|diesel/.test(clientBlock), 'نسخة العميل مفيهاش نولون ولا إداري داخلي ولا تأمينات ولا عمولة ديزل');
ok(clientBlock && /M\.admin_client/.test(clientBlock), 'نسخة العميل بتطبع المصاريف الإدارية كسطر على العميل (عشان الإجمالي يقفل)');

const cpriceSrc = fs.readFileSync(path.join(ROOT, 'clientprice.js'), 'utf8');
ok(/require\('\.\/moneyrule'\)/.test(cpriceSrc), 'clientprice.js (الدالة الواحدة لسعر العميل) بتبني بالقاعدة');
const plSrc = fs.readFileSync(path.join(ROOT, 'pricelayer.js'), 'utf8');
ok(/insurance_reserve_pct/.test(plSrc), 'pricelayer: التأمينات من الفرق بقت من الإعدادات');
ok(/clientMarkupPct|insuranceReservePct/.test(plSrc), 'pricelayer: النسبتين الجديدتين لهم قارئ واحد');

const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/client_markup_pct/.test(srvSrc) && /insurance_reserve_pct/.test(srvSrc), 'الإعدادين الجديدين ليهم مسار كتابة في /api/settings (مالك فقط + تدقيق)');
ok(/client_markup_pct: require\('\.\/pricelayer'\)\.clientMarkupPct\(\)/.test(srvSrc), 'الإعدادين بيظهروا في قراءة الإعدادات');
ok(/insurance_mode/.test(srvSrc) && /insurance_fixed_amount/.test(srvSrc) && /diesel_commission_pct/.test(srvSrc), 'وضع التأمين ومبلغه ونسبة ديزل ليهم مسار كتابة (مالك فقط + أوديت)');
ok(/insurance_mode: require\('\.\/pricelayer'\)\.insuranceMode\(\)/.test(srvSrc), 'وضع التأمين ومبلغه بيظهروا في قراءة الإعدادات');

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
