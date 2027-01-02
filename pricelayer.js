// pricelayer.js — طبقة البيع: الحد الأدنى من قوائم الأسعار + العمولة والرسوم + هامش الفصال + مؤشر السولار.
// قرار محمد 2026-12-10 (نهائي):
//   floor  = الحد الأدنى × fuel_factor
//   base   = floor × 1.07 × 1.03        ← قاع التفاوض، للاتنين (مباشر وباطن)
//   direct = base × 1.10                ← السعر المعروض للمباشر، وينزل لحد القاع
//   sub    = base                       ← الباطن، لا فصال
// مثال التحقق: حد أدنى 1000 → قاع 1102 · مباشر 1212 · باطن 1102.
// القوائم النهائية (PL-01 كليوباترا · PL-09 ICON): سعر نهائي × سولار بس، ممنوع أي هامش. PL-08 معلّق.
const D = require('./db');

const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;   // تقريب لقرشين — مستوى الملف (r2n محلية جوه normalizePrice)

const FUEL_REF = 20.5;                    // السعر الذي بُنيت عليه القوائم (pricing.js:83)
const FINAL_LISTS = ['PL-01', 'PL-09'];   // PL-08 لا يزال معلّقًا (تكلفة لا نهائي)
// قاعدة الوحدة (قرار 2026-12-10): ممنوع مقارنة سعر بوحدة أخرى. القائمة بالبالتة والسطر للنقلة = لا مقارنة، ولا رقم يخرج.
const UNIT_BASIS = { trip: 'للنقلة', ton: 'للطن', pallet: 'للبالتة' };

// ---- قاعدة التسعير (محمد، 2026-12-10): السعر للعميل سعر نهائي · النسب بتتخصم من السعر · الباقي تكلفة المورد ----
// النسب كلها في مكان واحد: pricing.sales_layer.cases في الإعدادات. الأرقام هنا افتراضية فقط لو الإعداد غير موجود.
// لا نسبة مكتوبة في أي سطر آخر في الكود.
//   single       نقلة فردية  · admin ١٢٪ · عمولة ٥٪ · وكيل ٢٪ (قرار ٢٣ ديسمبر ٢٠٢٦)
//   consolidated طلبات مجمعة · نفس النسب
//   contract     عقد         · admin 0٪ (قابل للتفاوض) · عمولة 0٪ · وكيل ٢٪
//   الأرقام دي افتراضية بس — الشغّال هو اللي في الإعدادات (pricing.sales_layer.cases)
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): مفتاح stacking **اتشال خالص** — العمولة دايمًا جوه السعر، والإداري دايمًا فوقه.
// agent_from: price (بند مستقل من السعر) أو dizel_share (خصم من نصيب ديزل)
const DEFAULT_ADMIN_PCT = 0.03;
// ٢٣ ديسمبر ٢٠٢٦ (قرار محمد ٩:٤٢ص): عمولة الوكيل إعداد واحد افتراضيه ٢٪.
// الأرقام نفسها في ratedefaults.js مرة واحدة بس — tripsplit والشاشات والصفحات كلها بتقرا من هنا.
const RD = require('./ratedefaults');
const DEFAULT_AGENT_PCT = RD.DEFAULT_AGENT_PCT;
// قرار محمد 2026-12-21 (الإداري والعمولة) + ٢٣ ديسمبر ٢٠٢٦ (عمولة الوكيل ٢٪):
//   ٨١٪ عربية · ٢٪ وكيل · ١٧٪ ديزل (١٢٪ إداري + ٥٪ عمولة).
//   الوعاء = سعر النقلة + قسط التأمين (الإجمالي قبل الضريبة)، والضريبة تتضاف فوقه ومش بتتوزع.
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — رسالة 250146681): الإداري ٣٪ **فوق سعر العميل** (بيتضاف على الفاتورة)،
// عمولة ديزل ٥٪ بتتخصم من سعر العميل والباقي للعربية، وعمولة الوكيل ٢٪ بتتخصم من **نصيب ديزل**.
const DEFAULT_ADMIN_ON_TOP_PCT = RD.DEFAULT_ADMIN_ON_TOP_PCT;
const DEFAULT_COMM_PCT = RD.DEFAULT_COMM_PCT;
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): نسبة تأمين بتتخصم من مبلغ المالك — إعداد، افتراضي صفر.
const DEFAULT_INSURANCE_PCT = RD.DEFAULT_INSURANCE_PCT;
const DEFAULT_INSURANCE_BASE = RD.DEFAULT_INSURANCE_BASE;
const DEFAULT_DRIVER_PCT = RD.DEFAULT_DRIVER_PCT;
const DEFAULT_CASES = {
  single:       { label: 'نقلة فردية',  admin_pct: DEFAULT_ADMIN_ON_TOP_PCT, comm_pct: DEFAULT_COMM_PCT, agent_pct: DEFAULT_AGENT_PCT, driver_pct: DEFAULT_DRIVER_PCT, admin_applies_to: 'all' },
  consolidated: { label: 'طلبات مجمعة', admin_pct: DEFAULT_ADMIN_ON_TOP_PCT, comm_pct: DEFAULT_COMM_PCT, agent_pct: DEFAULT_AGENT_PCT, driver_pct: DEFAULT_DRIVER_PCT, admin_applies_to: 'all' },
  // ٢٨ ديسمبر ٢٠٢٦ (مواصفة محمد + main ٤:٢٨م): الإداري ٣٪ × P بينطبق على العقد كمان — كان ٠ فالفاتورة
  // مابقتش تزيد الإداري فوق سعر العميل. بقى ياخد نسبة الإعدادات زي باقي الحالات.
  contract:     { label: 'عقد',         admin_pct: DEFAULT_ADMIN_ON_TOP_PCT, comm_pct: 0.00, agent_pct: DEFAULT_AGENT_PCT, driver_pct: DEFAULT_DRIVER_PCT, admin_applies_to: 'all', admin_negotiable: true }
};
const CASE_KEYS = Object.keys(DEFAULT_CASES);
function layerCfg() { return pricing().sales_layer || {}; }
function casesCfg() { const c = layerCfg().cases; return c && typeof c === 'object' ? c : {}; }
function defaultCaseKey() { const d = String(layerCfg().default_case || 'single'); return DEFAULT_CASES[d] ? d : 'single'; }
const pct = (v, d) => (v == null || !Number.isFinite(+v) || +v < 0 || +v >= 0.5) ? d : +v;

// المصدر الوحيد للنسب. أي بوابة أو حساب يأخذ من هنا فقط.
// 2026-12-26 (قرار محمد 268626004 عبر Main): نسبة الرسوم الإدارية إعداد في شاشة الإعدادات
// (settings.admin_fee_pct — الحقل الظاهر للمالك)، مش رقم مدفون في الكود ولا في sales_layer.cases.
// الترتيب (أمر-276): تجاوز النقلة (op_split، من tripsplit) > settings.admin_fee_pct > الافتراضي 0.03.
// تجاوزات sales_layer.cases[..].admin_pct و sales_layer.admin_pct اتشالت من حساب الرسوم الإدارية.
// الحالات اللي افتراضها مش النسبة العامة (زي «عقد» = ٠٪) مابتتأثرش بالإعداد العام.
// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: مفيش احتياطي مخفي): كل نسبة بتتقرا من الإعدادات، والناقص = رفض صريح.
//   getSettings() بيرجّع DEFAULT_SETTINGS مدمجة، فالبذر بيغطي القاعدة الجديدة.
function _rateOrRefuse(key, v, label) {
  const n = +v;
  if (v == null || String(v).trim() === '' || !Number.isFinite(n) || n < 0 || n >= 1) {
    const e = new Error('النسبة «' + key + '» مش مسجّلة أو غير صالحة' + (label ? ' (' + label + ')' : '') + ' — سجّلها في الإعدادات الأول');
    e.code = 'RATE_NOT_SET'; e.key = key; throw e;
  }
  return n;
}

function settingsAdminPct() {
  try {
    return _rateOrRefuse('admin_fee_pct', (D.getSettings() || {}).admin_fee_pct, 'الإداري');
  } catch (e) { if (e && e.code === 'RATE_NOT_SET') throw e; }
  throw Object.assign(new Error('الإداري مش مسجّل — سجّل settings.admin_fee_pct'), { code: 'RATE_NOT_SET', key: 'admin_fee_pct' });
}
// COMMISSION-SETTINGS (قرار محمد 281954815 · ٢٨ ديسمبر ٢٠٢٦):
//   «نسيبها افتراضي رقم ونعدله من الإعدادات» — العمولة بقت إعدادين في شاشة الإعدادات المالية (المالك فقط):
//   settings.commission_pct (النسبة الافتراضية) و settings.commission_base (الأساس).
//   الأساس: 'supplier' (سعر المورد — قرار محمد ٢٨ ديسمبر عبر main: العمولة سطر جوه بناء سعر العميل ومحسوبة على سعر المورد)
//   · 'client' (سعر العميل — السلوك القديم) · 'client_minus_insurance' (سعر العميل − التأمين).
//   الافتراضي بقى 'supplier' بأمر محمد، ولسه بيتغيّر من شاشة الإعدادات أو على نقلة واحدة.
const COMMISSION_BASES = ['client', 'client_minus_insurance', 'supplier'];
function commissionBaseCfg() {
  try {
    const v = String((D.getSettings() || {}).commission_base || '').trim();
    if (COMMISSION_BASES.includes(v)) return v;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:90' }); /* الافتراضي */ }
  return 'client';   // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): الأساس = سعر العميل المتفق قبل الضريبة
}
// نسبة العمولة الافتراضية من إعداد المالك — لو مش متسجلة بنرجع ٧٪ (قرار محمد ٣١ ديسمبر ٢٠٢٦)
// مرجع واحد: نسبة ديزل الافتراضية من ratedefaults — كانت هنا ٠٫٠٧ نسخة تانية بتسبق الـ٠٫٠٨
const DEFAULT_DIESEL_PCT = RD.DEFAULT_COMM_PCT;
function settingsCommissionPct() {
  try {
    // ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد ٨٠/٢/١٨): المفتاح الرسمي بقى `diesel_pct` (١٨٪ من سعر العميل).
    //   `commission_pct` القديم بيفضل شغال كـfallback لو الجديد مش متسجل — صفر تغيير للي مش مسجّل.
    // قرار محمد ٣١ ديسمبر ٢٠٢٦ (عبر main): الافتراضي **٧٪ ديزل** صريح (مع تأمين ١٣٪ ومالك ٨٠٪) —
    //   مش `null` بيرجع لمسار تاني بيطلّع رقم مختلف. المسجّل في الإعدادات بيفضل هو الأول.
    const _S = D.getSettings() || {};
    const raw = (_S.diesel_pct != null && _S.diesel_pct !== '') ? _S.diesel_pct
      : ((_S.commission_pct != null && _S.commission_pct !== '') ? _S.commission_pct : _S.diesel_commission_pct);
    return _rateOrRefuse('diesel_pct', raw, 'نسبة ديزل');
  } catch (e) { if (e && e.code === 'RATE_NOT_SET') throw e; }
  throw Object.assign(new Error('نسبة ديزل مش مسجّلة — سجّل settings.diesel_pct'), { code: 'RATE_NOT_SET', key: 'diesel_pct' });
}

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282547953 «مافيش زيادة»): مفيش أي زيادة في النسبة عند التفاوض.
// ثابت في الكود (صفر) ومش إعداد ظاهر — إعداد بقيمة صفر بيبقى فخ للي بعده.
function negotiationStepPct() { return 0; }

// نسبة المالك (truck_pct) — البيت الرسمي للمفتاح ده. أي مستدعي بياخدها من هنا بدل ما يقرا الإعداد بنفسه
// (MONEY-KEYS: مفتاح مالي بره بيته = مخالفة).
function ownerPct() {
  try { const v = +(D.getSettings() || {}).truck_pct; if (v > 0 && v < 1) return v; } catch (e) { }
  return RD.DEFAULT_TRUCK_PCT;
}

// أجرة السواق — إعداد المالك (settings.driver_pct)، الافتراضي ١٥٪ من النولون (قرار محمد ٢٤ ديسمبر).
// رقم تكلفة مسجّل: مابيزوّدش سعر العميل ومابيقللش نصيب المالك — ديزل مش طرف في فلوس السواق.
function driverPct() {
  try {
    const raw = (D.getSettings() || {}).driver_pct;
    if (raw == null || raw === '') return DEFAULT_DRIVER_PCT;
    const n = +raw;
    if (Number.isFinite(n) && n >= 0 && n < 0.5) return n;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:122' }); /* الافتراضي */ }
  return DEFAULT_DRIVER_PCT;
}

// ٢٩ ديسمبر ٢٠٢٦ (قاعدة الفلوس — moneyrule.js): النسبتين الجديدتين من الإعدادات، والافتراضي في ratedefaults.
//   client_markup_pct = الفرق اللي بيتزود على سعر العربية · insurance_reserve_pct = المحجوز تأمينات من سعر العربية.
// CLIENT103 (قرار محمد ٢ يناير ٢٠٢٧ عبر main): سعر العميل = سعر العربية + ٣٪. معامل الـ٢٠٪ اتشال من
//   التسعير: الدالة بترجّع **الإداري** (٣٪ من الإعدادات) ومش بتقرا المفتاح القديم client_markup_pct،
//   فأي قيمة ٠٫٢٠ متخزّنة من قبل مابقتش بتحرّك أي سعر. المفتاح نفسه لسه في الإعدادات للعرض بس.
function clientMarkupPct() {
  try {
    const v = +(settingsAdminPct());
    if (Number.isFinite(v) && v >= 0 && v < 0.9) return v;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:132' }); /* الافتراضي */ }
  return RD.DEFAULT_CLIENT_MARKUP_PCT;
}
function insuranceMode() {
  if (!companyInsuranceOn()) return 'percent';   // تأمين الشركة مقفول ⇒ مفيش وضع تأمين شغّال
  try { return String((D.getSettings() || {}).insurance_mode || '').trim() === 'fixed' ? 'fixed' : 'percent'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:136' }); return 'percent'; }
}
function insuranceFixedAmount() {
  if (!companyInsuranceOn()) return 0;
  try { const v = +((D.getSettings() || {}).insurance_fixed_amount); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:139' }); return 0; }
}
function dieselCommissionPct() {
  try { const v = +((D.getSettings() || {}).diesel_commission_pct); if (Number.isFinite(v) && v >= 0 && v < 0.9) return v; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:142' }); }
  return RD.DEFAULT_DIESEL_COMMISSION_PCT;
}
function insuranceReservePct() {
  // تأمين الشركة مقفول ⇒ صفر. (سطر المالك ليه مفتاحه: owner_insurance_on.)
  if (!companyInsuranceOn()) return 0;
  try {
    return _rateOrRefuse('insurance_reserve_pct', (D.getSettings() || {}).insurance_reserve_pct, 'التأمين');
  } catch (e) { if (e && e.code === 'RATE_NOT_SET') throw e; }
  throw Object.assign(new Error('نسبة التأمين مش مسجّلة — سجّل settings.insurance_reserve_pct'), { code: 'RATE_NOT_SET', key: 'insurance_reserve_pct' });
}

function ratesFor(caseKey) {
  const l = layerCfg(), cs = casesCfg();
  const key = DEFAULT_CASES[caseKey] ? caseKey : (cs[defaultCaseKey()] ? defaultCaseKey() : 'single');
  const _def = DEFAULT_CASES[key] || DEFAULT_CASES.single;
  const base = Object.assign({}, _def, { admin_pct: (_def.admin_pct === DEFAULT_ADMIN_ON_TOP_PCT ? settingsAdminPct() : _def.admin_pct) }), c = cs[key] || {};
  //   admin_pct القديم (رقم واحد) يبقى عاملًا كـ fallback لحالة «فردية» — الشغل القديم لا يُزال
  // القيمة القديمة (sales_layer.admin_pct) تبقى تجاوزًا مقصودًا بس — مش نسخة من الافتراضي المزروع أول تشغيل.
  // ADMIN-FEE-SETTINGS-276 (قرار محمد ٢٣ ديسمبر — أمر-276، عبر main): نسبة الرسوم الإدارية من الإعدادات فقط
  // (settings.admin_fee_pct) + تجاوز لكل نقلة (op_split). sales_layer.cases[..].admin_pct و sales_layer.admin_pct
  // مابيدخلوش في الحساب خالص — كانوا بيسبقوا الإعداد، فالإعداد اللي المالك بيغيّره كان بلا أثر.
  const admin_v = base.admin_pct;
  // COMMISSION-SETTINGS: إعداد المالك (settings.commission_pct) فوق نسبة الحالة — لكن الحالات اللي افتراضها
  // مش النسبة العامة (زي «عقد» = ٠٪) مابتتأثرش بالإعداد العام. لو الإعداد مش متسجل، السلوك القديم بالحرف.
  const _sComm = settingsCommissionPct();
  const comm_v = (_sComm != null && _def.comm_pct === DEFAULT_COMM_PCT) ? _sComm : pct(c.comm_pct, base.comm_pct);
  const agent_v = pct(c.agent_pct, base.agent_pct);
  const from = l.agent_from === 'price' ? 'price' : 'dizel_share';   // ٢٥ ديسمبر ٢٠٢٦: الافتراضي بقى من نصيب ديزل (قرار محمد)
  return {
    key, label: c.label || base.label,
    admin_pct: admin_v,
    comm_pct: comm_v,
    agent_pct: agent_v,
    driver_pct: driverPct(),
    agent_from: from,
    agent_pinned: null,
    admin_applies_to: (c.admin_applies_to || l.admin_applies_to) === 'direct' ? 'direct' : 'all',
    admin_negotiable: c.admin_negotiable === true || base.admin_negotiable === true,
    source: cs[key] ? 'settings' : 'default'
  };
}
function adminPct() { return ratesFor(defaultCaseKey()).admin_pct; }

// عمولة الوكيل للعرض: الكسر + رقمها + نصها عربي/إنجليزي — الصفحات والشاشة بتاخد من هنا،
// مفيش رقم مكتوب في أي ملف تاني.
function agentCommission(caseKey) {
  return RD.fmt(ratesFor(caseKey || 'single').agent_pct);
}

// قرار محمد ٢٨٢ (٢ يناير ٢٠٢٧ ٦:٣٨ص): «التأمين يبعد عن المالك دلوقتي خالص».
//   التأمين بيتقفل بمفتاح واحد (owner_insurance_on، افتراضي off) — الحقل والمعدل بيفضلوا في الموديل،
//   والنسبة بتتقفل على صفر. رجوعه لما يبقى فيه بوليصة حقيقية: يتفتح المفتاح ويتسجل المعدل.
// COMPANY-INSURANCE-SEPARATE (قرار محمد ٢٨٣ · ٢ يناير ٢٠٢٧): تأمين الشركة مفتاح مستقل عن مفتاح المالك.
//   company_insurance_on = on بقيمة صفر: السطر موجود في المحرك واليومية، ومش إلزامي (قيد من غيره بيمشي).
function companyInsuranceOn() {
  try {
    const s = D.getSettings() || {};
    const v = s.company_insurance_on == null ? 'on' : s.company_insurance_on;
    return /^(on|true|1|yes|نعم)$/i.test(String(v).trim());
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:companyInsuranceOn' }); return true; }
}
function ownerInsuranceOn() {
  try {
    const s = D.getSettings() || {};
    const v = s.owner_insurance_on == null ? 'off' : s.owner_insurance_on;
    return /^(on|true|1|yes|نعم)$/i.test(String(v).trim());
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:ownerInsuranceOn' }); return false; }
}
// نسبة التأمين على المالك وأساسها — الإعداد الوحيد اللي بيتحكم فيها (sales_layer.insurance_pct / insurance_base)
function ownerInsuranceCfg() {
  const l = layerCfg();
  if (!ownerInsuranceOn()) return { pct: 0, base: String(l.insurance_base || DEFAULT_INSURANCE_BASE) === 'cargo' ? 'cargo' : 'trip', on: false };
  const v = l.insurance_pct;
  const p = (v == null || !Number.isFinite(+v) || +v < 0 || +v >= 0.5) ? DEFAULT_INSURANCE_PCT : +v;
  const b = String(l.insurance_base || DEFAULT_INSURANCE_BASE) === 'cargo' ? 'cargo' : 'trip';
  return { pct: p, base: b };
}
function pricing() { return D.getSettings().pricing || {}; }

function layer() {
  const l = pricing().sales_layer || {};
  return {
    enabled: l.enabled === true,
    profit_pct: l.profit_pct == null ? 0.07 : +l.profit_pct,
    admin_pct: l.admin_pct == null ? 0.03 : +l.admin_pct,
    list_markup: l.list_markup == null ? 0.10 : +l.list_markup,
    fuel_on: l.fuel_on !== false,
    final_price: l.final_price !== false,                                  // القاعدة الجديدة شغالة (سعر نهائي من فوق لتحت)
    admin_applies_to: l.admin_applies_to === 'direct' ? 'direct' : 'all',  // النطاق: كل الصفقات أو المباشر بس — من الإعدادات
    round: l.round || 'nearest'
  };
}

function fuelFactor() {
  const p = pricing(); const f = p.fuel || {};
  if (!layer().fuel_on || !f.on || !(+f.price > 0)) return 1;
  return +f.price / FUEL_REF;
}

// تقريب الجنيه: nearest (الافتراضي، يطابق مثال التحقق 1102 و1212) · ceil · floor
function rnd(v, mode) {
  const x = +v;
  if (mode === 'ceil') return Math.ceil(x - 1e-9);
  if (mode === 'floor') return Math.floor(x + 1e-9);
  return Math.round(x);
}

// مطابقة المقاس: «كساحة (لوبد)» تتطابق مع «كساحة» أو «لوبد» أو الاسم الكامل
function sizeEq(rowSize, wantSize) {
  const raw = String(rowSize == null ? '' : rowSize), want = String(wantSize == null ? '' : wantSize);
  const a = norm(raw), b = norm(want);
  if (!a || !b) return false;
  if (a === b) return true;
  // المطابقة على النص الخام: norm بيمسح الأقواس، فلو نورم الأول «كساحة (لوبد)» تبقى «كساحه لوبد» ومش هنلاقي «لوبد»
  const strip = (x) => norm(String(x).replace(/\([^)]*\)/g, ' '));
  const inner = (x) => { const m = String(x).match(/\(([^)]*)\)/); return m ? norm(m[1]) : ''; };
  return strip(raw) === b || inner(raw) === b || a === strip(want) || a === inner(want);
}

function norm(s) {
  return String(s || '').trim().toLowerCase()
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\u064B-\u0652]/g, '').replace(/[ـ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

// ---- نوع العميل: المسجّل بس، وغير المسجّل = مباشر ----
function clientTypeOf(q) {
  const id = q && (q.client_id != null ? q.client_id : q.client);
  if (id != null && String(id).trim() !== '') {
    try {
      const c = D.db.prepare('SELECT name, type FROM parties WHERE id=?').get(id);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
      if (c) {
        const t = String(c.type || '');
        return { type: t.indexOf('باطن') >= 0 ? 'عميل باطن' : 'عميل مباشر', registered: true, client_id: id, client_name: c.name };
      }
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:257' }); /* القاعدة مش فيها العميل */ }
    return { type: 'عميل مباشر', registered: false, client_id: id, unknown_client: true };
  }
  const asked = String((q && q.client_type) || '');
  if (asked.indexOf('باطن') >= 0) return { type: 'عميل مباشر', registered: false, sub_requires_client: true };
  return { type: 'عميل مباشر', registered: false, assumed_direct: true };
}

// ---- مطابقة الطلب بقائمة: نفس المكان بعد التطبيع، أو أي مكان جوه اسم مركّب ----
function resolve(q) {
  const want = norm(q && (q.to_place || q.to));
  if (!want) return { matched: false, reason: 'لا وجهة في الطلب' };
  const rows = D.db.prepare(`SELECT i.id, i.price, i.currency, i.unit, i.destination, i.origin, i.size_condition,
      l.code, l.name, COALESCE(l.type,'') type
    FROM price_list_items i JOIN price_lists l ON l.id=i.list_id`).all();
  const exact = [], seg = [];
  for (const r of rows) {
    const d = norm(r.destination);
    if (d === want) { exact.push(r); continue; }
    if (String(r.destination).includes(' - ')) {
      const parts = String(r.destination).split(' - ').map(norm).filter(Boolean);
      if (parts.includes(want)) seg.push(r);
    }
  }
  //   ليس exact-first وحده: الوجهة قد تكون باسم صريح في قائمة وبجزء من مجموعة في قائمة أخرى،
  //   والمقاس هو الذي يفرّق. نضم الاثنين (من غير تكرار) والـexact يأخذ الأولوية في الترتيب.
  const seenIds = new Set(); const candAll = [];
  for (const r of exact.concat(seg)) { if (!seenIds.has(r.id)) { seenIds.add(r.id); candAll.push(r); } }
  let cand = candAll;
  // لو الطلب حدّد مكان تحميل، ضيّق بيه
  const wantOrigin = norm(q && q.origin);
  if (wantOrigin && cand.length) {
    const byOrigin = cand.filter(r => norm(r.origin) === wantOrigin);
    if (byOrigin.length) cand = byOrigin;
  }
  if (!cand.length) return { matched: false, reason: 'لا قائمة فيها هذه الوجهة' };
  //   المقاس أول شيء: هو الذي يفرّق القوائم (المقاسات موجودة في PL-09 فقط)، فنفلتر به قبل
  //   لا نحسب تعدد القوائم. وإن لم يكن محددًا وللوجهة أكثر من مقاس، فالبوابة ترفض حتى يُحدَّد.
  //   لا cand[0] بعد الآن: قبل ذلك كان يأخذ أول صف ويصمت — أي أن 12م يُسعَّر بسعر 2م.
  const allSizes = [...new Set(cand.map(r => r.size_condition).filter(Boolean))];
  const wantSize = norm(q && (q.size || q.size_condition));
  let sizePicked = null, sizeUnknown = null;
  if (wantSize) {
    const bySize = cand.filter(r => sizeEq(r.size_condition, wantSize));
    if (bySize.length) { cand = bySize; sizePicked = bySize[0].size_condition; }
    else sizeUnknown = allSizes;
  }
  const codes = [...new Set(cand.map(r => r.code))];
  const origins = [...new Set(cand.map(r => r.origin).filter(Boolean))];
  const sizes = [...new Set(cand.map(r => r.size_condition).filter(Boolean))];
  const pick = cand[0];
  return {
    matched: true,
    matched_by: exact.length ? 'exact' : 'group_segment',
    ambiguous: codes.length > 1 ? codes : null,
    needs_origin: origins.length > 1 ? origins : null,   // أكتر من مكان تحميل → لازم يتحدد
    sizes: sizes.length ? sizes : (allSizes.length ? allSizes : null),
    needs_size: !sizePicked && !sizeUnknown && sizes.length > 1 ? sizes : null,
    size_unknown: sizeUnknown,
    size: sizePicked || (sizes.length === 1 ? sizes[0] : null),
    list: pick.code, list_name: pick.name, type: pick.type || null,
    unit: pick.unit, currency: pick.currency,
    origin: pick.origin || null, size_condition: pick.size_condition || null,
    floor_min: +pick.price, destination: pick.destination, rows: cand.length
  };
}

// ---- قائمة نهائي (كليوباترا / ICON): سعر نهائي × سولار بس ----
function applyFinal(finalPrice, opts) {
  const L = layer(); const base = +finalPrice;
  if (!(base > 0)) throw new Error('سعر القائمة لازم يكون أكبر من صفر');
  const ff = fuelFactor();
  const price = rnd(base * ff, L.round);
  const cur = (opts && opts.currency) || 'EGP';
  const out = {
    quoted_price: price, floor_price: price, price,
    base, currency: cur, fuel_factor: +ff.toFixed(6),
    layer: 'final', profit_pct: 0, admin_pct: 0, list_markup: 0,
    list: (opts && opts.list) || null
  };
  if (String(cur).toUpperCase() !== 'EGP') out.fuel_currency_note = 'السعر بعملة غير الجنيه: مؤشر السولار محسوب كنسبة على السعر الأجنبي — محتاج تأكيد';
  return out;
}

// ---- قائمة تكلفة: قاع تفاوض + سعر معروض ----
function applyCost(minPrice, clientType, opts) {
  const L = layer(); const min = +minPrice;
  if (!(min > 0)) throw new Error('الحد الأدنى لازم يكون أكبر من صفر');
  const ff = fuelFactor();
  const afterFuel = min * ff;
  if (L.final_price) {   // القاعدة الجديدة: التكلفة تتحول لأقل سعر بيع = التكلفة / (1 − المصاريف الإدارية). لا ربح ولا markup فوقها.
    const a = adminPct();
    const need = minPriceForCost(afterFuel, 'single') || Math.ceil(afterFuel / (1 - a) - 1e-9);
    return { quoted_price: need, floor_price: need, price: need, min, after_fuel: +afterFuel.toFixed(4), fuel_factor: +ff.toFixed(6),
      admin_pct: a, profit_pct: 0, list_markup: 0, model: 'final_price',
      client_type: String(clientType || '') === 'عميل باطن' ? 'عميل باطن' : 'عميل مباشر',
      assumed_direct: String(clientType || '') !== 'عميل باطن' && !String(clientType || '').trim(),
      layer: 'cost', list: (opts && opts.list) || null };
  }
  const floor_price = rnd(afterFuel * (1 + L.profit_pct) * (1 + L.admin_pct), L.round);
  const sub = String(clientType || '') === 'عميل باطن';
  const quoted_price = sub ? floor_price : rnd(floor_price * (1 + L.list_markup), L.round);
  return {
    quoted_price, floor_price, price: quoted_price,
    min, after_fuel: +afterFuel.toFixed(4), fuel_factor: +ff.toFixed(6),
    profit_pct: L.profit_pct, admin_pct: L.admin_pct, list_markup: sub ? 0 : L.list_markup,
    client_type: sub ? 'عميل باطن' : 'عميل مباشر',
    assumed_direct: !sub && !String(clientType || '').trim(),
    layer: 'cost', list: (opts && opts.list) || null
  };
}

// ---- قائمة النقل الدولي (PL-08): رسمي × مقياس العملة + هامش بالدولار ----
// قرار محمد 2026-12-10: price = (الرسمي − 3000 لو ناشف) + هامش (150$ افتراضي، سقفه 1000 ريال، المالك يعدّله لكل شحنة)
// الـ3000 تُخصم من مستحق المركبة/المالك، لا من هامشنا (مثل خصم المكتب 200).
const INTL_LISTS = ['PL-08'];
const INTL_MARGIN_USD = 150;
const INTL_MARGIN_CAP_SAR = 1000;
const INTL_DRY_DISCOUNT = 3000;

// قرار محمد 2026-12-10: «بنبيع بالعملة» — السعر بالعملة نفسها، غير محوّل من الجنيه، ولا قراءة لـfx_rates هنا.
// الذي يحتاج تحويلًا هو الهامش بالدولار فقط: الدولار = 1، والريال مربوط رسميًا على 3.75.
// مصدر 3.75: البنك المركزي السعودي (SAMA) — "maintaining the exchange rate at the official rate of 3.75 riyals to the dollar"
// https://www.sama.gov.sa/en-US/MediaCenter/News/Pages/news-557.aspx — اتقرأ 2026-12-10. الربط ثابت من 1986.
// أي عملة أخرى معاملها من الإعدادات: pricing.intl.usd_per[<العملة>] — ولو غير موجود، السطر يكمل من غير هامش.
// LYD 6.50: قرار محمد 2026-12-10 — سعر مصرف ليبيا المركزي 9 ديسمبر 2026 (متوسط 6.5015 · بيع 6.5177 · شراء 6.4852) → 6.50.
// الهامش بالدينار = 150 × 6.50 = 975. الرقم قرار محمد لا «تحسين» من الكود — لا يُغيّر من غير كلامه.
const INTL_USD_PER = { USD: 1, SAR: 3.75, LYD: 6.50 };   // SAR: ربط SAMA الرسمي 3.75 — المصدر في التعليق فوق
function intlCfg() { try { return pricing().intl || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:385' }); return {}; } }
function usdPer(cur, cfg) {
  const c = String(cur || '').toUpperCase();
  if (c === 'USD') return 1;
  const o = (cfg && cfg.usd_per) || {};
  const v = o[c] != null ? +o[c] : INTL_USD_PER[c];
  return v > 0 ? v : null;
}

function applyIntl(sheetPrice, opts) {
  const o = opts || {};
  const cur = String(o.currency || 'EGP').toUpperCase();
  const official = +sheetPrice;   // price_list_items.price بيخزّن المبلغ الحقيقي — المقياس اتطبق وقت الاستيراد
  const dry = o.dry === true || o.dry === 1 || o.dry === '1';
  const base = dry ? official - INTL_DRY_DISCOUNT : official;
  const C = intlCfg();
  const marginUsd = o.margin_usd != null && +o.margin_usd > 0 ? +o.margin_usd : (C.margin_usd > 0 ? +C.margin_usd : INTL_MARGIN_USD);
  const capSar = C.cap_sar > 0 ? +C.cap_sar : INTL_MARGIN_CAP_SAR;
  const floor = rnd(base, layer().round);
  const up = usdPer(cur, C);
  if (up == null) {
    //     لا معامل دولار لهذه العملة: الهامش لا يُحسب، أي أن أي سعر = التكلفة من غير ربح.
    // قرار Main 2026-12-10: البوابة ترفض أي عرض دولي بهامش صفر حتى يحدد المعامل — لا سعر مقترح إطلاقًا.
    return { ok: false, code: 'MARGIN_NO_RATE', official, dry, base_after_dry: base, truck_deduction: dry ? INTL_DRY_DISCOUNT : 0,
      margin_usd: marginUsd, margin_local: null, quoted_price: null, floor_price: floor, price: null, currency: cur, layer: 'intl', list: o.list || null, need: 'usd_per',
      reason: 'لا معامل دولار للعملة ' + cur + ' — الهامش لا يُحسب، والعرض لا يُصدر بالتكلفة. ويجب وضع معامل في الإعدادات (pricing.intl.usd_per.' + cur + ') أو السعر يتحدد يدوي بعد اعتماد محمد' };
  }
  const marginLocal = marginUsd * up;
  const capLocal = capSar * up / 3.75;
  if (marginLocal > capLocal + 1e-9) {
    return { ok: false, code: 'MARGIN_OVER_CAP', currency: cur, margin_usd: marginUsd, margin_local: +marginLocal.toFixed(2), cap_local: +capLocal.toFixed(2), cap_sar: capSar };
  }
  const quoted = rnd(base + marginLocal, layer().round);
  return { ok: true, code: 'OK', official, dry, base_after_dry: base, truck_deduction: dry ? INTL_DRY_DISCOUNT : 0,
    margin_usd: marginUsd, margin_local: +marginLocal.toFixed(2), quoted_price: quoted, floor_price: floor, price: quoted,
    currency: cur, layer: 'intl', list: o.list || null };
}

// ---- البوابة: أي سعر يُحسب أو يُكتب يجب أن يعدي من هنا ----
function quotePrice(q) {
  const L = layer();
  if (!L.enabled) return { ok: true, skipped: true, quoted_price: q.price == null ? null : +q.price, floor_price: null };
  const r = resolve(q);
  if (!r.matched) return { ok: false, code: 'NO_FLOOR', quoted_price: q.price == null ? null : +q.price, floor_price: null, reason: r.reason, matched: false };
  // قاعدة الوحدة: لو طالب السعر ذكر وحدته، ويجب أن تكون نفس وحدة القائمة. غير ذلك لا مقارنة ولا رقم.
  if (q && q.basis) {
    const want = UNIT_BASIS[r.unit] || null;
    if (want && want !== String(q.basis)) {
      return { ok: false, code: 'BASIS_MISMATCH', matched: true, list: r.list || null, list_name: r.list_name || null,
        unit: r.unit, list_basis: want, basis: String(q.basis), floor_price: null, quoted_price: null, price: null,
        reason: 'قائمة ' + (r.list || '') + ' ' + want + ' والسطر ' + q.basis + ' — لا مقارنة بين وحدتين مختلفتين' };
    }
  }
  //   المقاس قبل تعدد القوائم: اختيار المقاس يحدد القائمة (PL-09 هي الوحيدة بالمقاسات)
  if (r.needs_size) {
    return { ok: false, code: 'NEEDS_SIZE', matched: true, list: r.list || null, sizes: r.needs_size, lists: r.ambiguous || null,
      reason: 'هذه الوجهة لها أكثر من مقاس — حدّد المقاس أولًا (' + r.needs_size.join(' · ') + ')' };
  }
  if (r.size_unknown) {
    return { ok: false, code: 'SIZE_UNKNOWN', matched: true, list: r.list || null, sizes: r.size_unknown, lists: r.ambiguous || null,
      reason: 'المقاس ' + ((q && q.size) || '') + ' غير موجود لهذه الوجهة — المتاح: ' + r.size_unknown.join(' · ') };
  }
  if (r.ambiguous) {
    return { ok: false, code: 'NEEDS_LIST', matched: true, lists: r.ambiguous,
      reason: 'هذه الوجهة موجودة في أكثر من قائمة — حدّد القائمة أولًا' };
  }
  if (r.needs_origin && !norm(q && q.origin)) {
    return { ok: false, code: 'NEEDS_ORIGIN', matched: true, list: r.list, origins: r.needs_origin,
      reason: 'هذه القائمة بأكثر من مكان تحميل — حدّد مكان التحميل أولًا' };
  }
  if (r.type === 'final') {
    const out = applyFinal(r.floor_min, { list: r.list, currency: r.currency });
    const given = q.price == null ? out.quoted_price : +q.price;
    const ok = given >= out.floor_price - 1e-9;
    const why = ok ? null : ('السعر ' + given + ' أقل من القاع ' + out.floor_price + ' (قائمة سعر نهائي — ممنوع خصم)');
    return { ok, reason: why, code: ok ? 'OK' : 'BELOW_FINAL', matched: true, list: r.list, list_name: r.list_name,
      type: 'final', unit: r.unit, currency: out.currency, origin: r.origin,
      quoted_price: out.quoted_price, floor_price: out.floor_price, price: given,
      expected: out.quoted_price, fuel_factor: out.fuel_factor, fuel_currency_note: out.fuel_currency_note || null };
  }
  if (r.type === 'intl' || INTL_LISTS.indexOf(r.list) >= 0) {
    const out = applyIntl(r.floor_min, { currency: r.currency, dry: q.dry, margin_usd: q.intl_margin_usd, list: r.list });
    if (!out.ok) {
      const msg = out.code === 'NO_FX'
        ? ('لا سعر صرف مسجل لـ ' + (out.need || []).join(' · ') + ' في مركز العملات — سعر الصرف يجب أن يكون مسجلًا لا محفورًا في الكود')
        : out.code === 'MARGIN_OVER_CAP'
          ? ('الهامش ' + out.margin_usd + '$ = ' + out.margin_local + ' ' + out.currency + ' أكبر من السقف ' + out.cap_sar + ' ريال')
          : (out.reason || ('مقياس العملة ' + out.currency + ' غير معروف للنقل الدولي'));
      return { ok: false, code: out.code, matched: true, list: r.list, list_name: r.list_name, type: 'intl', unit: r.unit,
        currency: r.currency, origin: r.origin, reason: msg, need: out.need || null };
    }
    const given = q.price == null ? out.quoted_price : +q.price;
    const ok = given >= out.floor_price - 1e-9;
    return { ok, code: ok ? (out.code || 'OK') : 'BELOW_FLOOR', matched: true, list: r.list, list_name: r.list_name, type: 'intl',
      unit: r.unit, currency: out.currency, origin: r.origin, quoted_price: out.quoted_price, floor_price: out.floor_price, price: given,
      official: out.official, dry: out.dry, truck_deduction: out.truck_deduction,
      margin_usd: out.margin_usd, margin_local: out.margin_local,
      reason: ok ? (out.reason || null) : ('السعر ' + given + ' أقل من القاع ' + out.floor_price + ' (الرسمي بعد خصم الناشف + الهامش)') };
  }
  if (r.type === 'cost') {
    const ct = clientTypeOf(q);
    const out = applyCost(r.floor_min, ct.type, { list: r.list });
    const given = q.price == null ? out.quoted_price : +q.price;
    const ok = given >= out.floor_price - 1e-9;
    const why = ok ? null : ('السعر ' + given + ' أقل من القاع ' + out.floor_price + ' (قاع التفاوض من قائمة ' + r.list + ')');
    return { ok, reason: why, code: ok ? 'OK' : 'BELOW_FLOOR', matched: true, list: r.list, list_name: r.list_name,
      type: 'cost', unit: r.unit, currency: r.currency, origin: r.origin,
      quoted_price: out.quoted_price, floor_price: out.floor_price, price: given,
      min: out.min, fuel_factor: out.fuel_factor, assumed_direct: out.assumed_direct,
      client_type: out.client_type, client_registered: ct.registered,
      client_id: ct.client_id || null, client_name: ct.client_name || null,
      sub_requires_client: ct.sub_requires_client || false };
  }
  return { ok: false, code: 'NO_TYPE', matched: true, list: r.list, reason: 'القائمة من غير نوع (تكلفة/نهائي)' };
}

// بوابة الكتابة: تُنادى من أي مسار بيحفظ سعر بيع
function assertPriceAllowed(price, quote) {
  if (!quote || quote.ok === false) return { ok: false, code: (quote && quote.code) || 'NO_FLOOR', message: (quote && quote.reason) || 'السعر غير محسوب من قائمة' };
  if (quote.client_type === 'عميل باطن' && quote.client_registered !== true) {
    return { ok: false, code: 'SUB_NOT_REGISTERED', message: 'سعر الباطن للعميل المسجّل فقط — غير المسجّل بياخد سعر المباشر' };
  }
  const p = +price;
  if (!(p > 0)) return { ok: false, code: 'NO_PRICE', message: 'لا سعر' };
  if (quote.floor_price == null) return { ok: false, code: 'NO_FLOOR', message: 'لا قاع محسوب لهذا السعر' };
  if (p < quote.floor_price - 1e-9) {
    return { ok: false, code: quote.type === 'final' ? 'BELOW_FINAL' : 'BELOW_FLOOR',
      floor_price: quote.floor_price, quoted_price: quote.quoted_price,
      message: 'السعر ' + p + ' أقل من القاع ' + quote.floor_price + (quote.type === 'final' ? ' (قائمة سعر نهائي — ممنوع خصم)' : '') };
  }
  return { ok: true, code: p < quote.quoted_price - 1e-9 ? 'DISCOUNTED' : 'OK',
    discount: p < quote.quoted_price - 1e-9 ? +(quote.quoted_price - p).toFixed(2) : 0,
    floor_price: quote.floor_price, quoted_price: quote.quoted_price };
}

// ---- تقسيم السعر النهائي على الحالات: إداري + عمولة + وكيل + تكلفة ----
// P = سعر العميل للخط. inside: العمولة جوه السعر · on_top: تتضاف على الفاتورة.
// agent_from = price: الوكيل بند مستقل بيقلل ميزانية التكلفة · dizel_share: بياخده من نصيب ديزل، فميزانية التكلفة أعلى.
// PRICE-BASIS (٢٦ ديسمبر ٢٠٢٦): تفسير واحد لسعر العرض في النظام كله.
// basis = 'للنقلة' (افتراضي) ⇒ السعر إجمالي · 'للطن' ⇒ السعر × الطن · 'للبالتة' ⇒ السعر × البالتات.
// كان في نسختين من المنطق: pricelog.js:16 و paysched.base() — وده اللي خلّى الاتنين يختلفوا.
// UNITS-SETTINGS (قرار محمد ٢٥٧٩٨٢٥٢٤ · ٢٦ ديسمبر): قايمة الوحدات وأساس سعر كل وحدة من الإعدادات
// (settings.price_units) — مش ثابتة في الكود. الوحدة اللي أساسها null = مالهاش أساس سعر.
const DEFAULT_UNIT_BASIS = { 'طن': 'للطن', 'بالتة': 'للبالتة', 'عربية': 'للنقلة', 'كيلو': null, 'متر': null, 'م3': null, 'لتر': null };
function unitBasis(unit) {
  const u = String(unit || '').trim();
  if (!u) return '';
  let m = null;
  try { const D = require('./db'); const v = (D.getSettings() || {}).price_units; m = (typeof v === 'string') ? JSON.parse(v) : v; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:533' }); m = null; }
  if (m && typeof m === 'object' && Object.prototype.hasOwnProperty.call(m, u)) return m[u] ? String(m[u]) : '';
  return DEFAULT_UNIT_BASIS[u] || '';
}
function normalizePrice(f) {
  if (!f) return null;
  const p = +f.price; if (!(p > 0)) return null;
  const r2n = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
  // الأساس من الوحدة لو مش محدد صريحًا (قرار محمد ٢٥٧٨٩٦٤٤٤): طن ⇒ للطن · بالتة ⇒ للبالتة · عربية ⇒ للنقلة.
  // مفيش افتراضي «للنقلة» جوه الدالة؛ الأساس الغائب = مفيش سعر محسوب.
  const unit = String(f.unit || '').trim();
  const derived = unitBasis(unit);
  const basis = String(f.basis || '').trim() || derived;
  if (!basis) return null;
  const pallet = /بالت/.test(unit) || basis === 'للبالتة';
  const perTon = !pallet && (basis === 'للطن' || /للطن/.test(unit));
  const units = +f.tons > 0 ? +f.tons : null;
  if (pallet) return units ? r2n(p * units) : null;
  if (perTon) return units ? r2n(p * units) : null;
  return p;
}

// ============================================================================
// CURRENCY_MISMATCH (قرار محمد ١ يناير ٢٠٢٧، عبر main): نقلة بعملتين مسجلتين ومختلفتين
//   (عملة حساب العميل ≠ عملة حساب المورد) ⇒ رفض صريح، **مفيش تحويل تلقائي** — سعر الصرف مش
//   موجود في أي مصدر عندنا، فالتحويل كان هيبقى رقم مخترع.
//   المصدر: offers.currency / offers.s_currency (النقلة operations مالهاش أعمدة عملة — بتشاور على
//   الطلب بعمود offer، فبنقرا من الطلب؛ ولو الكود نفسه طلب بنقرا منه على طول).
//   الشرط: عملتين **مسجلتين ومختلفتين**. عملة المورد فاضية = بيحاسب بالجنيه (زي hint في meta.js).
//   دالة واحدة للفحص عشان الحارس يبقى واحد: pricelayer.splitPrice وtripsplit.splitOf بيستخدموها.
// ============================================================================
const CURRENCY_MISMATCH_MSG = 'عملة العميل مختلفة عن عملة المورد — وحّد العملة قبل اتفاق السعر';
function currencyConflict(operation) {
  const code = operation ? String(operation).trim() : '';
  if (!code) return null;
  let cur = '', scur = '';
  try {
    const db = require('./db').db;
    let f = null;
    const opRow = (() => { try { return db.prepare('SELECT offer FROM operations WHERE code=?').get(code) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:562' }); return null; } })();
    if (opRow && opRow.offer) { try { f = db.prepare('SELECT currency, s_currency FROM offers WHERE code=?').get(String(opRow.offer)) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:563' }); f = null; } }
    if (!f) { try { f = db.prepare('SELECT currency, s_currency FROM offers WHERE code=?').get(code) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:564' }); f = null; } }
    if (f) { cur = String(f.currency || '').trim(); scur = String(f.s_currency || '').trim(); }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:566' }); return null; }
  if (!cur || !scur || cur === scur) return null;
  return { currency: cur, s_currency: scur, message: CURRENCY_MISMATCH_MSG + ' (عملة العميل ' + cur + ' · عملة المورد ' + scur + ')', code: 'CURRENCY_MISMATCH' };
}

function splitPrice(price, caseKey, cost, insurance, ratesOverride, opts) {
  // ==========================================================================
  // SPLIT-DELEGATES-TO-MONEYRULE (٣١ ديسمبر ٢٠٢٦): المحرك الوحيد هو moneyrule.
  //   الدالة دي بقت غلاف: بتترجم المدخلات لعقد moneyrule.split وترجّع نفس أسماء الحقول
  //   القديمة عشان كل المستدعين (invoices · tripsplit · الشاشات) يفضلوا شغالين.
  //   مفيش حساب فلوس هنا خلاص — أي رقم بيتغير في moneyrule بس.
  //
  //   المدخلات: price = سعر النقل **قبل الإداري** · cost = سعر المالك المسجّل (اختياري).
  //   لو مفيش سعر مالك مسجّل: الأساس B = سعر النقل، والمالك = B × نسبة المالك (٠٫٨٠).
  // ==========================================================================
  const o = opts || {};
  const P = +price;
  if (!(P > 0)) return { ok: false, code: 'NO_PRICE', message: 'لا سعر' };

  // ==========================================================================
  // CURRENCY_MISMATCH (قرار محمد ١ يناير ٢٠٢٧، عبر main): نقلة بعملتين مسجلتين ومختلفتين
  //   (عملة حساب العميل ≠ عملة حساب المالك) ⇒ رفض صريح برسالة واضحة لحد ما العملة تتوحّد.
  //   **مفيش تحويل تلقائي** — سعر الصرف مش موجود في أي مصدر عندنا، فالتحويل كان هيبقى رقم مخترع.
  //   الشرط: عملتين **مسجلتين ومختلفتين**. عملة المالك فاضية = المورد بيحاسب بالجنيه (زي ما الـhint
  //   في meta.js بيقول) فمفيش تعارض. الحارس ده إضافة لجوار حارس العروض الموجود (quotes.js:60 sameCur)
  //   ومش بديل عنه — العروض ليها مسارها وهي مسجّلة عندها.
  // ==========================================================================
  const _cf = currencyConflict(o.operation);
  if (_cf) {
    return { ok: false, code: 'CURRENCY_MISMATCH', price: P, currency: _cf.currency, s_currency: _cf.s_currency, message: _cf.message };
  }
  const MR = require('./moneyrule');
  const RD = require('./ratedefaults');
  const r0 = ratesFor(caseKey);
  const ins = +(insurance) > 0 ? +(+insurance).toFixed(2) : 0;
  if (ins > P) return { ok: false, code: 'INSURANCE_OVER_PRICE', price: P, insurance: ins,
    message: 'قسط التأمين ' + ins + ' أكبر من سعر النقلة ' + P + ' — مرفوض قبل أي توزيع' };
  const _S = (() => { try { return require('./db').getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:573' }); return {}; } })();
  const cfgOver = {
    // نسبة المالك من الإعدادات (truck_pct) — هي اللي بتعرّف الأساس B = سعر المالك ÷ نسبته
    owner: _rateOrRefuse('truck_pct', _S.truck_pct, 'نسبة المالك'),
    admin: (ratesOverride && ratesOverride.admin_pct != null) ? ratesOverride.admin_pct : settingsAdminPct(),
    diesel: (ratesOverride && ratesOverride.comm_pct != null) ? ratesOverride.comm_pct : settingsCommissionPct(),
    agent: (ratesOverride && ratesOverride.agent_pct != null) ? ratesOverride.agent_pct : r0.agent_pct,
    // INS-OVERRIDE-READ (١ يناير ٢٠٢٧، أمر main): تجاوز نسبة التأمين لنقلة معيّنة كان بيتبني في
    //   tripsplit ويتبعت هنا ويتجاهل — كان بيقرا الإعدادات بس. نفس عيلة «قيمة بتتبعت ومحدش بيقراها».
    ins_reserve: (ratesOverride && ratesOverride.insurance_reserve_pct != null) ? +ratesOverride.insurance_reserve_pct : insuranceReservePct(),
    ins_mode: insuranceMode(),
    ins_fixed: insuranceFixedAmount(),
    // القسط المكتوب على النقلة بيكسب على النسبة
    ins_off: ins > 0 ? true : undefined,
  };
  // ٣١ ديسمبر ٢٠٢٦ (انحدار p7 — admin-base-split-vs-invoice-1228): الخيار كان بيتستقبل ويتجاهل.
  //   tripsplit بتبعته (السعر − الإضافات) عشان الإداري يتحسب على نفس الوعاء في المحرك والفاتورة.
  const _adminBase = +o.adminBase > 0 ? +(+o.adminBase).toFixed(2) : undefined;
  const hasAgent = +cfgOver.agent > 0 && o.hasAgent !== false;
  const owner = +cost > 0 ? +(+cost).toFixed(2) : null;
  // PRICE-NO-OWNER-COST-BLOCKS (قرار محمد ١ يناير ٢٠٢٧ — رسالة 333985820 «موافق» عبر main):
  //   مفيش تخمين لنصيب المالك. كان فيه فرع بيحسب المالك = سعر العميل × truck_pct (٠٫٨٠) لما التكلفة
  //   مش مسجّلة — يعني ٨٠٪ من سعر العميل، وده مرفوض. دلوقتي التسعير بيترفض برسالة واضحة.
  if (owner == null) return { ok: false, code: 'OWNER_COST_MISSING',
    price: P, message: 'سعر المالك مش مسجل على النقلة — سجّله الأول' };
  // AGENT-IS-COST (قرار محمد ٢ يناير ٢٠٢٧): المبلغ المتسجل للوكيل على النقلة بيكسب على النسبة.
  const _agentAmt = (o.agentAmount != null && Number.isFinite(+o.agentAmount) && +o.agentAmount >= 0) ? +(+o.agentAmount).toFixed(2) : null;
  const s = MR.split(P, owner, { cfg: cfgOver, settings: _S, hasAgent: hasAgent, agentAmount: _agentAmt, extras: +o.passThrough > 0 ? +o.passThrough : 0, adminBase: _adminBase, ownerExpenses: +o.ownerExpenses > 0 ? +o.ownerExpenses : 0 });
  if (!s.ok) return s;
  // القسط المكتوب: لو النقلة عليها قسط مسجّل، هو المحجوز (مش ١٣٪ × B)
  const insReserved = ins > 0 ? ins : s.insurance_reserve;
  // PREMIUM-FROM-DIESEL (أمر main ١ يناير ٢٠٢٧): القسط المكتوب بيتخصم من **إجمالي ديزل**، مش بيعيد توزيع النقلة.
  //   المعادلة القديمة ((السعر + الإداري) − المالك − القسط − الوكيل) كانت بتحسب حاجة تانية خالص.
  const dieselTotal = ins > 0 ? +(+s.diesel - ins).toFixed(2) : s.diesel;
  // ممنوع نقلة بدون مكسب (قرار محمد ١ يناير ٢٠٢٧ عبر main): لو نصيب ديزل بعد القسط المكتوب ≤ ٠ (أو مابيغطيش
  //   سطر الإداري جوّه) ⇒ حظر صريح. الحالة اللي كشفها rates-freeze-real كانت بترجّع −١٬٤٩٦.
  if (!(dieselTotal > 0) || dieselTotal <= +s.admin) {
    return { ok: false, code: 'NO_DIESEL_MARGIN', case: r0.key, price: P, supplier: owner, admin: s.admin,
      agent: s.agent, dizel_take: dieselTotal, insurance: ins,
      message: 'النقلة دي مش بتحقق مكسب لديزل — الإداري ' + (+s.admin) + ' أعلى من عمولة ديزل ' + dieselTotal + '. عدّل السعر أو تكلفة المالك أو راجع نسب الإعدادات' };
  }
  // ١ يناير ٢٠٢٧ (قرار main): الموديل مابيسمحش بديزل سالب. لو القسط المكتوب أكبر من سطر الـ١٣٪،
  //   الفرق بيتحمّله ديزل من نصيبها — وبيتسجل صريح (PRICE_BELOW_COST) مع المبلغ اللي بتدفعه.
  const _dizelShort = dieselTotal < 0 ? +(-dieselTotal).toFixed(2) : 0;
  const oi = ownerInsuranceCfg();
  const cargoValue = +((o.cargoValue) > 0 ? +o.cargoValue : 0);
  const oiBaseAmt = oi.base === 'cargo' ? cargoValue : s.pre_vat;
  // OWNER-INSURANCE-NOT-CHARGED (قرار محمد ٢ يناير ٢٠٢٧ عبر main): «ديزل تاخد الباقي وتحاسب التأمين
  //   مهما كان المبلغ وتسجله فوق حساب المالك كتكلفة ميتحاسبش عليها». يعني:
  //   • مفيش خصم من نصيب المالك — المسار القديم (owner_net = owner − owner_insurance) اتشال.
  //   • التأمين كله على ديزل، والسطر فوق حساب المالك **عرض بس** (owner_insurance_display).
  //   • رفض OWNER_INSURANCE_OVER_SHARE اتشال: مفيش تحميل على المالك أصلًا، فمفيش «تأمين أكبر من نصيبه».
  const owner_insurance = oi.pct > 0 ? +((oiBaseAmt * oi.pct).toFixed(2)) : 0;
  const owner_net = +s.owner.toFixed(2);
  let warn = null;
  // ١ يناير ٢٠٢٧ (contract-below-cost-1228): الشرط كان `s.commission_net < 0`، و`commission_net`
  //   بيتحسب في moneyrule من سعر العميل بعد خصم **٨٠٪ × العميل** — يعني مستحيل يطلع سالب لو المورد
  //   أعلى من العميل، فالحارس كان ميت والحالة اللي اتعمل عشانها (عقد ١٠٬٠٠٠ ومورده ١٢٬٠٠٠) بتعدي بصمت.
  //   الشرط بقى يقارن **سعر المورد المسجّل** + التأمين + الوكيل بسعر العميل — قياس التكلفة،
  //   ومن غير أي تغيير في الأنصبة نفسها.
  const _belowCost = owner != null && r2(+owner + insReserved + s.agent) > r2(P) + 0.009;
  if (_belowCost || (owner != null && s.commission_net < 0)) {
    warn = { code: 'PRICE_BELOW_COST', case: r0.key, label: r0.label, operation: (o.operation || null),
      price: P, supplier: owner, agent: s.agent, admin: s.admin,
      shortfall: r2(Math.abs(r2(+owner + insReserved + s.agent) - r2(P))), dizel_take: dieselTotal,
      message: 'سعر العميل ' + P + ' أقل من (المالك ' + owner + ' + الوكيل ' + s.agent + ' + التأمين ' + insReserved + ') — النقلة عدّت بتحذير والسعر ما اتغيّرش',
      message_en: 'Customer price ' + P + ' is below (owner ' + owner + ' + agent ' + s.agent + ' + insurance ' + insReserved + ') — passed with a warning' };
    try { require('./db').audit('system', 'split_price_below_cost', 'operations', String(o.operation || ''), warn); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'pricelayer.js:619' });}
  }
  // ١ يناير ٢٠٢٧ — حالة مستقلة، **مضافة جنب الحارس القديم مش بداله**:
  //   شرطها إن فيه قسط **مكتوب** على النقلة (ins > 0) وهو أكبر من سطر الـ١٣٪، فنصيب ديزل بينزل تحت الصفر.
  //   الحارس القديم (فوق) بيغطي «السعر أقل من المالك + الوكيل + القسط» ومابيتغيّرش؛ ده بيشتغل بس لما
  //   الحارس القديم ما اشتغلش (warn لسه null) — عشان محدش يلغي التاني.
  if (!warn && ins > 0 && _dizelShort > 0) {
    warn = { code: 'PRICE_BELOW_COST', case: r0.key, label: r0.label, operation: (o.operation || null),
      price: P, supplier: owner, agent: s.agent, admin: s.admin, shortfall: _dizelShort, dizel_take: dieselTotal,
      insurance: ins, insurance_line: s.insurance_reserve, paid_by: 'dizel',
      message: 'القسط المكتوب ' + ins + ' أكبر من سطر التأمين ' + s.insurance_reserve + ' — ديزل بتتحمّل فرق ' + _dizelShort + ' من نصيبها',
      message_en: 'Recorded premium ' + ins + ' exceeds the insurance line — diesel absorbs ' + _dizelShort };
    try { require('./db').audit('system', 'split_price_below_cost', 'operations', String(o.operation || ''), warn); } catch (e) {}
  }
  // ١ يناير ٢٠٢٧ — حالة مستقلة، **مضافة جنب الحارس القديم مش بداله**:
  //   شرطها إن فيه قسط **مكتوب** على النقلة (ins > 0) وهو أكبر من سطر الـ١٣٪، فنصيب ديزل بينزل تحت الصفر.
  //   الحارس القديم (فوق) بيغطي «السعر أقل من المالك + الوكيل + القسط» ومابيتغيّرش؛ ده بيشتغل بس لما
  //   الحارس القديم ما اشتغلش (warn لسه null) — عشان محدش يلغي التاني.
  if (!warn && ins > 0 && _dizelShort > 0) {
    warn = { code: 'PRICE_BELOW_COST', case: r0.key, label: r0.label, operation: (o.operation || null),
      price: P, supplier: owner, agent: s.agent, admin: s.admin, shortfall: _dizelShort, dizel_take: dieselTotal,
      insurance: ins, insurance_line: s.insurance_reserve, paid_by: 'dizel',
      message: 'القسط المكتوب ' + ins + ' أكبر من سطر التأمين ' + s.insurance_reserve + ' — ديزل بتتحمّل فرق ' + _dizelShort + ' من نصيبها',
      message_en: 'Recorded premium ' + ins + ' exceeds the insurance line — diesel absorbs ' + _dizelShort };
    try { require('./db').audit('system', 'split_price_below_cost', 'operations', String(o.operation || ''), warn); } catch (e) {}
  }
  // ١ يناير ٢٠٢٧ — حالة مستقلة، **مضافة جنب الحارس القديم مش بداله**:
  //   شرطها إن فيه قسط **مكتوب** على النقلة (ins > 0) وهو أكبر من سطر الـ١٣٪، فنصيب ديزل بينزل تحت الصفر.
  //   الحارس القديم (فوق) بيغطي «السعر أقل من المالك + الوكيل + القسط» ومابيتغيّرش؛ ده بيشتغل بس لما
  //   الحارس القديم ما اشتغلش (warn لسه null) — عشان محدش يلغي التاني.
  if (!warn && ins > 0 && _dizelShort > 0) {
    warn = { code: 'PRICE_BELOW_COST', case: r0.key, label: r0.label, operation: (o.operation || null),
      price: P, supplier: owner, agent: s.agent, admin: s.admin, shortfall: _dizelShort, dizel_take: dieselTotal,
      insurance: ins, insurance_line: s.insurance_reserve, paid_by: 'dizel',
      message: 'القسط المكتوب ' + ins + ' أكبر من سطر التأمين ' + s.insurance_reserve + ' — ديزل بتتحمّل فرق ' + _dizelShort + ' من نصيبها',
      message_en: 'Recorded premium ' + ins + ' exceeds the insurance line — diesel absorbs ' + _dizelShort };
    try { require('./db').audit('system', 'split_price_below_cost', 'operations', String(o.operation || ''), warn); } catch (e) {}
  }
  // ١ يناير ٢٠٢٧ — حالة مستقلة، **مضافة جنب الحارس القديم مش بداله**:
  //   شرطها إن فيه قسط **مكتوب** على النقلة (ins > 0) وهو أكبر من سطر الـ١٣٪، فنصيب ديزل بينزل تحت الصفر.
  //   الحارس القديم (فوق) بيغطي «السعر أقل من المالك + الوكيل + القسط» ومابيتغيّرش؛ ده بيشتغل بس لما
  //   الحارس القديم ما اشتغلش (warn لسه null) — عشان محدش يلغي التاني.
  if (!warn && ins > 0 && _dizelShort > 0) {
    warn = { code: 'PRICE_BELOW_COST', case: r0.key, label: r0.label, operation: (o.operation || null),
      price: P, supplier: owner, agent: s.agent, admin: s.admin, shortfall: _dizelShort, dizel_take: dieselTotal,
      insurance: ins, insurance_line: s.insurance_reserve, paid_by: 'dizel',
      message: 'القسط المكتوب ' + ins + ' أكبر من سطر التأمين ' + s.insurance_reserve + ' — ديزل بتتحمّل فرق ' + _dizelShort + ' من نصيبها',
      message_en: 'Recorded premium ' + ins + ' exceeds the insurance line — diesel absorbs ' + _dizelShort };
    try { require('./db').audit('system', 'split_price_below_cost', 'operations', String(o.operation || ''), warn); } catch (e) {}
  }
  return {
    ok: true, case: r0.key, label: r0.label, price: P, insurance: ins, base: s.pre_vat,
    // ١ يناير ٢٠٢٧ (invoice-admin-not-twice-1229): `invoice` = توزيع الدالة نفسه (النولون + الإداري)
    //   **من غير** الرسوم المارّة — المارّة بيضيفها المستدعي على الفاتورة (invoices.linesFor) وبتتحصّل
    //   من العميل بسعرها. قبل كده كانت داخلة هنا كمان، فكانت بتتحسب مرتين في المقارنة والفاتورة.
    //   `pre_vat` (إجمالي العميل الكامل) زي ما هو — مفيش رقم اتغيّر، بس الفصل بقى صريح.
    invoice: r2(s.pre_vat - (+o.passThrough > 0 ? +o.passThrough : 0)),
    // ٣١ ديسمبر ٢٠٢٦: الغلاف كان بيرجّع base/invoice بس، فأي مستدعي بيقرا client_price/pre_vat
    // (زي تقرير التسوية والاختبارات) كان بياخد undefined. بقوا مخرجين صريحين.
    client_price: s.client_price, pre_vat: s.pre_vat, total: s.total, vat: s.vat,
    agent_from: r0.agent_from, admin_pct: cfgOver.admin, comm_pct: cfgOver.diesel, agent_pct: cfgOver.agent,
    comm_base: s.commission_net, comm_base_kind: 'b-owner-80', comm_base_fallback: null, pass_through: +o.passThrough > 0 ? +o.passThrough : 0,
    admin_on_top: true, admin: s.admin,
    // comm = صافي العمولة بعد التأمين المحجوز فعلاً (القسط المكتوب بيكسب على النسبة)
    // ٣١ ديسمبر ٢٠٢٦ (انحدار rates-3-5-2): مع قسط مكتوب، dieselTotal هو الباقي بعد المالك
    // والقسط والوكيل **بعد** ما الإداري اتضاف للسعر — فخصم الإداري تاني كان بيدّي −٢٠٠ بدل ١٠٠.
    comm: ins > 0 ? dieselTotal : s.commission_net, agent: s.agent, dizel_take: dieselTotal, owner_gross: s.owner_gross, owner_expenses: s.owner_expenses,
    // DIESEL-FIELDS-NAMED (أمر main ٢ يناير ٢٠٢٧): حقل بمعنيين = رقم بيغلط من غير ما حد ياخد باله.
    //   diesel_total = اللي ديزل بتقبضه قبل الوكيل والتأمين · diesel_net = صافي ديزل بعدهم (٨٪).
    diesel_total: dieselTotal,
    diesel_net: (s.diesel_net_after_agent_and_insurance != null ? s.diesel_net_after_agent_and_insurance : r2(dieselTotal - (+s.agent || 0) - (+insReserved || 0))),
    diesel_net_pct: (() => { const _n = (s.diesel_net_after_agent_and_insurance != null ? s.diesel_net_after_agent_and_insurance : r2(dieselTotal - (+s.agent || 0) - (+insReserved || 0))); const _b = +s.base_b || 0; return _b > 0 ? r2(_n / _b) : null; })(),
    // ٣١ ديسمبر ٢٠٢٦ (قرار main): عمولة القاعدة (النسبة × سعر العميل) منفصلة عن صافي ديزل.
    commission_amt: r2(P * cfgOver.diesel),
    cost_budget: s.owner, warn, warn_below_supplier: null, warn_min_diesel: null,
    // ١ يناير ٢٠٢٧ (تشخيص main على 60c4a96f02): الـ«متحمّل» بيتكلم عن **القسط المكتوب** بس.
    //   في الموديل المعتمد سطر الـ١٣٪ حصة زي المالك والوكيل — مش متخصوم من حد؛ فاللي بيتحمّل حاجة
    //   هو ديزل بس لما يكون فيه قسط **مكتوب** على النقلة (بيتسوّى جوّه نصيبها). من غير قسط ⇒ مفيش متحمّل.
    insurance_reserved: insReserved, insurance_bearer: ins > 0 ? 'dizel' : null,
    insurance_pct: oi.pct, insurance_base: oi.base, owner_insurance, owner_insurance_display: owner_insurance, owner_insurance_charged: 0, owner_net,
    base_b: s.base_b, commission_net: s.commission_net, model: 'b-owner-80',
  };
}

// قسط التأمين اللي بيتخصم من سعر النقلة قبل التوزيع (قرار محمد ١٩ ديسمبر، تنفيذ ٢١ ديسمبر):
// هو مبلغ تأمين البضاعة المحاسب به على العميل (ins_price). لو مش متسجل → صفر.
// العميل بيدفع سعر النقلة كامل والقسط جزء منه — مفيش تحصيل مزدوج.
// قرار محمد ٢٨ ديسمبر: قسط التأمين بيتقفل من الإعدادات (`insurance_premium`)، والافتراضي **مقفول**.
// مقفول ⇒ صفر في سعر العميل · وعاء الإداري · وعاء الضريبة · نصيب ديزل. المفتاح بيفضل موجود لليوم اللي يترجع فيه.
function insuranceOn() {
  try {
    const v = String(((require('./db').getSettings() || {}).insurance_premium) == null ? 'off' : (require('./db').getSettings() || {}).insurance_premium).trim().toLowerCase();
    return v === 'on' || v === 'true' || v === '1' || v === 'yes' || v === 'نعم';
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:651' }); return false; }
}
function premiumOf(op) {
  if (!insuranceOn()) return 0;                      // المفتاح مقفول: مفيش قسط في أي حساب
  const o = op || {};
  const a = +o.ins_price > 0 ? +o.ins_price : 0;
  const b = +o.insurance > 0 ? +o.insurance : 0;
  return +(a > 0 ? a : b).toFixed(2);
}
// البوابة: ممنوع حالة تدفع فيها ديزل قسط تأمين ومتحصلوش من العميل.
function insuranceGuard(op, price) {
  const o = op || {}, P = +price;
  // المفتاح مقفول (قرار محمد ٢٨ ديسمبر): ديزل مابتدفعش قسط ولا بتحصّله — مفيش تكلفة ومفيش قسط، فالبوابة مالهاش موضوع
  if (!insuranceOn()) return { ok: true, premium: 0, cost: 0, off: true };
  const premium = premiumOf(o);
  const cost = +o.ins_cost > 0 ? +(+o.ins_cost).toFixed(2) : 0;
  if (cost > 0 && !(premium > 0)) return { ok: false, code: 'INSURANCE_UNCOLLECTED', premium: 0, cost,
    message: 'تكلفة تأمين البضاعة ' + cost + ' مسجلة على النقلة ومفيش قسط محاسب به على العميل (ins_price) — ممنوع ندفع تأمين ومش بنحصله. سجّل القسط الأول.' };
  if (premium > 0 && !(P > 0)) return { ok: false, code: 'NO_PRICE', premium, cost, message: 'لا سعر للنقلة' };
  if (premium > 0 && premium > P) return { ok: false, code: 'INSURANCE_OVER_PRICE', premium, cost, price: P,
    message: 'قسط التأمين ' + premium + ' أكبر من سعر النقلة ' + P };
  return { ok: true, premium, cost };
}
function netSplit(price, caseKey, insurance) {
  const s = splitPrice(price, caseKey, null, insurance);
  if (!s.ok) return s;
  return { ok: true, price: s.price, admin_pct: s.admin_pct, take: +(s.admin + s.comm).toFixed(2), cost_budget: s.cost_budget, split: s };
}
// أقل سعر للعميل يغطي تكلفة معينة بنسب الحالة دي
function minPriceForCost(cost, caseKey, insurance) {
  const c = +cost, r = ratesFor(caseKey), ins = +insurance > 0 ? +insurance : 0;
  if (!(c > 0)) return null;
  const denom = r.key === 'contract'
    ? 1 - r.agent_pct
    : 1 - r.comm_pct - (r.agent_from === 'price' ? r.agent_pct : 0);   // ٢٥ ديسمبر: الإداري فوق السعر، مش بيقلل ميزانية العربية — والعمولة دايمًا جوّه السعر (stacking اتشال)
  if (!(denom > 0)) return null;
  return Math.ceil((c + ins) / denom - 1e-9);
}
// السعر النهائي يجب أن يغطي تكلفة المورد + كل النسب. تكلفة مجهولة = غير متحقق، لا موافقة.
function assertNetAllowed(price, cost, caseKey) {
  const r = ratesFor(caseKey);
  const s = splitPrice(price, r.key, cost), c = +cost;
  if (!s.ok) return s;
  if (!(c > 0)) return { ok: false, code: 'NO_COST', case: s.case, cost_budget: s.cost_budget, message: 'لا تكلفة مورد مسجلة للخط — النسب (' + s.label + ') غير متحققة' };
  if (r.key === 'contract') {
    const need = +(s.price * r.agent_pct).toFixed(2), margin = +(s.price - c).toFixed(2);
    if (margin < need - 1e-9) {
      const minp = minPriceForCost(c, 'contract');
      return { ok: false, code: 'MARGIN_BELOW_AGENT', case: 'contract', price: s.price, cost: c, margin, agent_needed: need, min_price: minp, gap: +(minp - s.price).toFixed(2), split: s,
        message: 'الفرق بين رقم العقد ' + s.price + ' وتكلفة المورد ' + c + ' = ' + margin + '، أقل من نصيب الوكيل ' + require('./pct').pctText(r.agent_pct, 2) + ' (' + need + ') — أقل رقم عقد ' + minp };
    }
    return { ok: true, code: 'OK', case: 'contract', price: s.price, cost: c, margin, agent_needed: need, dizel_after_agent: +(margin - need).toFixed(2), split: s };
  }
  if (c > s.cost_budget + 1e-9) {
    const need = minPriceForCost(c, s.case);
    return { ok: false, code: 'BELOW_ADMIN', case: s.case, price: s.price, cost: c, cost_budget: s.cost_budget, min_price: need, gap: +(need - s.price).toFixed(2), split: s,
      message: 'السعر ' + s.price + ' مايغطيش تكلفة المورد ' + c + ' + النسب (' + s.label + ') — أقل سعر مقبول ' + need + ' (ناقص ' + (need - s.price) + ')' };
  }
  return { ok: true, code: 'OK', case: s.case, price: s.price, cost: c, cost_budget: s.cost_budget, margin: +(s.price - c).toFixed(2), split: s };
}
// تكلفة المورد من سجل الأسعار (side='مورد') — نفس الوجهة ونفس مكان التحميل لو موجود
function supplierCost(q) {
  const want = norm(q && (q.to_place || q.to)), wf = norm(q && (q.origin || q.from));
  if (!want) return null;
  let rows = [];
  try { rows = D.db.prepare("SELECT * FROM price_log WHERE side=? ORDER BY at DESC, id DESC").all('مورد'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricelayer.js:716' }); require('./moneyfail').throwMoney('pricelayer.js:491', e); }   // كان return null: تكلفة المورد تبان صفر والهامش يبان أكبر
  const cand = rows.filter(r => norm(r.to_place) === want && (!wf || norm(r.from_place) === wf));
  for (const r of cand) { const v = r.per_truck != null ? +r.per_truck : +r.price; if (v > 0) return { cost: v, at: r.at || null, party_name: r.party_name || r.party || null, truck: r.truck || null, basis: r.basis || null, currency: r.currency || null }; }
  return null;
}

module.exports = { ownerInsuranceOn, companyInsuranceOn, currencyConflict: currencyConflict, CURRENCY_MISMATCH_MSG: CURRENCY_MISMATCH_MSG, insuranceOn, driverPct, clientMarkupPct, insuranceReservePct, insuranceMode, insuranceFixedAmount, dieselCommissionPct, DEFAULT_DRIVER_PCT, negotiationStepPct, ownerPct, COMMISSION_BASES, commissionBaseCfg, settingsCommissionPct, normalizePrice, unitBasis, DEFAULT_UNIT_BASIS, FUEL_REF, FINAL_LISTS, UNIT_BASIS, INTL_LISTS, DEFAULT_ADMIN_PCT, DEFAULT_AGENT_PCT, DEFAULT_INSURANCE_PCT, DEFAULT_INSURANCE_BASE, ownerInsuranceCfg, DEFAULT_CASES, CASE_KEYS, ratesFor, splitPrice, adminPct, agentCommission, netSplit, minPriceForCost, assertNetAllowed, supplierCost, clientTypeOf, INTL_MARGIN_USD, INTL_MARGIN_CAP_SAR, INTL_DRY_DISCOUNT, layer, fuelFactor, rnd, norm, usdPer, resolve, applyFinal, applyCost, applyIntl, quotePrice, assertPriceAllowed, premiumOf, insuranceGuard, settingsAdminPct };
