'use strict';
// ============================================================================
// moneyrule.js — قاعدة الفلوس (٢٩ ديسمبر ٢٠٢٦، محمد — تليجرام 302502545 · 302517259 · 302537896 · 302538934)
//
//   سعر العربية المتفق عليه = X
//   ١) سعر العميل            = X × (1 + markup)
//   ٢) الفرق (= markup × X)  = تأمينات محجوزة — نسبة من سعر العربية، أو **مبلغ ثابت بالجنيه** (وضع fixed)
//                              (insurance_mode = percent | fixed · insurance_fixed_amount)
//                            + وكيل (agent × X)
//                            + الباقي = عمولة ديزل
//   ٣) مصاريف إدارية         = admin × سعر العميل — **تُضاف فوقه** على حساب العميل
//   ٤) ضريبة القيمة المضافة  = vat × (سعر العميل + الإداري)
//
// مثال محمد المرجعي (X = ١٦٬٤٠٠) — بعد تصحيحه ٢٩ ديسمبر (تلجرام 302543473 · 302548727):
//   الفرق ٣٬٢٨٠ · تأمينات ١٬٦٤٠ (١٠٪ من ١٦٬٤٠٠) · وكيل ٣٢٨ · ديزل ١٬٣١٢ (٨٪ من ١٦٬٤٠٠) · سعر العميل ١٩٬٦٨٠
//   إداري ٥٩٠٫٤٠ · قبل الضريبة ٢٠٬٢٧٠٫٤٠ · ضريبة ٢٬٨٣٧٫٨٦ · إجمالي العميل ٢٣٬١٠٨٫٢٦
//
// قواعد ثابتة في الملف ده:
//   • مفيش نسبة مكتوبة هنا. الافتراضيات في ratedefaults.js، والشغّال من الإعدادات.
//   • نصيب العربية = سعرها المتفق عليه **بالظبط** — التأمين والوكيل بيتحجزوا من الفرق فوقه،
//     مش بيتخصموا من العربية (قرار محمد ٢٩ ديسمبر: «العربية تتفق على مبلغ يزيد عليه ٢٠٪»).
//   • عمولة ديزل = **الباقي** بعد التأمينات والوكيل — بتتحسب بالطرح مش بنسبة، فالمجموع بيقفل
//     على قرش الفرق دايمًا مهما كانت النسب.
//   • الإضافات (طريق · عطلة · انتظار) بنود مارّة: بتتضاف على فاتورة العميل بالظبط،
//     من غير markup ومن غير إداري — زي قاعدة ٢٨ ديسمبر (الإداري على أجر النقل بس).
// ============================================================================
const RD = require('./ratedefaults');

// تقريب القرش — نفس دالة باقي الملفات المالية
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const pctOk = (v, d) => (v == null || v === '' || !Number.isFinite(+v) || +v < 0 || +v >= 0.9) ? d : +v;

// ٣١ ديسمبر ٢٠٢٦ (AGENT-PCT-TWO-STORES): شاشة الإعدادات بتكتب agent_commission_pct في sales_layer
// (اللي pricelayer بيقرا منه)، وmoneyrule كان بيقرا settings.agent_commission_pct بس ⇒ تغيير النسبة
// من الشاشة كان بيغيّر المعروض ويسيب الحساب على ٢٪. المصدر بقى واحد: الإعداد، وبعده نفس اللي
// pricelayer بيرجّعه (ratesFor) — والقيمة النهائية هي اللي بتحسب.
function _salesAgentPct() {
  try {
    const PL = require('./pricelayer');
    const r = PL.ratesFor('single');
    const v = r && +r.agent_pct;
    return (Number.isFinite(v) && v >= 0 && v < 0.9) ? v : null;
  } catch (e) { return null; }
}

// النسب الشغّالة. override بييجي من الإعدادات أو من نداء واحد (شاشة/تيست) — الترتيب: override > الإعدادات > الافتراضي.
function cfg(over, settings) {
  const o = over || {}, S = settings || {};
  return {
    markup: pctOk(o.markup != null ? o.markup : S.client_markup_pct, RD.DEFAULT_CLIENT_MARKUP_PCT),        // سعر العميل فوق سعر العربية
    admin: pctOk(o.admin != null ? o.admin : S.admin_fee_pct, RD.DEFAULT_ADMIN_ON_TOP_PCT),                  // إداري على سعر العميل (فوقه)
    agent: pctOk(o.agent != null ? o.agent : (S.agent_commission_pct != null && S.agent_commission_pct !== '' ? S.agent_commission_pct : _salesAgentPct()), RD.DEFAULT_AGENT_PCT),   // وكيل من الأساس B
    ins_reserve: pctOk(o.ins_reserve != null ? o.ins_reserve : S.insurance_reserve_pct, RD.DEFAULT_INSURANCE_RESERVE_PCT),   // تأمينات من سعر العربية
    // مفتاح التأمين (settings.insurance_premium · الافتراضي مقفول — قرار محمد ٢٨ ديسمبر).
    // مقفول ⇒ احتياطي التأمين صفر ومفيش أي خصم من نصيب ديزل.
    // المفتاح: تجاوز صريح (o.ins_on) > الإعدادات الممررة (S) > إعدادات القاعدة. cfg صريح من غير settings
    // كان بيقرا المفتاح كأنه مقفول دايمًا — ده كان بيخلي نفس النقلة تطلع برقمين.
    ins_on: (() => {
      let v = o.ins_on != null ? o.ins_on : S.insurance_premium;
      if (v == null) { try { v = (require('./db').getSettings() || {}).insurance_premium; } catch (e) { v = 'off'; } }
      const t = String(v == null ? 'off' : v).trim().toLowerCase();
      return t === 'on' || t === 'true' || t === '1' || t === 'yes' || t === 'نعم';
    })(),
    vat: pctOk(o.vat != null ? o.vat : S.vat_rate, RD.DEFAULT_VAT_RATE),
    // ٢٩ ديسمبر ٢٠٢٦ (شرط محمد 302647849): التأمينات نسبة أو مبلغ ثابت لكل نقلة.
    ins_mode: (String(o.ins_mode != null ? o.ins_mode : S.insurance_mode || '').trim() === 'fixed') ? 'fixed' : 'percent',
    ins_fixed: (() => { const v = +(o.ins_fixed != null ? o.ins_fixed : S.insurance_fixed_amount); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0; })(),
    // نسبة ديزل المتوقعة — للفحص والتنبيه بس؛ العمولة نفسها **الباقي** عشان الإقفال يفضل على صفر.
    // ٣١ ديسمبر ٢٠٢٦: المفتاح الرسمي لنسبة ديزل هو `diesel_pct` (نفس اللي pricelayer بيقرا منه) —
    // `diesel_commission_pct` بيفضل fallback. قبل كده كان بيقرا التاني بس، فالإعداد من الشاشة مابيوصلش للمحرك.
    diesel: pctOk(o.diesel != null ? o.diesel : ((S.diesel_pct != null && S.diesel_pct !== '') ? S.diesel_pct : S.diesel_commission_pct), RD.DEFAULT_DIESEL_COMMISSION_PCT),
    // ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103): الأساس المرجعي = سعر المالك ÷ نسبة المالك (٨٠٪)
    truck_pct: (() => { const v = +(o.truck_pct != null ? o.truck_pct : S.truck_pct); return Number.isFinite(v) && v > 0 && v < 1 ? v : RD.DEFAULT_TRUCK_PCT; })(),
  };
}

// قراءة الإعدادات من قاعدة النظام. الفشل بيرجع الافتراضيات — الحساب مايوقعش، والافتراضي هو قرار محمد.
function cfgFromDb(over) {
  let S = {};
  try { S = require('./db').getSettings() || {}; } catch (e) { S = {}; }
  return cfg(over, S);
}

// ---------------------------------------------------------------------------
// build(truckPrice, opts) — كل أرقام القاعدة من سعر العربية لوحده.
//   truckPrice : سعر العربية المتفق عليه (X) — الرقم الوحيد المطلوب.
//   opts.extras      : بنود مارّة على العميل (طريق · عطلة · انتظار · مصروفات) — من غير markup/إداري.
//   opts.hasAgent    : false = مفيش وكيل على العربية ⇒ نصيب الوكيل صفر ويروح لديزل.
//   opts.cfg / opts.settings : تجاوز النسب (شاشة/تيست).
// بيرجع كل المبالغ بالقرش + النسب اللي اتطبقت + تحذيرات.
// ---------------------------------------------------------------------------
function build(truckPrice, opts) {
  const o = opts || {};
  const P = +truckPrice;
  if (!(P > 0)) return { ok: false, code: 'NO_TRUCK_PRICE', message: 'سعر العربية المتفق عليه مش مسجّل — القاعدة محتاجة رقم موجب' };
  // ٣١ ديسمبر ٢٠٢٦: تجاوز جزئي ({cfg:{...}}) كان بيستبدل الإعدادات كلها بالافتراضيات — بقى يتراكب فوقها.
  const c = o.settings ? cfg(o.cfg || {}, o.settings) : cfgFromDb(o.cfg || {});
  const extras = r2(Math.max(0, +o.extras || 0));
  const hasAgent = o.hasAgent !== false;   // الافتراضي: فيه وكيل؛ اللي عارف إن مفيش وكيل بيقولها صريح

  const truck = r2(P);
  let clientPrice = 0;                              // سعر العميل قبل الإداري — بيتحسب تحت من الأنصبة
  // التأمينات: وضع percent = نسبة من سعر العربية · وضع fixed = مبلغ ثابت بالجنيه (شرط محمد 302647849)
  // ٣١ ديسمبر ٢٠٢٦ (محمد، عبر main): الأنصبة كلها نسبة من **سعر العميل** — تأمين ١٣٪ · ديزل ٨٪ · وكيل ٢٪
  // — والباقي للمالك. على نقلة ١٠٠٬٠٠٠: تأمين ١٣٬٠٠٠ · ديزل ٨٬٠٠٠ · وكيل ٢٬٠٠٠ · المالك ٧٧٬٠٠٠.
  // ٣١ ديسمبر ٢٠٢٦ (محمد، عبر main — بيلغي قرار ٢٠ ديسمبر): «من العربية — يحاسب عليها من عمولة ديزل مش من حساب العربية»
  //   العربية بتاخد سعرها المتفق · التأمين نسبة من سعر العميل · الوكيل نسبة من **سعر العربية** وبيتحملها **ديزل**
  //   · وديزل = الباقي (بيقفل بالطرح).
  // ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103 — قرار محمد): سعر العميل = مجموع الأنصبة.
  //   الأساس المرجعي B = سعر المالك ÷ نسبة المالك (٨٠٪) · تأمين ١٣٪ من B · ديزل ٨٪ من B · وكيل ٢٪ من B
  //   · العميل = المالك + التأمين + الديزل + الوكيل. على مالك ٨٠٬٠٠٠: B=١٠٠٬٠٠٠ ⇒ عميل ١٠٣٬٠٠٠.
  const _base = r2(truck / c.truck_pct);
  const ownerNet = r2(truck);
  const insuranceReserve = !c.ins_on ? 0 : (c.ins_mode === 'fixed' ? r2(c.ins_fixed) : r2(_base * c.ins_reserve));
  const agent = hasAgent ? r2(_base * c.agent) : 0;
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): «من غير وكيل: العميل بيدفع زي ما هو، والـ٢٠٠ بتروح لديزل».
  //   يعني نصيب الوكيل بيتحوّل لعمولة ديزل — سعر العميل **ماينزلش** لما النقلة تبقى من غير وكيل.
  const dieselGross = r2(_base * c.diesel + (hasAgent ? 0 : r2(_base * c.agent)));
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322853570 «والمصاريف تدخل»): مصاريف الطريق والإضافات **جوّه سعر العميل**،
  // مش بند مارّ بيتضاف بعدين. كانت ناقصة ١٬٥٠٠ في المثال: العميل بيدفع الموديل + المصاريف.
  const freightPrice = r2(ownerNet + insuranceReserve + dieselGross + agent);
  clientPrice = r2(freightPrice + extras);
  // ٣١ ديسمبر ٢٠٢٦: «الفرق» بقى الفرق الحقيقي بين العميل والمالك (= ٢٣٪ من الأساس B = ٢٨٫٧٥٪ من المالك).
  // الإعداد client_markup_pct (٢٠٪) مابيحددش سعر العميل تاني — بيتعرض للعلم بس (markup_setting).
  const diff = r2(clientPrice - truck);
  const _markupEff = +((((+c.ins_reserve * (c.ins_on ? 1 : 0)) + (+c.diesel) + (hasAgent ? +c.agent : 0)) / (+c.truck_pct || 0.8))).toFixed(4);
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746 «الإداري جوّه الـ٨٠٠»): الإداري ٣٪ من الأساس B **بند جوّه نصيب ديزل**،
  // مش بيتضاف على سعر العميل. على مالك ٨٠٬٠٠٠: العميل ١٠٣٬٠٠٠ بالظبط، والإداري ٣٬٠٠٠ بيتخصم من الـ٨٬٠٠٠
  // ⇒ ديزل الصافية ٥٬٠٠٠. والضريبة على سعر العميل — مفيش إداري فوقه.
  const admin = r2(_base * c.admin);
  const diesel = r2(dieselGross - admin);
  const freightBeforeVat = clientPrice;
  const preVat = clientPrice;
  const vat = r2(preVat * c.vat);
  const total = r2(preVat + vat);                     // إجمالي العميل

  const warnings = [];
  if (diesel < 0) warnings.push('نصيب ديزل بالسالب (' + diesel + '): التأمينات + الوكيل أكبر من الفرق — راجع النسب');
  // النسبة المتوقعة (diesel_commission_pct) للفحص بس — الرقم الشغال هو الباقي
  const _expDiesel = r2(_base * c.diesel);   // ٣١ ديسمبر ٢٠٢٦: ٨٪ من الأساس B مش من سعر المالك
  if (Math.abs(_expDiesel - dieselGross) > 0.01) warnings.push('نصيب ديزل الإجمالي ' + dieselGross + ' مختلف عن النسبة المتوقعة ' + Math.round(c.diesel * 100) + '٪ (' + _expDiesel + ')');
  if (!hasAgent && +c.agent > 0) warnings.push('مفيش وكيل على العربية: نصيب الوكيل (' + r2(_base * c.agent) + ') اتحوّل لعمولة ديزل — سعر العميل مااتغيرش');
  if (!c.ins_on) warnings.push('مفتاح التأمين مقفول (insurance_premium=off): احتياطي التأمين صفر ومفيش خصم من ديزل');
  else if (+c.ins_reserve === 0) warnings.push('التأمينات المحجوزة صفر — مفيش حجز على سعر العربية');
  if (extras > 0) warnings.push('مصاريف/إضافات ' + extras + ' جوّه سعر العميل: عليها ضريبة، ومن غير إداري (الإداري على أجر النقل بس)');

  // اختبار الإقفال: العربية + تأمينات + وكيل + ديزل = سعر العميل · والضريبة على (سعر العميل + الإداري + الإضافات)
  const closes = r2(r2(r2(r2(r2(ownerNet + insuranceReserve) + agent) + diesel) + admin) + extras) === clientPrice;

  return {
    ok: true, closes,
    truck, diff, client_price: clientPrice, freight_price: freightPrice, owner_net: ownerNet, insurance_reserve: insuranceReserve,
    agent, diesel, diesel_gross: dieselGross, diesel_plus_admin: dieselGross,
    admin, freight_before_vat: freightBeforeVat, extras, pre_vat: preVat, vat, total,
    pct: { markup: c.markup, markup_effective: _markupEff, truck_pct: c.truck_pct, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: c.diesel },
    insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed,
    has_agent: hasAgent, warnings,
  };
}

// ---------------------------------------------------------------------------
// من سعر عميل معروف لسعر العربية: X = client / (1 + markup). مفيدة للقراءة العكسية والفحص.
// ---------------------------------------------------------------------------
//  ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103): القراءة العكسية بقت عكس **الموديل** نفسه، مش عكس
//  markup الإعداد. عميل = مالك × (١ + ٠٫٢٣/٠٫٨٠) + (تأمين ثابت لو الوضع fixed) ⇒ مالك = (عميل − ثابت) ÷ ١٫٢٨٧٥.
//  قبل كده كانت ÷ ١٫٢٠ ⇒ مالك أكبر من الحقيقة ٧٪، والوكيل والتأمين يطلعوا غلط على أي نقلة من غير سعر مالك مسجّل.
function truckFromClient(clientPrice, over) {
  const c = over ? cfg(over) : cfgFromDb();
  const P = +clientPrice;
  if (!(P > 0)) return null;
  const tp = +c.truck_pct || 0.8;
  const fixedIns = (c.ins_on && c.ins_mode === 'fixed') ? +c.ins_fixed || 0 : 0;
  const sharePct = (c.ins_on && c.ins_mode !== 'fixed' ? +c.ins_reserve : 0) + (+c.diesel) + (+c.agent);
  return r2((P - fixedIns) / (1 + (sharePct / tp)));
}

// ---------------------------------------------------------------------------
// split(clientPrice, truckPrice, opts) — توزيع سعر عميل **متفق عليه بالفعل** (عرض مقبول) على القاعدة.
//   سعر العميل مايتغيّرش (اتقال لعميل)، والتوزيع بيحصل على الفرق الحقيقي:
//   تأمينات = ins_reserve × سعر العربية · وكيل = agent × سعر العربية · ديزل = الباقي · والإداري فوق.
//   deviation = الفرق بين السعر المتفق عليه وسعر القاعدة (X × 1+markup) — للمراجعة، مش بيتعدّل تلقائيًا.
// ---------------------------------------------------------------------------
function split(clientPrice, truckPrice, opts) {
  const o = opts || {};
  const P = +clientPrice, X = +truckPrice;
  if (!(P > 0) || !(X > 0)) return { ok: false, code: 'MISSING_PRICE', message: 'سعر العميل وسعر العربية لازم يكونوا موجبين' };
  // ٣١ ديسمبر ٢٠٢٦: نفس الإصلاح — تجاوز النقلة بيتراكب فوق إعدادات القاعدة مش بيستبدلها.
  const c = o.settings ? cfg(o.cfg || {}, o.settings) : cfgFromDb(o.cfg || {});
  const hasAgent = o.hasAgent !== false;
  const client = r2(P), truck = r2(X);
  const diff = r2(client - truck);
  // نفس قاعدة العميل = مجموع الأنصبة: الأساس B = المالك ÷ نسبة المالك · والأنصبة نسبة من B
  const _base = r2(truck / c.truck_pct);
  const ownerNet = r2(truck);
  const insuranceReserve = !c.ins_on ? 0 : (c.ins_mode === 'fixed' ? r2(c.ins_fixed) : r2(_base * c.ins_reserve));
  const agent = hasAgent ? r2(_base * c.agent) : 0;
  // ٣١ ديسمبر ٢٠٢٦: ديزل = الباقي (العميل − المالك − التأمين − الوكيل). لما سعر العميل يطلع من
  // المعادلة بالظبط (مالك × ١٫٢٨٧٥) الباقي = ٨٪ من الأساس بالقرش؛ ولما السعر المتفق يبعد عن
  // المعادلة (فوق أو تحت) الفرق كله بيروح لديزل — قاعدة محمد: «أي فرق بعد الوكيل يفضل مع ديزل».
  const extras = r2(Math.max(0, +o.extras || 0));
  const freight = r2(client - extras);            // أجر النقل = سعر العميل ناقص المصاريف
  const dieselRule = r2(_base * c.diesel);
  // سعر العميل بالقاعدة = مالك + الأنصبة — والفرق عنه هو الانحراف (مش markup الإعداد)
  const ruleDiff = r2((_base * ((c.ins_on ? c.ins_reserve : 0) + c.diesel + (hasAgent ? c.agent : 0))) + ((c.ins_on && c.ins_mode === 'fixed') ? (r2(c.ins_fixed) - (_base * c.ins_reserve)) : 0));
  const dieselGross = r2(client - ownerNet - insuranceReserve - agent - extras);
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): الإداري ٣٪ من الأساس جوّه نصيب ديزل — مش فوق سعر العميل.
  const admin = r2(_base * c.admin);
  const diesel = r2(dieselGross - admin);
  const preVat = client;
  const vat = r2(preVat * c.vat);
  const warnings = [];
  if (r2(ruleDiff - diff) !== 0) warnings.push('السعر المتفق عليه مش مطابق للقاعدة: الفرق الحقيقي ' + diff + ' والقاعدة ' + ruleDiff + ' (فرق ' + r2(diff - ruleDiff) + ')');
  // ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد المسجلة: «ممنوع نسبة وكيل أكبر من نسبة العمولة — ديزل ماتدفعش من جيبها»):
  //   نصيب ديزل ممنوع يبقى سالب — الحالة دي **مرفوضة برسالة واضحة**، مش تحذير ويمشي.
  if (diesel < -0.005) {
    return {
      ok: false, code: 'DIESEL_NEGATIVE', client_price: client, truck, freight_price: freight,
      owner_net: ownerNet, insurance_reserve: insuranceReserve, agent, admin, extras,
      diesel_gross: dieselGross, diesel, shortfall: r2(-diesel),
      message: 'سعر العميل ' + client + ' مش مغطي الأنصبة: بعد المالك ' + ownerNet + ' والتأمين ' + insuranceReserve
        + ' والوكيل ' + agent + ' والإداري ' + admin + ' نصيب ديزل بيطلع ' + diesel
        + ' — ديزل ماتدفعش من جيبها. ارفع سعر العميل ' + r2(-diesel) + ' أو عدّل النسب.',
      message_en: 'Client price ' + client + ' does not cover the shares: after owner ' + ownerNet + ', insurance '
        + insuranceReserve + ', agent ' + agent + ' and admin ' + admin + ', the diesel share is ' + diesel
        + ' — diesel never pays out of pocket. Raise the price by ' + r2(-diesel) + ' or change the rates.',
    };
  }
  return {
    ok: true, truck, diff, rule_diff: ruleDiff, deviation: r2(diff - ruleDiff),
    client_price: client, freight_price: freight, owner_net: ownerNet, insurance_reserve: insuranceReserve, agent, diesel, diesel_rule: dieselRule,
    diesel_gross: dieselGross, diesel_plus_admin: dieselGross, admin, extras, pre_vat: preVat, vat, total: r2(preVat + vat),
    pct: { markup: c.markup, markup_effective: +(((((c.ins_on && c.ins_mode !== 'fixed') ? c.ins_reserve : 0) + c.diesel + (hasAgent ? c.agent : 0)) / (+c.truck_pct || 0.8))).toFixed(4), truck_pct: c.truck_pct, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: c.diesel },
    insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed,
    has_agent: hasAgent, warnings,
  };
}

module.exports = { cfg, cfgFromDb, build, split, truckFromClient, r2 };
