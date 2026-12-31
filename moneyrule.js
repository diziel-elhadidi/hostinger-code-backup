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
  // ٣١ ديسمبر ٢٠٢٦ (FRESH-DB-CRASH): على قاعدة جديدة مفيش نسب مسجّلة، والمحرك كان بيرمي RATE_NOT_SET
  //   فكل حساب فلوس بيقع. الافتراضي المعلن في ratedefaults.js هو المكان الوحيد للأرقام — بنستخدمه
  //   بدل ما نقع، وبرضه بنرفض لو مفيش إعداد ولا افتراضي معلن.
  const pick = (k, ov, def) => {
    if (ov == null && (S[k] == null || String(S[k]).trim() === '') && def != null) return def;
    return need(k, ov);
  };
  return {
    owner: pick('truck_pct', o.owner, RD.DEFAULT_TRUCK_PCT),                  // نصيب المالك من B
    ins_reserve: pick('insurance_reserve_pct', o.ins_reserve, RD.DEFAULT_INSURANCE_RESERVE_PCT),
    // نسبة ديزل: مفتاح واحد مقروء بترتيب — diesel_pct (الرسمي) ثم commission_pct ثم diesel_commission_pct القديم.
    //   التلاتة كانوا موجودين في الكود بنسب مختلفة (٠٫٠٧ / ٠٫٠٧ / ٠٫٠٨) — أي واحد مسجّل في الإعدادات بيفضل شغال.
    diesel: pick('diesel_pct', o.diesel != null ? o.diesel
      : (S.diesel_pct != null ? S.diesel_pct
      : (S.commission_pct != null ? S.commission_pct
      : (S.diesel_commission_pct != null ? S.diesel_commission_pct : o.comm))), RD.DEFAULT_COMM_PCT),
    agent: pick('agent_commission_pct', o.agent, RD.DEFAULT_AGENT_PCT),
    admin: pick('admin_fee_pct', o.admin, RD.DEFAULT_ADMIN_ON_TOP_PCT),
    vat: pick('vat_rate', o.vat, RD.DEFAULT_VAT_RATE),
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

  const owner = r2(P);
  const agentShare = r2(B * c.agent);
  // قرار محمد ٣١ ديسمبر ٢٠٢٦ (322895746): من غير وكيل، نصيبه **بيتحول لديزل** وسعر العميل ما بينزلش.
  const dieselTotal = r2(B * c.diesel + (hasAgent ? 0 : agentShare));   // اللي ديزل بتقبضه (فيه الإداري)
  const admin = r2(B * c.admin);                              // جزء من اللي ديزل بتقبضه
  const commissionNet = r2(dieselTotal - admin);              // العمولة الصافية (فيها نصيب الوكيل لو مفيش وكيل)
  const agent = hasAgent ? agentShare : 0;
  // سعر النقل قبل الإداري = المالك + التأمين + العمولة الصافية + الوكيل — ثابت في الحالتين
  const clientFreight = r2(owner + insuranceReserve + commissionNet + agent);
  // ٣١ ديسمبر ٢٠٢٦ (قرار main): client_price = اللي العميل بيدفعه فعلاً قبل الضريبة — الإداري والتأمين جوّاه.
  //   سعر النقل قبل الإداري ليه حقل لوحده (freight_price) — مفيش اسم واحد لرقمين.
  const clientPrice = r2(clientFreight + admin);
  // ٣١ ديسمبر ٢٠٢٦ (SHARES-MUST-CLOSE): لو النسب بعد أي تجاوز مابتقفلش الهوية
  //   (مالك + تأمين + ديزل + وكيل = ١ + الإداري من الأساس B) ⇒ رفض التجاوز برسالة واضحة.
  //   ممنوع نعدّل سعر العميل صامت ولا نوزّع الفرق على حد. استثناء واحد: التأمين المقفول صريح
  //   (مفتاح قديم) — ساعتها العميل بيدفع أقل بالفعل والهوية مش مقصودة أصلاً.
  const _sumPct = r2(c.owner + (c.ins_off ? 0 : c.ins_reserve) + c.diesel + c.agent);
  const _targetPct = r2(1 + c.admin);
  if (!c.ins_off && Math.abs(_sumPct - _targetPct) > 0.0005) {
    return {
      ok: false, code: 'SHARES_NOT_CLOSING', base_b: B, client_price: clientPrice,
      sum_pct: _sumPct, target_pct: _targetPct, gap_pct: r2(_sumPct - _targetPct),
      pct: { owner: c.owner, ins_reserve: c.ins_reserve, diesel: c.diesel, agent: c.agent, admin: c.admin },
      message: 'النسب بعد التعديل مابتقفلش: مالك + تأمين + ديزل + وكيل = ' + _sumPct + ' ولازم يساوي ١ + الإداري = ' + _targetPct + ' — فرق ' + r2(_sumPct - _targetPct) + '. عدّل النسب لحد ما تقفل.',
    };
  }
  const preVat = r2(clientPrice + extras);
  const vat = r2(preVat * c.vat);
  const total = r2(preVat + vat);

  const warnings = [];
  if (!hasAgent && +c.agent > 0) warnings.push('مفيش وكيل على العربية: نصيب الوكيل (' + agentShare + ') اتحوّل لديزل — سعر العميل ما اتغيّرش');
  if (commissionNet < 0) warnings.push('العمولة الصافية بالسالب (' + commissionNet + '): الإداري أكبر من إجمالي نصيب ديزل — راجع النسب');
  if (extras > 0) warnings.push('إضافات مارّة ' + extras + ' على العميل: من غير إداري ومن غير نسبة');

  // الإقفال: المالك + التأمين + ديزل (الإجمالي، فيه الإداري) + الوكيل = اللي العميل بيدفعه قبل الضريبة
  const closes = r2(r2(r2(owner + insuranceReserve) + dieselTotal) + agent) === preVat;

  return {
    ok: true, closes, model: 'b-owner-80',
    truck: owner, owner, base_b: B, diff: r2(clientPrice - owner),
    client_price: clientPrice, freight_price: clientFreight, insurance_reserve: insuranceReserve,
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
  // ٣١ ديسمبر ٢٠٢٦ (OWNER-FROM-CLIENT): سعر العميل = الأساس B × مجموع الأنصبة، فالعكس =
  //   B = العميل ÷ مجموع الأنصبة، والمالك = B × نسبة المالك. المعادلة القديمة (T ÷ (1+إداري))
  //   كانت بتفترض إن الإداري هو الفرق الوحيد — غلط بعد ما التأمين والعمولة والوكيل بقوا من B.
  const c = over ? cfg(over) : cfgFromDb(over);
  const T = +clientPrice;
  if (!(T > 0)) return null;
  const insPct = c.ins_mode === 'fixed' ? 0 : (c.ins_off ? 0 : c.ins_reserve);
  //   الإداري جوّه نسبة ديزل — فمجموع الأنصبة = مالك + تأمين + ديزل + وكيل (مش + إداري كمان).
  const sum = c.owner + insPct + c.diesel + c.agent;
  if (!(sum > 0)) return null;
  const fixedIns = c.ins_mode === 'fixed' ? c.ins_fixed : 0;
  const B = r2((T - fixedIns) / sum);
  return r2(B * c.owner);
}

// ---------------------------------------------------------------------------
// split(clientPrice, ownerPrice, opts) — توزيع سعر عميل **متفق عليه بالفعل**.
//   سعر العميل مايتغيّرش، والتوزيع على الأساس B المشتق من سعر المالك المسجّل:
//   تأمين = نسبة × B · وكيل = نسبة × B · الإداري = نسبة × B · وديزل = الباقي (بعد الإداري).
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
  const owner = r2(P);
  const insuranceReserve = c.ins_mode === 'fixed' ? r2(c.ins_fixed) : (c.ins_off ? 0 : r2(B * c.ins_reserve));
  const agent = hasAgent ? r2(B * c.agent) : 0;
  const admin = r2(B * c.admin);
  const _ruleNet = r2(r2(B * c.diesel) - admin);   // العمولة الصافية بالقاعدة
  // ٣١ ديسمبر ٢٠٢٦ (DEF-ADMIN-DOUBLE): T هو اللي العميل بيدفعه وفيه الإداري — بنشيله من الباقي مش بنضيفه فوقه.
  const ruleClient = r2(r2(owner + insuranceReserve + _ruleNet + agent) + admin);
  const commissionNet = r2(r2(T - owner - insuranceReserve - agent) - admin);
  const dieselTotal = r2(commissionNet + admin);                    // اللي ديزل بتقبضه (فيه الإداري)
  const preVat = r2(T + extras);
  const vat = r2(preVat * c.vat);
  const warnings = [];
  if (r2(ruleClient - T) !== 0) warnings.push('السعر المتفق عليه مش مطابق للقاعدة: الفرق الحقيقي ' + r2(T - owner) + ' والقاعدة ' + r2(ruleClient - owner) + ' (فرق ' + r2(T - ruleClient) + ')');
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): ديزل بالسالب = رفض صريح، مش تحذير. الحد الأدنى صفر.
  if (commissionNet < 0) {
    return {
      ok: false, code: 'DIESEL_NEGATIVE', client_price: T, truck: owner, base_b: B,
      rule_client: ruleClient, deviation: r2(T - ruleClient),
      insurance_reserve: insuranceReserve, agent, admin,
      diesel: 0, diesel_net: commissionNet, commission_net: commissionNet,
      shortfall: r2(-commissionNet), extras,
      message: 'نصيب ديزل بالسالب (' + commissionNet + ') — السعر المتفق عليه أقل من المالك + التأمين + الوكيل + الإداري بـ ' + r2(-commissionNet) + ' جنيه. ارفع السعر أو عدّل النسب.',
    };
  }
  return {
    ok: true, model: 'b-owner-80', truck: owner, owner, base_b: B,
    client_price: T, freight_price: r2(T - admin), rule_client: ruleClient, deviation: r2(T - ruleClient),
    insurance_reserve: insuranceReserve, agent, admin,
    diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet,
    diesel_plus_admin: dieselTotal, extras, pre_vat: preVat, vat, total: r2(preVat + vat),
    pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: c.diesel },
    insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
    has_agent: hasAgent, warnings,
  };
}

module.exports = { cfg, cfgFromDb, baseB, build, split, ownerFromClient, truckFromClient: ownerFromClient, r2 };