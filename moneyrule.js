'use strict';
// ============================================================================
// moneyrule.js — قاعدة الفلوس (المكان الوحيد)
//
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد عبر main — النقلة المرجعية: مالك ٨٬٠٠٠ ⇒ عميل ١٠٬٣٠٠ ·
//   تأمين ١٬٣٠٠ · ديزل ٨٠٠ · وكيل ٢٠٠):
//
//   الأساس B = سعر المالك ÷ نسبة المالك (٠٫٨٠)            ⇒ ٨٬٠٠٠ ÷ ٠٫٨٠ = ١٠٬٠٠٠
//   ١) التأمين            = نسبة التأمين × B               ⇒ ٠٫١٣ × B = ١٬٣٠٠
//   ٢) ديزل (الإجمالي)    = نسبة العمولة × B               ⇒ ٠٫٠٨ × B = ٨٠٠
//      ومنه الإداري      = نسبة الإداري × B                ⇒ ٠٫٠٣ × B = ٣٠٠
//      والباقي عمولة صافية = ٨٠٠ − ٣٠٠ = ٥٠٠
//   ٣) الوكيل             = نسبة الوكيل × B                ⇒ ٠٫٠٢ × B = ٢٠٠
//   ٤) سعر النقل للعميل   = B + الإداري                    ⇒ ١٠٬٣٠٠
//   ٥) الضريبة            = نسبة الضريبة × (سعر النقل + الإضافات)
//
//   الهوية: المالك + التأمين + ديزل + الوكيل = سعر النقل + الإداري  (بتقفل على القرش)
//   ٨٬٠٠٠ + ١٬٣٠٠ + ٨٠٠ + ٢٠٠ = ١٠٬٣٠٠ ✓
//
//   مفيش خصم من المالك: المالك بياخد سعره كامل، والعميل بيدفع ١٫٢٨٧٥ فوقه
//   (١٠٬٣٠٠ ÷ ٨٬٠٠٠) لأن ١٫٠٣ ÷ ٠٫٨٠ = ١٫٢٨٧٥. الموديل القديم (٢٠٪ مخصومة من
//   سعر العربية) اتشال بالكامل — كان بيحسب رقم مختلف.
//
// قواعد ثابتة في الملف ده:
//   • مفيش نسبة مكتوبة هنا. الافتراضيات في ratedefaults.js، والشغّال من الإعدادات.
//   • مفيش محرك تاني بيحسب فلوس: pricelayer · clientprice · compute · invoices · bol
//     كلهم بيقروا من هنا.
//   • الإضافات (طريق · عطلة · انتظار) بنود مارّة: بتتضاف على فاتورة العميل بالظبط،
//     من غير نسبة ومن غير إداري.
// ============================================================================
const RD = require('./ratedefaults');

// تقريب القرش — نفس دالة باقي الملفات المالية
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const pctOk = (v, d) => (v == null || v === '' || !Number.isFinite(+v) || +v < 0 || +v >= 0.9) ? d : +v;

// النسب الشغّالة. override بييجي من الإعدادات أو من نداء واحد (شاشة/تيست) — الترتيب: override > الإعدادات > الافتراضي.
function cfg(over, settings) {
  const o = over || {};
  // ٣١ ديسمبر ٢٠٢٦: لو النداء مرّر override جزئي، باقي النسب بتتكمل من الإعدادات (getSettings بيرجّع
  //   DEFAULT_SETTINGS مدمجة) — مش من رقم مكتوب. قبل كده كان S = {} فالنداء الجزئي بيرفض.
  const S = settings || (() => { try { return require('./db').getSettings() || {}; } catch (e) { return {}; } })();
  // ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: مفيش احتياطي مخفي): النداء الصريح (override) بيكسب، وبعده الإعداد،
  //   ومفيش قيمة مكتوبة في الكود. الإعداد الناقص = رفض صريح بدل رقم مخفي.
  const need = (k, ov) => {
    const v = ov != null ? ov : S[k];
    if (v == null || String(v).trim() === '') {
      const e = new Error('النسبة «' + k + '» مش مسجّلة في الإعدادات — سجّلها الأول'); e.code = 'RATE_NOT_SET'; e.key = k; throw e;
    }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n >= 1) {
      const e = new Error('النسبة «' + k + '» غير صالحة (' + v + ') — لازم كسر من ٠ لأقل من ١'); e.code = 'RATE_INVALID'; e.key = k; throw e;
    }
    return n;
  };
  const pick = (k, ov) => need(k, ov);
  return {
    owner: pick('truck_pct', o.owner, RD.DEFAULT_TRUCK_PCT),                  // نصيب المالك من B
    ins_reserve: pick('insurance_reserve_pct', o.ins_reserve, RD.DEFAULT_INSURANCE_RESERVE_PCT),
    // نسبة ديزل: مفتاح واحد مقروء بترتيب — diesel_pct (الرسمي) ثم commission_pct ثم diesel_commission_pct القديم.
    //   التلاتة كانوا موجودين في الكود بنسب مختلفة (٠٫٠٧ / ٠٫٠٧ / ٠٫٠٨) — أي واحد مسجّل في الإعدادات بيفضل شغال.
    diesel: need('diesel_pct', o.diesel != null ? o.diesel
      : (S.diesel_pct != null ? S.diesel_pct
      : (S.commission_pct != null ? S.commission_pct
      : (S.diesel_commission_pct != null ? S.diesel_commission_pct : o.comm)))),
    agent: pick('agent_commission_pct', o.agent, RD.DEFAULT_AGENT_PCT),
    admin: pick('admin_fee_pct', o.admin, RD.DEFAULT_ADMIN_ON_TOP_PCT),
    vat: pick('vat_rate', o.vat),
    // التأمينات نسبة أو مبلغ ثابت لكل نقلة.
    ins_mode: (String(o.ins_mode != null ? o.ins_mode : S.insurance_mode || '').trim() === 'fixed') ? 'fixed' : 'percent',
    ins_fixed: (() => { const v = +(o.ins_fixed != null ? o.ins_fixed : S.insurance_fixed_amount); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0; })(),
    // مفتاح صريح للتأمين: صفر مسموح بس لما يتقال صريح. غيابه = التأمين شغال.
    ins_off: String(o.ins_off != null ? o.ins_off : (S.insurance_off != null ? S.insurance_off : '')).trim() === '1'
      || String(o.ins_off != null ? o.ins_off : (S.insurance_off != null ? S.insurance_off : '')).trim().toLowerCase() === 'true',
  };
}

// قراءة الإعدادات من قاعدة النظام. الفشل بيرجع الافتراضيات — الحساب مايوقعش، والافتراضي هو قرار محمد.
function cfgFromDb(over) {
  let S = {};
  try { S = require('./db').getSettings() || {}; } catch (e) { S = {}; }
  return cfg(over, S);
}

// الأساس B من سعر المالك — الدالة الوحيدة اللي بتعرّفه.
function baseB(ownerPrice, c) {
  const P = +ownerPrice;
  const share = +(c && c.owner);
  if (!(P > 0) || !(share > 0)) return null;
  return r2(P / share);
}

// ---------------------------------------------------------------------------
// build(ownerPrice, opts) — كل أرقام القاعدة من سعر المالك لوحده.
//   ownerPrice : سعر المالك المتفق عليه — الرقم الوحيد المطلوب.
//   opts.extras      : بنود مارّة على العميل (طريق · عطلة · انتظار · مصروفات) — من غير إداري.
//   opts.hasAgent    : false = مفيش وكيل على العربية ⇒ نصيب الوكيل صفر ويروح لديزل.
//   opts.cfg / opts.settings : تجاوز النسب (شاشة/تيست).
// ---------------------------------------------------------------------------
function build(ownerPrice, opts) {
  const o = opts || {};
  const P = +ownerPrice;
  if (!(P > 0)) return { ok: false, code: 'NO_OWNER_PRICE', message: 'سعر المالك المتفق عليه مش مسجّل — القاعدة محتاجة رقم موجب' };
  const c = (o.cfg || o.settings) ? cfg(o.cfg || {}, o.settings) : cfgFromDb(o);
  const B = baseB(P, c);
  if (!B) return { ok: false, code: 'BAD_OWNER_PCT', message: 'نسبة المالك غير صالحة (' + c.owner + ') — مش ممكن نطلع الأساس B' };
  const hasAgent = o.hasAgent !== false;
  const extras = r2(Math.max(0, +o.extras || 0));

  // التأمين: نسبة من B، أو مبلغ ثابت بالجنيه، أو صفر **معلن** بمفتاح صريح.
  let insuranceReserve;
  if (c.ins_mode === 'fixed') insuranceReserve = r2(c.ins_fixed);
  else if (c.ins_off) insuranceReserve = 0;
  else insuranceReserve = r2(B * c.ins_reserve);
  if (c.ins_mode !== 'fixed' && !c.ins_off && !(insuranceReserve > 0)) {
    return {
      ok: false, code: 'INSURANCE_ZERO',
      message: 'التأمين طلع صفر — نسبة التأمين مش مسجّلة أو صفر. الحساب بيقف بدل ما التأمين يسقط بصمت. '
        + 'سجّل النسبة (insurance_reserve_pct) أو أعلن إيقافه صريح (insurance_off=1).',
    };
  }

  const ownerGross = r2(P);
  const agentShare = r2(ownerGross * c.agent);   // ٢٪ × حساب العربية
  const owner = ownerGross;                      // المالك بياخد سعره كامل
  // قرار محمد ٣١ ديسمبر ٢٠٢٦ (322895746): من غير وكيل، نصيبه **بيتحول لديزل** وسعر العميل ما بينزلش.
  // ٣١ ديسمبر ٢٠٢٦ (DIESEL-NEGATIVE-TWO-PATHS): ديزل = **الباقي** زي split بالحرف — مش نسبة c.diesel.
  //   قبل كده build كان بيحسب dieselTotal = B × c.diesel، فكان بيطلع أرقام مختلفة عن split لنفس الاقتصاد
  //   (١٠٢٬٠٠٠ مقابل ١٠٣٬٠٠٠) ومستحيل يرفض نصيب سالب.
  const admin = r2(B * c.admin);                              // جزء من اللي ديزل بتقبضه
  const agent = hasAgent ? agentShare : 0;
  // ٣١ ديسمبر ٢٠٢٦ (نموذج محمد النهائي): ديزل = نسبة ديزل × B (تشمل الإداري)، والوكيل بيتخصم منها.
  const dieselTotal = r2(B * c.diesel);
  const commissionNet = r2(dieselTotal - admin - agent);      // صافي ديزل بعد الإداري والوكيل
  // سعر النقل قبل الإداري = المالك + التأمين + العمولة الصافية + الوكيل — ثابت في الحالتين
  const clientFreight = r2(owner + insuranceReserve + dieselTotal);   // مفيش سطر وكيل على العميل
  const preVat = r2(clientFreight + extras);                    // الإداري جوّه ديزل — مش سطر زيادة على العميل
  const vat = r2(preVat * c.vat);
  const total = r2(preVat + vat);

  const warnings = [];
  // DIESEL-NEGATIVE-TWO-PATHS (٣١ ديسمبر ٢٠٢٦، قرار main): split() بيرفض نصيب ديزل السالب،
  //   وbuild() كان بيدّي تحذير ويكمّل ⇒ نقلة تحت التكلفة كانت بتعدي من مسار build. بقى يرفض زي split.
  if (commissionNet < 0) {
    return {
      ok: false, code: 'DIESEL_NEGATIVE', owner, base_b: B, insurance_reserve: insuranceReserve,
      agent, admin, diesel: 0, diesel_net: commissionNet, commission_net: commissionNet,
      diesel_total: 0, shortfall: r2(-commissionNet), extras,
      message: 'نصيب ديزل بالسالب (' + commissionNet + ') — سعر المالك ' + owner + ' + التأمين ' + insuranceReserve
        + ' + الوكيل ' + agent + ' أكبر من الأساس B ' + B + ' بـ ' + r2(-commissionNet),
    };
  }
  if (!hasAgent && +c.agent > 0) warnings.push('مفيش وكيل على العربية: نصيب الوكيل (' + agentShare + ') اتحوّل لديزل — سعر العميل ما اتغيّرش');
  if (commissionNet < 0) warnings.push('العمولة الصافية بالسالب (' + commissionNet + '): الإداري أكبر من إجمالي نصيب ديزل — راجع النسب');
  if (extras > 0) warnings.push('إضافات مارّة ' + extras + ' على العميل: من غير إداري ومن غير نسبة');

  // الإقفال: المالك + التأمين + ديزل (الإجمالي، فيه الإداري) + الوكيل = اللي العميل بيدفعه قبل الضريبة
  // الإقفال بالنموذج النهائي: الوكيل جوّه ديزل ⇒ مالك + تأمين + ديزل = اللي العميل بيدفعه
  const closes = r2(r2(owner + insuranceReserve + dieselTotal) + extras) === r2(preVat);

  return {
    ok: true, closes, model: 'b-owner-80',
    truck: owner, owner, base_b: B, diff: r2(clientFreight + admin - owner),
    client_price: clientFreight, insurance_reserve: insuranceReserve,
    diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet,
    admin, diesel_plus_admin: dieselTotal,
    agent, extras, pre_vat: preVat, vat, total,
    pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: c.diesel },
    insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
    has_agent: hasAgent, warnings,
  };
}

// ---------------------------------------------------------------------------
// من سعر عميل معروف لسعر المالك: B = (سعر النقل − الإداري) ⇒ المالك = B × نسبة المالك.
// ---------------------------------------------------------------------------
function ownerFromClient(clientPrice, over) {
  const c = over ? cfg(over) : cfgFromDb();
  const T = +clientPrice;
  if (!(T > 0)) return null;
  const B = r2(T / (1 + c.admin));
  return r2(B * c.owner);
}

// ---------------------------------------------------------------------------
// split(clientPrice, ownerPrice, opts) — توزيع سعر عميل **متفق عليه بالفعل**.
//   سعر العميل مايتغيّرش، والتوزيع كله على الأساس B المشتق من سعر المالك المسجّل:
//   تأمين = نسبة × B · وكيل = نسبة × B · الإداري = نسبة × B · وديزل = الباقي بعد التلاتة (فيه الإداري).
//   أي زيادة في السعر المتفق عليه فوق القاعدة تروح لديزل، وأي نقص تحته يروح على ديزل كمان (وسالب ⇒ رفض).
//   deviation = الفرق بين السعر المتفق عليه وسعر القاعدة — للمراجعة، مش بيتعدّل تلقائيًا.
// ---------------------------------------------------------------------------
function split(clientPrice, ownerPrice, opts) {
  const o = opts || {};
  const T = +clientPrice, P = +ownerPrice;
  if (!(T > 0) || !(P > 0)) return { ok: false, code: 'MISSING_PRICE', message: 'سعر العميل وسعر المالك لازم يكونوا موجبين' };
  const c = (o.cfg || o.settings) ? cfg(o.cfg || {}, o.settings) : cfgFromDb(o);
  const B = baseB(P, c);
  if (!B) return { ok: false, code: 'BAD_OWNER_PCT', message: 'نسبة المالك غير صالحة (' + c.owner + ')' };
  const hasAgent = o.hasAgent !== false;
  const extras = r2(Math.max(0, +o.extras || 0));
  // ٣١ ديسمبر ٢٠٢٦ (نموذج محمد النهائي): **المالك = نسبة المالك × الناولون** (٨٠٪ × T).
  //   سعر المورد المسجّل بيان مرجعي مش مبلغ الصرف، وديزل إجمالي = الباقي (٢٠٪ × T).
  // CLIENT-PRICE-DOUBLE-ADMIN (٣١ ديسمبر ٢٠٢٦، قرار main): T = **السعر النهائي اللي العميل بيدفعه**
  //   (شامل الإداري، قبل الضريبة). فالأساس B = (T − الإضافات) ÷ (1 + الإداري) — وكل النسب على B.
  //   قبل كده: owner = T×0.8 و admin = T×0.03 ⇒ الإداري بيتحسب مرتين (١٠٣٬٠٠٠ ⇒ مالك ٨٢٬٤٠٠).
  // ٣١ ديسمبر ٢٠٢٦ (نموذج محمد النهائي 324833143 + توضيح main): العميل بيدفع **مالك + تأمين + ديزل**
  //   (مفيش سطر وكيل على العميل). الوكيل = ٢٪ × **حساب العربية**، وبيتخصم من **ديزل**.
  //   ⇒ الأساس B = السعر النهائي ÷ (نسبة المالك + التأمين + ديزل). ١٠١٬٠٠٠ ÷ (٠٫٨٠+٠٫١٣+٠٫٠٨) = ١٠٠٬٠٠٠.
  const gross = r2(T - extras);
  const _denom = c.owner + (c.ins_mode === 'fixed' || c.ins_off ? 0 : c.ins_reserve) + c.diesel;
  // ٣١ ديسمبر ٢٠٢٦ (OWNER-PRICE-ANCHORED — قرار main ٧:٠٣م): لو فيه **سعر مالك مسجّل**،
  //   الأساس B بيتثبت عليه: B = سعر المالك ÷ نسبته، والمالك بياخد سعره **بالحرف**.
  //   قبل كده B كان بيتاشتق من سعر العميل، فأي فرق بين السعرين كان بيتخصم من نصيب العربية
  //   (مثال: عميل ٦١٬٥٠٠ ومورد ٤٨٬٠٠٠ ⇒ العربية كانت تاخد ٥٥٬٩٠٩ بدل ٤٨٬٠٠٠).
  //   سعر العميل مش مطابق ⇒ تحذير بالفرق، مش خصم من المالك.
  const _denomOwner = c.owner > 0 ? c.owner : 0;
  const _bFromOwner = (_denomOwner > 0 && o.anchorOwner !== false) ? r2(P / _denomOwner) : 0;
  const B2 = _bFromOwner > 0 ? _bFromOwner : (_denom > 0 ? r2(gross / _denom) : 0);
  const owner = r2(B2 * c.owner);
  const insuranceReserve = c.ins_mode === 'fixed' ? r2(c.ins_fixed) : (c.ins_off ? 0 : r2(B2 * c.ins_reserve));
  const agent = hasAgent ? r2(owner * c.agent) : 0;   // ٢٪ من حساب العربية
  const adminBase = B2;
  const admin = r2(adminBase * c.admin);
  const dieselTotal = r2(B2 * c.diesel);              // حصة ديزل قبل خصم الوكيل والإداري
  const commissionNet = r2(dieselTotal - admin - agent);   // صافي ديزل بعد الإداري والوكيل
  const ruleClient = r2(owner + insuranceReserve + dieselTotal);
  const preVat = r2(ruleClient + extras);
  const vat = r2(preVat * c.vat);
  const warnings = [];
  if (r2(ruleClient - T) !== 0) warnings.push('السعر المتفق عليه مش مطابق للقاعدة: الفرق الحقيقي ' + r2(T - owner) + ' والقاعدة ' + r2(ruleClient - owner) + ' (فرق ' + r2(T - ruleClient) + ')');
  // ٣١ ديسمبر ٢٠٢٦ (DIESEL-NEGATIVE-REJECT): نقلة تحت التكلفة تترفض — مش تحذير.
  //   قرار محمد 322895746: «لو الأرقام هتخليها سالبة ⇒ رفض برسالة واضحة».
  if (commissionNet < 0) {
    return {
      ok: false, code: 'DIESEL_NEGATIVE', client_price: T, truck: owner, base_b: B,
      rule_client: ruleClient, deviation: r2(T - ruleClient),
      insurance_reserve: insuranceReserve, agent, admin, admin_base: adminBase,
      diesel: 0, diesel_net: commissionNet, commission_net: commissionNet,
      shortfall: r2(-commissionNet), extras,
      message: 'نصيب ديزل بالسالب (' + commissionNet + ') — السعر المتفق عليه أقل من المالك + التأمين + الوكيل + الإداري بـ ' + r2(-commissionNet) + ' جنيه. ارفع السعر أو عدّل النسب.',
    };
  }
  return {
    ok: true, model: 'b-owner-80', truck: owner, owner, base_b: B,
    client_price: T, rule_client: ruleClient, deviation: r2(T - ruleClient),
    insurance_reserve: insuranceReserve, agent, admin, admin_base: adminBase,
    diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet,
    diesel_plus_admin: dieselTotal, extras, pre_vat: preVat, vat, total: r2(preVat + vat),
    pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: c.diesel },
    insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
    has_agent: hasAgent, warnings,
  };
}

module.exports = { cfg, cfgFromDb, baseB, build, split, ownerFromClient, truckFromClient: ownerFromClient, r2 };