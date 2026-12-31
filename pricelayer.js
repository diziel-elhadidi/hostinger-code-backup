// pricelayer.js — طبقة البيع: الحد الأدنى من قوائم الأسعار + العمولة والرسوم + هامش الفصال + مؤشر السولار.
// قرار محمد 2026-12-10 (نهائي):
//   floor  = الحد الأدنى × fuel_factor
//   base   = floor × 1.07 × 1.03        ← قاع التفاوض، للاتنين (مباشر وباطن)
//   direct = base × 1.10                ← السعر المعروض للمباشر، وينزل لحد القاع
//   sub    = base                       ← الباطن، لا فصال
// مثال التحقق: حد أدنى 1000 → قاع 1102 · مباشر 1212 · باطن 1102.
// القوائم النهائية (PL-01 كليوباترا · PL-09 ICON): سعر نهائي × سولار بس، ممنوع أي هامش. PL-08 معلّق.
const D = require('./db');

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
function settingsAdminPct() {
  try {
    const v = (D.getSettings() || {}).admin_fee_pct;
    const n = +v;
    if (Number.isFinite(n) && n >= 0 && n < 0.5) return n;
  } catch (e) { /* الافتراضي */ }
  return DEFAULT_ADMIN_ON_TOP_PCT;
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
  } catch (e) { /* الافتراضي */ }
  return 'client';   // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): الأساس = سعر العميل المتفق قبل الضريبة
}
// نسبة العمولة الافتراضية من إعداد المالك — لو مش متسجلة بنرجع ٧٪ (قرار محمد ٣١ ديسمبر ٢٠٢٦)
const DEFAULT_DIESEL_PCT = 0.07;
function settingsCommissionPct() {
  try {
    // ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد ٨٠/٢/١٨): المفتاح الرسمي بقى `diesel_pct` (١٨٪ من سعر العميل).
    //   `commission_pct` القديم بيفضل شغال كـfallback لو الجديد مش متسجل — صفر تغيير للي مش مسجّل.
    // قرار محمد ٣١ ديسمبر ٢٠٢٦ (عبر main): الافتراضي **٧٪ ديزل** صريح (مع تأمين ١٣٪ ومالك ٨٠٪) —
    //   مش `null` بيرجع لمسار تاني بيطلّع رقم مختلف. المسجّل في الإعدادات بيفضل هو الأول.
    const _S = D.getSettings() || {};
    const raw = (_S.diesel_pct != null && _S.diesel_pct !== '') ? _S.diesel_pct : _S.commission_pct;
    if (raw == null || raw === '') return DEFAULT_DIESEL_PCT;
    const n = +raw;
    if (Number.isFinite(n) && n >= 0 && n < 0.5) return n;
  } catch (e) { /* الافتراضي */ }
  return DEFAULT_DIESEL_PCT;
}

// ٣١ ديسمبر ٢٠٢٦: نسبة الوكيل من **نفس الإعداد** اللي moneyrule بيقرا منه (settings.agent_commission_pct).
// قبل كده ratesFor كانت بتقرا sales_layer.cases[..].agent_pct — فتغيير الإعداد من الشاشة يغيّر
// الحساب (moneyrule) ويسيب النسبة المعروضة على ٢٪ ⇒ مصدرين لنفس الرقم.
function settingsAgentPct() {
  try {
    const _S = D.getSettings() || {};
    const raw = _S.agent_commission_pct;
    if (raw == null || raw === '') return null;
    const n = +raw;
    if (Number.isFinite(n) && n >= 0 && n < 0.5) return n;
  } catch (e) { /* الافتراضي */ }
  return null;
}

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282547953 «مافيش زيادة»): مفيش أي زيادة في النسبة عند التفاوض.
// ثابت في الكود (صفر) ومش إعداد ظاهر — إعداد بقيمة صفر بيبقى فخ للي بعده.
function negotiationStepPct() { return 0; }

// أجرة السواق — إعداد المالك (settings.driver_pct)، الافتراضي ١٥٪ من النولون (قرار محمد ٢٤ ديسمبر).
// رقم تكلفة مسجّل: مابيزوّدش سعر العميل ومابيقللش نصيب المالك — ديزل مش طرف في فلوس السواق.
function driverPct() {
  try {
    const raw = (D.getSettings() || {}).driver_pct;
    if (raw == null || raw === '') return DEFAULT_DRIVER_PCT;
    const n = +raw;
    if (Number.isFinite(n) && n >= 0 && n < 0.5) return n;
  } catch (e) { /* الافتراضي */ }
  return DEFAULT_DRIVER_PCT;
}

// ٢٩ ديسمبر ٢٠٢٦ (قاعدة الفلوس — moneyrule.js): النسبتين الجديدتين من الإعدادات، والافتراضي في ratedefaults.
//   client_markup_pct = الفرق اللي بيتزود على سعر العربية · insurance_reserve_pct = المحجوز تأمينات من سعر العربية.
function clientMarkupPct() {
  try {
    const v = +((D.getSettings() || {}).client_markup_pct);
    if (Number.isFinite(v) && v >= 0 && v < 0.9) return v;
  } catch (e) { /* الافتراضي */ }
  return RD.DEFAULT_CLIENT_MARKUP_PCT;
}
function insuranceMode() {
  try { return String((D.getSettings() || {}).insurance_mode || '').trim() === 'fixed' ? 'fixed' : 'percent'; } catch (e) { return 'percent'; }
}
function insuranceFixedAmount() {
  try { const v = +((D.getSettings() || {}).insurance_fixed_amount); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0; } catch (e) { return 0; }
}
// ٣١ ديسمبر ٢٠٢٦ (MONEY-SINGLE-ENGINE · خطوة ١): قراءة الإعدادات من مصدر واحد — moneyrule.cfgFromDb.
// نفس المفاتيح ونفس الافتراضيات بالحرف، فمفيش أي رقم بيتغيّر — بس مفيش قراءتين لنفس الإعداد.
function _mrCfg() { try { return require('./moneyrule').cfgFromDb(); } catch (e) { return null; } }
function dieselCommissionPct() {
  const c = _mrCfg(); if (c && Number.isFinite(c.diesel) && c.diesel >= 0 && c.diesel < 0.9) return c.diesel;
  try { const v = +((D.getSettings() || {}).diesel_commission_pct); if (Number.isFinite(v) && v >= 0 && v < 0.9) return v; } catch (e) { }
  return RD.DEFAULT_DIESEL_COMMISSION_PCT;
}
function insuranceReservePct() {
  const c = _mrCfg(); if (c && Number.isFinite(c.ins_reserve) && c.ins_reserve >= 0 && c.ins_reserve < 0.9) return c.ins_reserve;
  try {
    const v = +((D.getSettings() || {}).insurance_reserve_pct);
    if (Number.isFinite(v) && v >= 0 && v < 0.9) return v;
  } catch (e) { /* الافتراضي */ }
  return RD.DEFAULT_INSURANCE_RESERVE_PCT;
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
  const _sAgent = settingsAgentPct();
  const agent_v = (_sAgent != null && _def.agent_pct === DEFAULT_AGENT_PCT) ? _sAgent : pct(c.agent_pct, base.agent_pct);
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

// نسبة التأمين على المالك وأساسها — الإعداد الوحيد اللي بيتحكم فيها (sales_layer.insurance_pct / insurance_base)
function ownerInsuranceCfg() {
  const l = layerCfg();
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
    } catch (e) { /* القاعدة مش فيها العميل */ }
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
function intlCfg() { try { return pricing().intl || {}; } catch (e) { return {}; } }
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
    return { ok: false, code: 'SUB_NOT_REGISTERED', message: 'سعر الباطن للعميل المسجّل بس — غير المسجّل بياخد سعر المباشر' };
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
  try { const D = require('./db'); const v = (D.getSettings() || {}).price_units; m = (typeof v === 'string') ? JSON.parse(v) : v; } catch (e) { m = null; }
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
function splitPrice(price, caseKey, cost, insurance, ratesOverride, opts) {
  const P = +price, r0 = ratesFor(caseKey);
  // 2026-12-21 (تدقيق النسب): نسبة خاصة لنقلة واحدة (op_split) بتدخل من هنا ككسر (0.03 = ٣٪)،
  // والحساب نفسه يفضل في المكان الواحد ده — مفيش محرك تاني بيحسب فلوس.
  const r = ratesOverride ? Object.assign({}, r0, {
    admin_pct: pct(ratesOverride.admin_pct, r0.admin_pct),
    comm_pct: pct(ratesOverride.comm_pct, r0.comm_pct),
    agent_pct: pct(ratesOverride.agent_pct, r0.agent_pct)
  }) : r0;
  if (!(P > 0)) return { ok: false, code: 'NO_PRICE', message: 'لا سعر' };
  // قرار محمد 2026-12-19: قسط التأمين بيتخصم من السعر **قبل** التوزيع. القسط غير المسعّر = صفر،
  // فالحساب شغال من أول يوم، وبيبقى صح لوحده لما القسط يتحط على النقلة.
  const ins = +(insurance) > 0 ? +(+insurance).toFixed(2) : 0;
  // مفتاح التأمين (settings.insurance_premium — قرار محمد ٢٨ ديسمبر، وتأكيد ٣١ ديسمبر):
  // مقفول ⇒ الاحتياطي صفر ومفيش خصم من نصيب ديزل في أي فرع من فروع التوزيع.
  const _insOn = insuranceOn();
  if (ins > P) return { ok: false, code: 'INSURANCE_OVER_PRICE', price: P, insurance: ins,
    message: 'قسط التأمين ' + ins + ' أكبر من سعر النقلة ' + P + ' — مرفوض قبل أي توزيع' };
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285165102 عبر main): ترتيب الحساب —
  //   «تبدأ من سعر العميل، تضيف عليه الإداري، بعدين تحاسب الباقي.»
  //   الإداري = admin_pct × سعر العميل **لوحده** — التأمين مابيدخلش أي وعاء (محمد وقّف قسط التأمين من الإعدادات).
  //   اللي قبل الضريبة = سعر العميل + الإداري، والتقسيم كله بيبدأ من الرقم ده.
  // ٢٨ ديسمبر ٢٠٢٦ (محمد ٩:٢٤م عبر main ١٠:٢٠م — ADMIN-BASE-SPLIT-VS-INVOICE): الإداري ٣٪ على **أجر النقل بس**،
  // والمصروفات/الإضافات مارّة (مش عليها إداري). clientprice.js:226 كان كده من الأول، وpricelayer كان بيحسبه
  // على السعر كله ⇒ فرق ٣٪ × الإضافات بين التقسيم والفاتورة (٤٥ جنيه على ١٬٥٠٠ إضافات).
  // النداء اللي عارف أجر النقل بيمرره في _o.adminBase؛ من غيره (مفيش إضافات) الأساس = السعر زي ما كان.
  const _adminBase = +((opts || {}).adminBase) > 0 ? +(+((opts || {}).adminBase)).toFixed(2) : P;
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): الإداري بقى بند جوّه نصيب ديزل — let عشان الغلاف يضبطه من المحرك.
  let admin = +((_adminBase * r.admin_pct)).toFixed(2);
  let base = +(P + admin).toFixed(2);
  let _adminInside = false;
  // قرار محمد ٢٢ ديسمبر ٢٠٢٦: العمولة (هامش ديزل) بتتحسب على **سعر المورد**، وسعر العميل = سعر المورد + الهامش.
  // والرسوم اللي بتعدّي على العميل زي ما هي (رسم إيزي كاش + رسم البوليصة الورقية) **مش عليها عمولة**.
  // من غير سعر مورد (cost) بنرجع للقاعدة القديمة: السعر − التأمين − الرسوم المارّة.
  const _o = opts || {};
  const passThrough = +_o.passThrough > 0 ? +(+_o.passThrough).toFixed(2) : 0;
  // COMMISSION-SETTINGS: أساس العمولة إعداد (settings.commission_base) أو تجاوز على النقلة (_o.commissionBase).
  //   supplier: سعر المورد. من غير سعر مورد بنرجع لأساس العميل ومعلّمين الرجوع في comm_base_fallback.
  //   client_minus_insurance: سعر العميل − قسط التأمين. client: سعر العميل (السلوك الحالي).
  const _baseKind = (typeof _o.commissionBase === 'string' && COMMISSION_BASES.includes(_o.commissionBase)) ? _o.commissionBase : commissionBaseCfg();
  let commBase, commBaseFallback = null;
  // من غير سعر مورد: الرجوع لأساس العميل = **سعر العميل المتفق** (قاعدة محمد: العمولة على السعر المتفق)،
  // مش اللي قبل الضريبة بعد الإداري.
  if (_baseKind === 'supplier') { if (+cost > 0) commBase = +(+cost).toFixed(2); else { commBase = +(P - passThrough).toFixed(2); commBaseFallback = 'client'; } }
  else if (_baseKind === 'client_minus_insurance') commBase = +Math.max(0, P - ins).toFixed(2);
  // ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد المكتوبة): «العمولة ٧٪ على السعر المتفق قبل الضريبة» —
  // أساسها سعر العميل المتفق، مش اللي قبل الضريبة بعد الإداري.
  else commBase = +P.toFixed(2);
  // الإداري اتحدد فوق (٣٪ × سعر العميل لوحده). ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد المكتوبة): عمولة الوكيل
  // كمان على **سعر العميل المتفق** قبل الإداري — مش على اللي قبل الضريبة بعد الإداري.
  const agent = +(P * r.agent_pct).toFixed(2);
  // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): الإداري بيتضاف **فوق** سعر العميل في الفاتورة — مش بيتخصم منه.
  // ٢٥ ديسمبر ٢٠٢٦: الإداري فوق السعر دايمًا، والعمولة جوّه السعر دايمًا (مفتاح stacking اتشال).
  // قرار محمد ٢٢ ديسمبر ٢٠٢٦ (رسالة 220388124): حصة العربية = سعر المورد **بالظبط**، وأي فرق بعد
  // العمولة وحصة الوكيل يفضل مع ديزل. يعني نصيب ديزل = العميل − المورد − الوكيل، والعمولة هي الباقي بعد الإداري.
  // (النسب والجداول ماتغيّرتش — ده إعادة توزيع الباقي بس.)
  // ٢٢ ديسمبر ٢٠٢٦ (أمر main): رجوع تغيير القسمة — العمولة رجعت على سعر العميل (base) زي برود.
  // الرسوم المارّة (passThrough) سايبينها: قرار تاني مش قسمة.
  const commPct = +(commBase * r.comm_pct).toFixed(2);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main): رقم العمولة اللي جوّه سعر العميل بييجي من الدالة الواحدة لما يكون معروف
  // (سعر عرض مقبول / سعر مكتوب بإيد / مكوّنات). التقسيم بيمشي على نفس الرقم — مفيش رقمين للعمولة.
  const _commGiven = +(_o.commissionAmount) > 0 ? +(+_o.commissionAmount).toFixed(2) : null;
  let comm = _commGiven != null ? _commGiven : commPct;   // let: القسمة النهائية بتضبطه على نصيب ديزل الفعلي
  const commInPrice = true, agentInPrice = r.agent_from === 'price';   // stacking اتشال: العمولة دايمًا جوه السعر
  const numSettingPct = (k, d) => { try { const v = +((require('./db').getSettings() || {})[k]); return Number.isFinite(v) && v >= 0 ? v : d; } catch (e) { return d; } };
  let cost_budget, dizel_take, warnBelowSupplier = null, warnMinDiesel = null, _insReservedOut = null, agent_override = null;
  if (r.key === 'contract') {
    //     العقد = فرق لا نسبة (محمد، 2026-12-10): نصيب ديزل = رقم العقد − تكلفة المورد − الوكيل.
    // أقصى تكلفة = رقم العقد − الوكيل، والوكيل دايمًا من الفرق.
    const c = +cost > 0 ? +cost : null;
    cost_budget = +(base - agent).toFixed(2);
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م «القسط على ديزل»): القسط بيتخصم من نصيب ديزل في كل الحالات،
    // والعقد مش استثناء — العميل بيدفع القسط مدفونًا، وديزل هي اللي بتستحمله.
    dizel_take = c == null ? null : +(base - c - agent - (_insOn ? (+ins || 0) : 0)).toFixed(2);
    _insReservedOut = (_insOn && +ins > 0) ? +(+ins).toFixed(2) : null;
  } else {
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد — قاعدة ٨٠/٢/١٨): النسب من **سعر العميل**، والإداري ٣٪ **فوقهم**.
    //   نصيب العربية ٨٠٪ · الوكيل ٢٪ · ديزل ١٨٪ · الإداري ٣٪ فوقهم ⇒ (عربية + وكيل + ديزل) = سعر العميل،
    //   وقبل الضريبة = سعر العميل + الإداري. كل نسبة من الإعدادات — مفيش ثابت في الكود.
    const _truckPct = (() => { try { const v = +((require('./db').getSettings() || {}).truck_pct); return Number.isFinite(v) && v > 0 ? v : RD.DEFAULT_TRUCK_PCT; } catch (e) { return RD.DEFAULT_TRUCK_PCT; } })();
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد النهائي): **العربية مش نسبة** — بتاخد سعرها المتفق بالظبط.
    //   النسب بتتطبق على **الباقي**: الباقي = سعر النقل − سعر العربية ⇒ منه وكيل ٢٪ (من سعر النقل) · تأمين لو فيه
    //   بوليصة · والباقي ديزل. والإداري ٣٪ فوق على سعر النقل. المصاريف والعطلات بنود على الفاتورة، مش في القسمة.
    //   الـ٨٠/٢/١٨ تفضل **افتراضيات في الإعدادات** وبتشتغل لما مفيش سعر مورد مسجّل على النقلة.
    const _truckByPct = +(P * _truckPct).toFixed(2);
    const _costKnown = +cost > 0 ? +(+cost).toFixed(2) : null;
    // نسبة التأمين: تجاوز النقلة (opts.insurancePct من op_split) > الإعدادات > الافتراضي ١٣٪
    const _resPct0 = (() => {
      const ov = +(((opts || {}).insurancePct));
      if (Number.isFinite(ov) && ov >= 0 && ov < 1) return ov;
      try { const v = +((require('./db').getSettings() || {}).insurance_reserve_pct); if (Number.isFinite(v) && v >= 0 && v < 1) return v; } catch (e) { }
      return RD.DEFAULT_INSURANCE_RESERVE_PCT;
    })();
    cost_budget = _costKnown != null ? _costKnown : _truckByPct;
    // ٢٨ ديسمبر ٢٠٢٦ (محمد ٨:٥٩م): «ديزل ٧٪ · الوكيل ٣٪ · المنفّذ ٩٠٪» — النسب من الإعدادات المالية،
    // والمنفّذ بياخد **الباقي** مش نسبة محفورة. من غير سعر مورد مسجّل:
    //   نصيب المنفّذ = P − ديزل − وكيل (والوكيل صفر لو مفيش وكيل على النقلة).
    //   ⇒ ١٠٥٠٠ من غير وكيل = ٩٧٦٥ · ١٠٥٠٠ بوكيل ٣٪ = ٩٤٥٠.
    // ٢٨ ديسمبر ٢٠٢٦ ٩:٠١م (محمد عبر main): «العمولة من نسبة ديزل مش من المالك» — عمولة الوكيل
    // بتطلع **من الـ٧٪ بتاعة ديزل**، مش من نصيب المنفّذ. ⇒ نصيب المنفّذ = P − ٧٪ في الحالتين،
    // وديزل ٧٪ منها حصة الوكيل (٣٪) والباقي لديزل.
    // ٢٨ ديسمبر ٢٠٢٦ ٩:٠٨م (محمد، عبر main): النموذج النهائي —
    //   client_price = P + إداري ٣٪ · المالك = P − ٧٪ · ديزل = (P + الإداري) − المالك − الوكيل ·
    //   التأمين **مش بند على العميل**: بيتخصم من حساب العربية (المالك).

    // ٢٨ ديسمبر ٢٠٢٦ (مواصفة محمد ٣:٠٧–٣:١٠م): التأمين نسبة × P في **بند محجوز لوحده** — مش على العربية ولا على ديزل.
    //   صفر في التشغيل التجريبي (insurance_pct = 0)، ولو مش متسجل بيرجع لمبلغ النقلة القديم (ins_price).
    // ٣١ ديسمبر ٢٠٢٦ (INS-OVERRIDE-IGNORED): تجاوز النقلة (op_split.insurance_reserve_pct اللي بيوصل في
    // opts.insurancePct) كان بيتكتب ومش بيتقرأ هنا — الفرع كان بياخد الإعداد العام على طول، فالمحجوز
    // يطلع ١٣٬٠٠٠ بدل ١٠٬٠٠٠. الترتيب بقى: تجاوز النقلة > الإعداد > الافتراضي (نفس ترتيب _resPct0).
    const _insPct = (() => {
      const ov = +(_o.insurancePct);
      if (Number.isFinite(ov) && ov >= 0 && ov < 1) return ov;
      return numSettingPct('insurance_pct', 0.13);
    })();   // ٢٨ ديسمبر ٩:١٠م (محمد): تأمين بضاعة ١٣٪ من حساب العربية — إعداد
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main ١٠:١٥م — الحالة (ب)): **القسط المكتوب يكسب**.
    //   لو النقلة عليها قسط تأمين مسجّل برقم ⇒ ده اللي يتحسب (مش ١٣٪ × P) · مفيش قسط مسجّل ⇒ ١٣٪ × P.
    //   في الحالتين التأمين بيتخصم من حساب العربية وميتضافش كبند على فاتورة العميل — سعر العميل
    //   مايتغيّرش بسبب القسط (كان قبل كده بيتجاهل القسط المكتوب ويحسب ١٣٪ دايمًا).
    const _insReserved = !_insOn ? 0 : (ins > 0 ? ins : +(_insPct * P).toFixed(2));
    // ٢٨ ديسمبر ٢٠٢٦ ٩:٠٨م (محمد، عبر main): النموذج النهائي — client_price = P + إداري ٣٪ ·
    //   المالك = P − ٧٪ · ديزل = (P + الإداري) − المالك − الوكيل · والتأمين **مش بند على العميل**:
    //   بيتخصم من حساب العربية (المالك). مثال محمد على ١٠٬٠٠٠: عميل ١٠٬٣٠٠ · مالك ٩٬٣٠٠ · ديزل ١٬٠٠٠.
    if (_costKnown == null) {
      // OWNER-NET-80 (٣١ ديسمبر ٢٠٢٦): نفس الموديل لما مفيش سعر مورد مسجّل — المالك ٨٠٪ من السعر،
      // التأمين ١٣٪، الوكيل ٢٪، الإداري ٣٪ فوق سعر العميل، وديزل = الباقي. قبل كده كان المالك =
      // السعر − نسبة ديزل − التأمين (صيغة قديمة بتدي رقم مختلف عن نفس الموديل).
      const _ownerBase = +(P * _truckPct).toFixed(2);
      cost_budget = _ownerBase;
      _insReservedOut = _insOn ? (ins > 0 ? ins : +(_insPct * P).toFixed(2)) : 0;
      if (_insReservedOut < 0) _insReservedOut = 0;
      dizel_take = +((P + admin) - cost_budget - _insReservedOut - agent).toFixed(2);
    }
    // ديزل = الباقي بعد العربية والتأمين المحجوز (عمولة الوكيل بتتخصم من ديزل نفسه، مش من العربية)
    // ٢٨ ديسمبر ٢٠٢٦ ٩:١٢م (محمد عبر main — الفرع (أ)): التأمين ١٣٪ × P بيتخصم من **حساب العربية**
    // دايمًا (سعر المورد − التأمين)، وديزل = (P + الإداري) − سعر المورد − الوكيل — **قبل** التأمين.
    // ٢٨ ديسمبر ٩:٢٣م (محمد عبر main) — فرع **سعر المورد المسجّل والسعر متفق عليه**:
    //   سعر العميل **مايتغيّرش** · العربية بتستلم سعرها المورد كامل · التأمين ١٣٪ والعمولة ٧٪
    //   والوكيل ٢٪ كلهم **من سعر المورد** · والفرق بين المتفق والمورد هو اللي بيتوزع (يروح لديزل).
    //   على مورد ٤٩٬٥٠٠ وسعر متفق ٦١٬٥٠٠: تأمين ٦٬٤٣٥ · وكيل ٩٩٠ · ديزل = (٦١٥٠٠+١٨٤٥) − ٤٩٥٠٠ − ٦٤٣٥ − ٩٩٠ = ٦٬٤٢٠.
    if (_costKnown != null) {
      const _sup = +_costKnown;
      // ============================================================
      // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 318119615 · 318126418 «المالك هوا المورد وحد المسميات»):
      //   سعر العربية المسجّل = إجمالي، والمالك بياخد **السعر − ٢٠٪**:
      //   ٧٪ عمولة ديزل + ١٣٪ تأمين (pass-through للمؤمن، مش تكلفة على ديزل ولا على المالك).
      //   على ١٠٠٬٠٠٠ ⇒ مالك ٨٠٬٠٠٠ · ديزل ٧٬٠٠٠ · تأمين ١٣٬٠٠٠.
      //   ⚠️ ده بيلغي قرار ٢٨ ديسمبر اللي كان بيقول «العربية بتاخد سعرها المورد كامل» — متبنيش عليه تاني.
      //   النسبتين من الإعدادات (diesel_pct/comm_pct · insurance_reserve_pct) أو تجاوز النقلة (op_split).
      // ============================================================
      const _commPct0 = +r.comm_pct || 0;
      const _ownerCut = +((_commPct0 + _resPct0).toFixed(6));
      if (_ownerCut >= 1) return { ok: false, code: 'OWNER_CUT_OVER_100', price: P, supplier: _sup,
        comm_pct: _commPct0, insurance_pct: _resPct0,
        message: 'مجموع العمولة والتأمين ' + (_ownerCut * 100) + '% ≥ ١٠٠٪ — مش ممكن، صحّح النسب (إعدادات أو تجاوز النقلة)' };
      cost_budget = +(_sup * (1 - _ownerCut)).toFixed(2);
      // ٢٩ ديسمبر ٢٠٢٦ (قاعدة الفلوس — moneyrule.js، تلجرام 302502545 · 302517259 · 302537896 · 302538934):
      //   التأمينات المحجوزة بقت **١٠٪ من سعر العربية** (تصحيح محمد ٢٩ ديسمبر: مش من الفرق) بدل ١٣٪.
      //   العربية بتاخد سعرها كامل، والوكيل ٢٪ من سعر العربية، والباقي لديزل. النسب من الإعدادات.
      //   القسط المكتوب على النقلة (ins) بيفضل هو المحجوز لو موجود — زي ما كان.
      // ٢٩ ديسمبر ٢٠٢٦ (شرط محمد 302647849): التأمينات نسبة من سعر العربية أو مبلغ ثابت بالجنيه — إعداد.
      const _resPct = _resPct0; // تجاوز النقلة أو الإعدادات أو الافتراضي (شوف _resPct0)
      const _resPctLegacy = (() => { try { const v = +((require('./db').getSettings() || {}).insurance_reserve_pct); return Number.isFinite(v) && v >= 0 && v < 0.9 ? v : RD.DEFAULT_INSURANCE_RESERVE_PCT; } catch (e) { return RD.DEFAULT_INSURANCE_RESERVE_PCT; } })();
      const _resFixed = (() => { try { const v = +((require('./db').getSettings() || {}).insurance_fixed_amount); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0; } catch (e) { return 0; } })();
      const _resMode = (() => { try { return String((require('./db').getSettings() || {}).insurance_mode || '').trim() === 'fixed' ? 'fixed' : 'percent'; } catch (e) { return 'percent'; } })();
      // OWNER-NET-80 (قرار محمد ٣١ ديسمبر ٢٠٢٦ عبر main، النقلة المرجعية: مورد ٤٩٥٠٠ · عميل ٦١٥٠٠ ⇒
      //   مالك ٣٩٦٠٠ · تأمين ٦٤٣٥ · وكيل ٩٩٠ · إداري ١٨٤٥ · ديزل ١٦٣٢٠ · قبل الضريبة ٦٣٣٤٥).
      //   المالك **٨٠٪ من سعر المورد** (مش سعر المورد كامل — ده قرار قديم اتلغى)، والتأمين ١٣٪ والوكيل ٢٪
      //   من سعر المورد، والإداري ٣٪ فوق سعر العميل، وديزل = الباقي. الهوية: مجموع التوزيع = العميل + الإداري.
      const _ownerPct = _truckPct;                                  // ٠٫٨٠ افتراضيًا
      // ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103 — الغلاف): القسمة بقت من moneyrule.split، محرك واحد.
      //   الأساس B = سعر المالك ÷ ٠٫٨٠ · تأمين ١٣٪ · ديزل ٨٪ · وكيل ٢٪ من B · المالك بياخد الباقي.
      //   على مالك ٨٠٬٠٠٠ وعميل ١٠٣٬٠٠٠: مالك ٨٠٬٠٠٠ · تأمين ١٣٬٠٠٠ · ديزل ٨٬٠٠٠ · وكيل ٢٬٠٠٠.
      let _mr = null;
      try {
        const _st = (() => { try { return require('./db').getSettings() || {}; } catch (e) { return {}; } })();
        // ٣١ ديسمبر ٢٠٢٦ (INS-WRITTEN-IGNORED): القسط المكتوب على النقلة لازم يوصل للمحرك — قبل كده الغلاف
        // كان بينده من غير `insurance` فالمحرك يحسب ١٣٪ من الأساس ويتجاهل القسط المسجّل.
        const _insOv = (+insurance > 0) ? { ins_mode: 'fixed', ins_fixed: +(+insurance).toFixed(2) } : {};
        // ٣١ ديسمبر ٢٠٢٦ (INS-PCT-OVERRIDE-IGNORED): تجاوز نسبة التأمين على النقلة (opts.insurancePct) كان بيضيع في الغلاف.
        const _insPctOv = +((opts || {}).insurancePct);
        if (!(+insurance > 0) && Number.isFinite(_insPctOv) && _insPctOv >= 0 && _insPctOv < 1) { _insOv.ins_mode = 'percent'; _insOv.ins_reserve = _insPctOv; }
        _mr = require('./moneyrule').split(P, _sup, { settings: _st, cfg: _insOv });
      } catch (e) { _mr = null; }
      // ٣١ ديسمبر ٢٠٢٦: رفض المحرك (زي DIESEL_NEGATIVE) بيتنقل للشاشة زي ما هو — ممنوع نرجع لحساب قديم يخفيه.
      if (_mr && _mr.ok === false && _mr.code) return _mr;
      if (_mr && _mr.ok !== false && _mr.owner_net != null) {
        cost_budget = +(+_mr.owner_net).toFixed(2);
        _insReservedOut = +(+(_mr.insurance_reserve || 0)).toFixed(2);
        if (_insReservedOut < 0) _insReservedOut = 0;
        dizel_take = +(+_mr.diesel || 0).toFixed(2);
        agent_override = +(+_mr.agent || 0).toFixed(2);
        // الإداري جوّه نصيب ديزل: سعر العميل مايزيدش بيه، والفاتورة = سعر العميل.
        if (_mr.admin != null) { admin = +(+_mr.admin).toFixed(2); base = +P.toFixed(2); _adminInside = true; }
      } else {
        cost_budget = +(_sup * _ownerPct).toFixed(2);
        _insReservedOut = !_insOn ? 0 : (ins > 0 ? ins : (_resMode === 'fixed' ? _resFixed : +(_sup * (_insPct || _resPct || RD.DEFAULT_INSURANCE_PCT)).toFixed(2)));
        if (_insReservedOut < 0) _insReservedOut = 0;
        const _agentSup0 = +(_sup * (+r.agent_pct || 0)).toFixed(2);
        // ديزل = الباقي بعد المالك (بعد خصم الـ٢٠٪) والتأمين والوكيل
        dizel_take = +((P + admin) - cost_budget - _insReservedOut - _agentSup0).toFixed(2);
        agent_override = _agentSup0;
      }
    }
    if (_costKnown == null) _insReservedOut = _insReserved;
    // ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد عبر main ٣:٣٢م): العمولة = P − العربية − الوكيل − التأمين = الباقي نفسه.
    // الـ١٨٪ مابقتش أساس على مسار التسوية (تفضل في الإعدادات للـpricing_margin في الـgross-up بس).
    comm = dizel_take;
    // العمولة المعروضة = النسبة على أساسها (زي ما هي)، ونصيب ديزل الفعلي = الباقي بعد العربية والوكيل والتأمين.
    // الرقمين مختلفين بالتعريف: العمولة نسبة، والباقي هو اللي ديزل بتاخده فعلًا.
    // ٢٨ ديسمبر ٢٠٢٦ (أمر main): لو نصيب العربية من النسب أقل من سعر المورد المسجّل — تنبيه وتسجيل، مش تعدية صامتة.
    // التحذير بيتقارن بنصيب العربية **من النسب** (الافتراضي) مقابل سعر المورد المسجّل:
    // لو ٨٠٪ مش مغطّية لسعر المورد، النظام بينبّه ويسجّل — والقسمة الفعلية بتفضل سعر المورد بالظبط.
    if (+cost > 0 && _truckByPct < +cost - 0.005) {
      const _gap = +((+cost) - _truckByPct).toFixed(2);
      warnBelowSupplier = {
        code: 'SPLIT-BELOW-SUPPLIER', operation: (_o.operation || null), price: P,
        truck_share: _truckByPct, truck_actual: cost_budget, truck_pct: _truckPct, supplier: +(+cost).toFixed(2), shortfall: _gap,
        message: 'نصيب العربية من النسبة الافتراضية (' + (_truckPct * 100) + '% × ' + P + ' = ' + _truckByPct + ') أقل من سعر المورد المسجّل ' + (+cost).toFixed(2) + ' بفرق ' + _gap + ' — القسمة الفعلية بتحاسب سعر المورد بالظبط',
        message_en: 'Truck share (' + cost_budget + ') is below the registered supplier price (' + (+cost).toFixed(2) + ') by ' + _gap
      };
      try { require('./db').audit('system', 'split_below_supplier', 'operations', String(_o.operation || ''), warnBelowSupplier); } catch (e) {}
    }
  }
  // ٢٨ ديسمبر ٢٠٢٦ (مواصفة محمد): حد أدنى لنصيب ديزل = ٨٪ من سعر العميل (min_diziel_pct من الإعدادات).
  //   لو أقل: الطلب **يكمل عادي** — تحذير واضح للأدمن والمالية، ويتسجل مين كمّل رغم التحذير. مفيش منع.
  {
    const _minPct = numSettingPct('min_diziel_pct', 0.08);
    const _minAmt = +(_minPct * P).toFixed(2);
    // ٢٨ ديسمبر ٢٠٢٦ (تصحيح القياس المستقل، main ٣:٣٠م): نصيب ديزل في المقارنة = **الباقي + الإداري**.
    //   الإداري بيقبضه ديزل، فالمقارنة على الباقي لوحده كانت بتحذر غلط (١٠٠٠٠/٩٢٠٠ ⇒ ٦٪+٣٪=٩٪ ⇒ مفيش تحذير).
    const _dizelShare = dizel_take == null ? null : +(dizel_take + (+admin || 0)).toFixed(2);
    if (_dizelShare != null && _dizelShare < _minAmt - 0.005) {
      warnMinDiesel = {
        code: 'DIESEL_BELOW_MIN', operation: (_o.operation || null), price: P, min_pct: _minPct, min_amount: _minAmt,
        dizel_take: _dizelShare, dizel_remainder: dizel_take, admin: +(+admin || 0).toFixed(2), shortfall: +(_minAmt - _dizelShare).toFixed(2), by: (_o.by || _o.user || null),
        message: 'نصيب ديزل ' + _dizelShare + ' (الباقي ' + dizel_take + ' + الإداري ' + (+admin || 0) + ') أقل من الحد الأدنى ' + _minPct * 100 + '% من ' + P + ' = ' + _minAmt + ' — الطلب بيكمل، والتحذير للمراجعة قبل الاتفاق',
        message_en: 'Diesel share ' + _dizelShare + ' (remainder ' + dizel_take + ' + admin ' + (+admin || 0) + ') is below the ' + _minPct * 100 + '% minimum (' + _minAmt + ') — continues with a warning'
      };
      try { require('./db').audit((_o.by || _o.user || 'system'), 'diesel_below_min', 'operations', String(_o.operation || ''), warnMinDiesel); } catch (e) {}
    }
  }
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): «حذر وسجل» — مش منع.
  //   الحارس السلبي بقى في **الفرعين** (العقد وغير العقد)، ومابيمنعش النقلة: سعر العميل المتفق مقدّس
  //   ومابيتصلحش. لو سعر العميل < (المورد + الوكيل + الإداري) بيتسجل تحذير في سجل التدقيق
  //   (رقم النقلة + الفرق) وبيرجع `warn` مع النتيجة عشان الشاشة تعرضه. نفس المعالجة لو نصيب ديزل سالب.
  //   التأمين مش جزء من الشرط ده ومابيتضافش كسطر — مدفون (قرار ٢١ ديسمبر).
  // ٢٨ ديسمبر ٢٠٢٦ (محمد 285239975: «شغل الحالتين»): القسط ليه حالتين بدالة واحدة، والفرق من بيانات النقلة:
  //   (أ) في شركة تأمين (operations.ins_company) → القسط برّه نصيب ديزل ومستحق لشركة التأمين.
  //   (ب) مفيش شركة تأمين (تأمين ديزل نفسه) → القسط يفضل في نصيب ديزل.
  //   في الحالتين العميل بيدفع القسط مدفونًا في سطر النقل.
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م عبر main: «من ديزل» — القسط على ديزل): **قرار واحد لكل الحالات**.
  //   القسط بيتخصم من نصيب ديزل دايمًا (سواء بيتحصل لشركة تأمين أو تأمين ديزل نفسه)، والعميل بيدفعه
  //   مدفونًا في سطر النقل ⇒ الفاتورة = السعر + الإداري + القسط، والتوزيع = السعر − القسط.
  //   ده بيلغي التفريع بتاع ٢٨ ديسمبر ٢٠٢٦ 285239975 (حالة أ/ب) اللي كان بيرجّع القسط لديزل لما مفيش شركة.
  const _insToInsurer = _o.insuranceToInsurer === true;   // للعلم فقط: القسط مستحق لمين
  const _costFor = +cost > 0 ? +cost : 0;
  const _shortfall = +((_costFor + agent + admin) - base).toFixed(2);
  let warn = null;
  if (_costFor > 0 && (_shortfall > 0 || dizel_take < -1e-9)) {
    warn = {
      code: 'PRICE_BELOW_COST', case: r.key, label: r.label, operation: (_o.operation || null),
      price: P, supplier: +_costFor.toFixed(2), agent: agent, admin: admin, shortfall: _shortfall, dizel_take: dizel_take,
      message: 'سعر العميل ' + P + ' أقل من (المورد ' + (+_costFor.toFixed(2)) + ' + الوكيل ' + agent + ' + الإداري ' + admin + ') بفرق ' + _shortfall + ' (' + r.label + ') — النقلة عدّت بالتحذير والسعر ماتغيّرش',
      message_en: 'Customer price ' + P + ' is below (supplier ' + (+_costFor.toFixed(2)) + ' + agent ' + agent + ' + admin ' + admin + ') by ' + _shortfall + ' (' + r.label + ') — passed with a warning, price unchanged'
    };
    try { require('./db').audit('system', 'split_price_below_cost', 'operations', String(_o.operation || ''), { case: r.key, price: P, supplier: +_costFor.toFixed(2), agent: agent, admin: admin, shortfall: _shortfall, dizel_take: dizel_take }); } catch (e) { /* السجل مايعطّلش الحساب */ }
  }
  // الفاتورة = سعر العميل + الإداري (فوق السعر) + العمولة لو on_top
  // الفاتورة = سعر العميل + بند الخدمة (خارج التقسيم) + الإداري فوقه. بند الخدمة مش عليه عمولة ولا وكيل.
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285209105): قسط التأمين pass-through — بيتحصّل من العميل **مدفون في سطر النقل**
  // (مش سطر مستقل)، وبيطلع لشركة التأمين (مستحق عليها في الدفتر)، وصفر في نصيب ديزل وصفر في الربح.
  // فالإجمالي اللي العميل بيدفعه قبل الضريبة = (سعر العميل + الإداري) + القسط، والتقسيم بين الأطراف
  // بيفضل على (سعر العميل + الإداري) لوحده — القسط مش من حق حد.
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م «القسط على ديزل»): القسط **جوّه** سعر العميل، مش فوقه.
  //   العميل بيدفع السعر + الإداري بس؛ القسط بيتحجز من نصيب ديزل ومستحق لشركة التأمين.
  //   (قبل كده كانت الفاتورة = السعر + الإداري + القسط ⇒ القسط كان بيتحسب مرتين: مرة في السعر ومرة فوقه.)
  const invoice = +base.toFixed(2);
  // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): نسبة تأمين بتتخصم من مبلغ المالك كسطر منفصل.
  // الأساس إعداد: 'trip' = سعر النقلة (الوعاء بعد قسط التأمين)، 'cargo' = قيمة البضاعة المعلنة.
  // افتراضي صفر → مفيش خصم ومفيش سطر، والحساب زي ما هو بالحرف.
  const oi = ownerInsuranceCfg();
  const cargoValue = +(_o.cargoValue > 0 ? _o.cargoValue : 0);
  const oiBaseAmt = oi.base === 'cargo' ? cargoValue : base;
  const owner_insurance = oi.pct > 0 ? +((oiBaseAmt * oi.pct).toFixed(2)) : 0;
  const owner_net = +(cost_budget - owner_insurance).toFixed(2);
  if (owner_insurance > cost_budget) {
    return { ok: false, code: 'OWNER_INSURANCE_OVER_SHARE', case: r.key, price: P, owner_insurance, cost_budget, owner_net,
      message: 'تأمين المالك ' + owner_insurance + ' أكبر من نصيب العربية ' + cost_budget + ' — راجع النسبة أو الأساس قبل أي حساب' };
  }
  return { ok: true, case: r.key, label: r.label, price: P, insurance: ins, base, invoice, agent_from: r.agent_from,
    admin_pct: r.admin_pct, comm_pct: r.comm_pct, agent_pct: r.agent_pct, comm_base: commBase, comm_base_kind: _baseKind, comm_base_fallback: commBaseFallback, pass_through: passThrough, admin_on_top: true,
    admin, comm, agent: (agent_override != null ? agent_override : agent), dizel_take, cost_budget, warn, warn_below_supplier: warnBelowSupplier, warn_min_diesel: warnMinDiesel, insurance_reserved: _insReservedOut,
    insurance_bearer: ins > 0 ? 'dizel' : null,
    insurance_pct: oi.pct, insurance_base: oi.base, owner_insurance, owner_net, insurance_reserved: (_insReservedOut != null ? _insReservedOut : null) };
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
  } catch (e) { return false; }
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
  try { rows = D.db.prepare("SELECT * FROM price_log WHERE side=? ORDER BY at DESC, id DESC").all('مورد'); } catch (e) { require('./moneyfail').throwMoney('pricelayer.js:491', e); }   // كان return null: تكلفة المورد تبان صفر والهامش يبان أكبر
  const cand = rows.filter(r => norm(r.to_place) === want && (!wf || norm(r.from_place) === wf));
  for (const r of cand) { const v = r.per_truck != null ? +r.per_truck : +r.price; if (v > 0) return { cost: v, at: r.at || null, party_name: r.party_name || r.party || null, truck: r.truck || null, basis: r.basis || null, currency: r.currency || null }; }
  return null;
}

module.exports = { insuranceOn, driverPct, clientMarkupPct, insuranceReservePct, insuranceMode, insuranceFixedAmount, dieselCommissionPct, DEFAULT_DRIVER_PCT, negotiationStepPct, COMMISSION_BASES, commissionBaseCfg, settingsCommissionPct, normalizePrice, unitBasis, DEFAULT_UNIT_BASIS, FUEL_REF, FINAL_LISTS, UNIT_BASIS, INTL_LISTS, DEFAULT_ADMIN_PCT, DEFAULT_AGENT_PCT, DEFAULT_INSURANCE_PCT, DEFAULT_INSURANCE_BASE, ownerInsuranceCfg, DEFAULT_CASES, CASE_KEYS, ratesFor, splitPrice, adminPct, agentCommission, netSplit, minPriceForCost, assertNetAllowed, supplierCost, clientTypeOf, INTL_MARGIN_USD, INTL_MARGIN_CAP_SAR, INTL_DRY_DISCOUNT, layer, fuelFactor, rnd, norm, usdPer, resolve, applyFinal, applyCost, applyIntl, quotePrice, assertPriceAllowed, premiumOf, insuranceGuard, settingsAdminPct, settingsAgentPct };
