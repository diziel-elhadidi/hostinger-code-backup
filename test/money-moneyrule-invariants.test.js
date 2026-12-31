'use strict';
// ============================================================================
// test/money-moneyrule-invariants.test.js (٣١ ديسمبر ٢٠٢٦ — عمى «ثوابت القاعدة»)
//   moneyrule.js هو المحرك اللي كل الفلوس بتتحسب بيه، ومكانش فيه تيست واحد
//   بيحرس **ثوابته** — بس تيستات بتقيس أرقام في مسارات تانية.
//   اللي هنا بيقيس القاعدة نفسها، والافتراضيات من ratedefaults (مش أرقام بإيد):
//   • الأنصبة بتجمع سعر العميل بالقرش — على أي سعر عربية
//   • الديزل مبيبقاش سالب في النسب الشغّالة
//   • مسار hasAgent=false
//   • وضع التأمين الثابت
//   • الإداري فوق سعر العميل · الضريبة على (العميل + الإداري + الإضافات)
//   node test/money-moneyrule-invariants.test.js
// ============================================================================
const MR = require('../moneyrule');
const RD = require('../ratedefaults');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
// ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103): الأساس B = سعر المالك ÷ نسبة المالك — التأمين والوكيل والديزل نسب منه.
const Bof = (x) => r2(x.truck / x.pct.truck_pct);

const DEF = {
  markup: RD.DEFAULT_CLIENT_MARKUP_PCT, admin: RD.DEFAULT_ADMIN_ON_TOP_PCT,
  agent: RD.DEFAULT_AGENT_PCT, ins_reserve: RD.DEFAULT_INSURANCE_RESERVE_PCT,
  vat: RD.DEFAULT_VAT_PCT, diesel: RD.DEFAULT_DIESEL_COMMISSION_PCT,
};

// ١) الافتراضيات بتيجي من ratedefaults مش من رقم في المحرك
const ON = { insurance_premium: 'on' }, OFF = { insurance_premium: 'off' };
const b = MR.build(16400, { settings: ON });
ok(b.ok === true, '١) build(١٦٤٠٠) بيرجع نتيجة', JSON.stringify(b).slice(0, 160));
ok(b.pct.markup === DEF.markup, '١) markup من ratedefaults', b.pct.markup + ' / ' + DEF.markup);
ok(b.pct.agent === DEF.agent, '١) agent من ratedefaults', b.pct.agent + ' / ' + DEF.agent);
ok(b.pct.ins_reserve === DEF.ins_reserve, '١) تأمين من ratedefaults', b.pct.ins_reserve + ' / ' + DEF.ins_reserve);

// ١ب) مفتاح التأمين: مقفول ⇒ احتياطي صفر ومفيش خصم من ديزل · مفتوح ⇒ النسبة
const offB = MR.build(16400, { settings: OFF });
const onB = MR.build(16400, { settings: ON });
ok(offB.insurance_reserve === 0, '١ب) المفتاح مقفول ⇒ احتياطي التأمين صفر', offB.insurance_reserve);
ok(onB.insurance_reserve === r2(Bof(onB) * onB.pct.ins_reserve), '١ب) المفتاح مفتوح ⇒ الاحتياطي = النسبة من الأساس B', onB.insurance_reserve + ' vs ' + r2(Bof(onB) * onB.pct.ins_reserve));
ok(onB.insurance_reserve > 0, '١ب) والمفتوح مش صفر', onB.insurance_reserve);
// ٣١ ديسمبر ٢٠٢٦ (الموديل ١٠٣): الديزل ٨٪ من الأساس ومابيتحركش من المفتاح — الاحتياطي بيدخل في سعر العميل.
ok(r2(offB.diesel) === r2(onB.diesel), '١ب) نصيب ديزل مااتغيرش من المفتاح (٨٪ من الأساس)', offB.diesel + ' / ' + onB.diesel);
ok(r2(offB.client_price) === r2(onB.client_price - onB.insurance_reserve), '١ب) والعميل قل بمقدار الاحتياطي بالظبط', offB.client_price + ' / ' + onB.client_price + ' · ' + onB.insurance_reserve);
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): الإداري بند جوّه نصيب ديزل — لازم يبقى في الإقفال.
const _cl = (x) => r2(r2(r2(r2(x.truck + x.insurance_reserve) + x.agent) + x.diesel) + x.admin) === x.client_price;
ok(_cl(offB) && _cl(onB), '١ب) الحالتين بيقفلوا', '');
ok(MR.build(16400, { settings: {} }).insurance_reserve === 0, '١ب) الافتراضي (مفيش إعداد) = مقفول = صفر', MR.build(16400, { settings: {} }).insurance_reserve);
const offFx = MR.build(16400, { settings: OFF, cfg: { ins_mode: 'fixed', ins_fixed: 1500 } });
ok(offFx.insurance_reserve === 0, '١ب) وضع المبلغ الثابت بيتقفل كمان مع المفتاح', offFx.insurance_reserve);

// ٢) الإقفال: العربية + تأمينات + وكيل + ديزل = سعر العميل
const closes = (x) => r2(r2(r2(r2(x.truck + x.insurance_reserve) + x.agent) + x.diesel) + x.admin) === x.client_price;
ok(closes(b) && b.closes === true, '٢) الأنصبة + الإداري بتجمع سعر العميل', [b.truck, b.insurance_reserve, b.agent, b.diesel, b.admin, b.client_price].join(' + '));
ok(b.diesel >= 0, '٢) الديزل موجب بالنسب الشغّالة', b.diesel);

// ٣) الإقفال على ٢٠٠ سعر عربية مختلف
let bad = 0, negDiesel = 0, firstBad = null;
for (let i = 0; i < 200; i++) {
  const P = r2(Math.pow(10, 2 + Math.random() * 4.7));   // ١٠٠ .. ٥ مليون
  const x = MR.build(P, { settings: ON });
  if (!x.ok) { bad++; firstBad = firstBad || ('NO_OK ' + P); continue; }
  if (!closes(x)) { bad++; firstBad = firstBad || (P + ' → ' + [x.truck, x.insurance_reserve, x.agent, x.diesel, x.client_price].join('/')); }
  if (x.diesel < 0) negDiesel++;
}
ok(bad === 0, '٣) ٢٠٠ سعر عربية كلهم بيقفلوا على القرش', firstBad);
ok(negDiesel === 0, '٣) الديزل مبيبقاش سالب في أي سعر', negDiesel + ' سعر بالسالب');

// ٤) مسار مفيش وكيل: نصيب الوكيل بيروح للديزل والإقفال بيفضل
const na = MR.build(16400, { settings: ON, hasAgent: false });
ok(na.agent === 0, '٤) hasAgent=false ⇒ نصيب الوكيل صفر', na.agent);
ok(closes(na), '٤) ولسه بيقفل', [na.truck, na.insurance_reserve, na.agent, na.diesel, na.client_price].join(' + '));
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): «من غير وكيل: العميل بيدفع زي ما هو، والـ٢٠٠ بتروح لديزل».
ok(r2(na.client_price) === r2(b.client_price), '٤) سعر العميل مااتغيرش لما مفيش وكيل', na.client_price + ' / ' + b.client_price);
ok(r2(na.diesel) === r2(b.diesel + b.agent), '٤) ونصيب الوكيل اتحوّل لديزل بالظبط', na.diesel + ' / ' + (b.diesel + b.agent));
ok(na.warnings.some((w) => /مفيش وكيل/.test(w)), '٤) وتحذير «مفيش وكيل» ظاهر', JSON.stringify(na.warnings).slice(0, 140));

// ٥) وضع التأمين الثابت بالجنيه
const fx = MR.build(16400, { settings: ON, cfg: { ins_mode: 'fixed', ins_fixed: 1500 } });
ok(fx.ok && fx.insurance_mode === 'fixed', '٥) وضع fixed شغّال', fx.insurance_mode);
ok(fx.insurance_reserve === 1500, '٥) التأمين = المبلغ الثابت مش نسبة', fx.insurance_reserve);
ok(closes(fx), '٥) وبيقفل', [fx.truck, fx.insurance_reserve, fx.agent, fx.diesel, fx.client_price].join(' + '));

// ٦) التأمين والوكيل من سعر العربية مش من سعر العميل
ok(b.insurance_reserve === r2(Bof(b) * b.pct.ins_reserve), '٦) التأمين نسبة من الأساس B (المالك ÷ ٠٫٨٠)', b.insurance_reserve + ' vs ' + r2(Bof(b) * b.pct.ins_reserve));
ok(b.agent === r2(Bof(b) * b.pct.agent), '٦) الوكيل نسبة من الأساس B', b.agent + ' vs ' + r2(Bof(b) * b.pct.agent));
ok(b.client_price === r2(r2(r2(r2(b.truck + b.insurance_reserve) + b.diesel) + b.agent) + b.admin), '٦) والعميل = المالك + الأنصبة + الإداري (جوّه ديزل) بالقرش', b.client_price);

// ٧) الإداري فوق سعر العميل، والضريبة على (العميل + الإداري + الإضافات)
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد «الإداري جوّه الـ٨٠٠»): ٣٪ من الأساس B، جوّه نصيب ديزل — مش فوق سعر العميل.
ok(b.admin === r2(Bof(b) * b.pct.admin), '٧) الإداري ٣٪ من الأساس B', b.admin + ' vs ' + r2(Bof(b) * b.pct.admin));
ok(b.freight_before_vat === b.client_price, '٧) قبل الضريبة = سعر العميل (مفيش إداري فوقه)', b.freight_before_vat + ' / ' + b.client_price);
ok(r2(b.diesel + b.admin) === r2(Bof(b) * b.pct.diesel), '٧) وديزل الصافية + الإداري = ٨٪ من الأساس', b.diesel + ' + ' + b.admin);
ok(b.vat === r2(b.pre_vat * b.pct.vat), '٧) الضريبة على الإجمالي', b.vat);
ok(b.total === r2(b.pre_vat + b.vat), '٧) الإجمالي = قبل الضريبة + الضريبة', b.total);

// ٨) الإضافات مارّة: بتتضاف على العميل من غير markup ولا إداري
const ex = MR.build(16400, { settings: ON, extras: 500 });
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد «والمصاريف تدخل»): الإضافة جوّه سعر العميل، والإداري على أجر النقل بس.
ok(ex.client_price === r2(b.client_price + 500), '٨) الإضافة زوّدت سعر العميل بالمبلغ بالظبط', ex.client_price + ' / ' + b.client_price);
ok(ex.admin === b.admin, '٨) ومزوّدتش الإداري', ex.admin + ' / ' + b.admin);
ok(ex.freight_price === b.client_price, '٨) وأجر النقل لوحده مااتغيرش', ex.freight_price + ' / ' + b.client_price);
ok(ex.pre_vat === ex.client_price, '٨) وقبل الضريبة = سعر العميل (والمصاريف جوّاه)', ex.pre_vat);

// ٩) مفيش سعر عربية ⇒ مفيش حساب
ok(MR.build(0, { settings: {} }).ok === false, '٩) سعر صفر ⇒ مرفوض');
ok(MR.build(-100, { settings: {} }).ok === false, '٩) سعر سالب ⇒ مرفوض');

// ١٠) split على سعر عميل متفق عليه: بيوزّع ومبيغيّرش سعر العميل
const sp = MR.split(b.total, 16400, { settings: ON });
ok(sp.ok === true, '١٠) split بيرجع نتيجة', JSON.stringify(sp).slice(0, 160));
if (sp.ok) {
  const spCloses = r2(r2(r2(r2(sp.truck + sp.insurance_reserve) + sp.agent) + sp.diesel) + sp.admin) === sp.client_price;
  ok(spCloses, '١٠) split بيقفل كمان (مع الإداري)', [sp.truck, sp.insurance_reserve, sp.agent, sp.diesel, sp.admin, sp.client_price].join(' + '));
  ok(sp.diesel >= 0, '١٠) ديزل split مش سالب', sp.diesel);
}


// ١٢) الزيادة فوق الحد الأدنى ⇒ كلها لديزل (قرار محمد ٣١ ديسمبر)
const base = MR.build(16400, { settings: ON });
const higher = r2(base.client_price * 1.15);
const spH = MR.split(higher, 16400, { settings: ON });
ok(spH.ok === true, '١٢) split على سعر أعلى من الحد الأدنى', JSON.stringify(spH).slice(0, 140));
ok(spH.truck === base.truck, '١٢) نصيب العربية زي الحد الأدنى بالظبط', spH.truck + ' / ' + base.truck);
ok(spH.agent === base.agent, '١٢) نصيب الوكيل زي الحد الأدنى بالظبط', spH.agent + ' / ' + base.agent);
ok(spH.insurance_reserve === base.insurance_reserve, '١٢) احتياطي التأمين زي الحد الأدنى', spH.insurance_reserve + ' / ' + base.insurance_reserve);
ok(r2(spH.diesel - base.diesel) === r2(higher - base.client_price), '١٢) الفرق كله راح لديزل', (spH.diesel - base.diesel) + ' / ' + r2(higher - base.client_price));
ok(r2(r2(r2(r2(spH.truck + spH.insurance_reserve) + spH.agent) + spH.diesel) + spH.admin) === spH.client_price, '١٢) ولسه بيقفل', '');
// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد): سعر أقل من اللي يغطي الأنصبة ⇒ رفض، مش ديزل بالسالب.
const spL = MR.split(r2(base.client_price * 0.9), 16400, { settings: ON });
ok(spL.ok === false && spL.code === 'DIESEL_NEGATIVE', '١٢) سعر أقل من الأنصبة ⇒ مرفوض برسالة (مش ديزل بالسالب)', spL.code);
ok(spL.truck === base.truck && spL.agent === base.agent, '١٢) سعر أقل من الحد الأدنى: العربية والوكيل ما بيتحركوش', spL.truck + ' · ' + spL.agent);
ok(spL.diesel < base.diesel, '١٢) والنقص بيتخصم من ديزل', spL.diesel + ' < ' + base.diesel);

console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
process.exit(fails ? 1 : 0);
