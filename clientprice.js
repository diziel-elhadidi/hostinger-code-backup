'use strict';
// ============================================================================
// clientprice.js — الدالة الواحدة لبناء سعر العميل من الثمانية
//
// قرار محمد 282112447 (٢٨ ديسمبر ٢٠٢٦): «اعمل الدالة، وفيها حاجات تتحدد افتراضي وحاجات تتكتب
// وتتغير مع كل عميل». يعني كل مكوّن له تلات مستويات:
//   (١) قيمة افتراضية في الإعدادات (settings.price_component_defaults)
//   (٢) تجاوز لكل عميل (جدول price_component_override بـscope='client')
//   (٣) تجاوز لكل نقلة/طلب (نفس الجدول بـscope='trip')
//
// المعادلة (رسالة محمد 281954815 + تصحيحه ٢٨ ديسمبر):
//   سعر العميل = سعر المورد + مصاريف الطريق + العطلات + مصاريف التحميل + عمولة ديزل
//                + التأمين + المصاريف الإدارية + الضرائب
//   والعمولة محسوبة على **سعر المورد** (مش على الفرق بين السعرين).
//
// قرارات محمد 282143390 (٢٨ ديسمبر) — بقت افتراضيات الدالة، وكلها معاملات تتغيّر:
//   owner_share   : 'supplier_price' (المالك ياخد سعر المورد بالظبط — قراره) | 'price_minus_commission'
//   insurance_mode: 'buried' (القسط مدفون — قراره) | 'line' (سطر صريح)
//   vat_mode      : 'exclusive' (الضريبة فوق اللي قبلها — الحساب الحالي في الكود، مش بنغيّره) | 'inclusive'
//                   (الضريبة جوه الإجمالي: T = الأساس / (1 − النسبة) — ده اللي أرقامه بتقفل بيه)
//   مكوّنات بمتحمّل: مصاريف تحميل · مصاريف تفريغ · عطلة تحميل · عطلة تفريغ — وكل واحد «على مين»:
//                   'client' يتضاف على سعر العميل · 'owner' يتخصم من نصيب المالك · 'dizel' تتحملها ديزل (مش في سعر العميل)
//
// ترتيب الحسم لكل مكوّن: تجاوز النقلة > مدخل النقلة > سياسة العميل > الإعدادات > الافتراضي.
// ============================================================================
const D = require('./db');

const COMPONENTS = ['supplier_price', 'road', 'detention', 'extras', 'loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention', 'commission', 'insurance', 'admin', 'vat'];
const BEARER_COMPONENTS = ['loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention'];
const BEARERS = ['client', 'owner', 'dizel'];
const LABELS = {
  supplier_price: 'سعر المورد', road: 'مصاريف الطريق', detention: 'العطلات', extras: 'إضافات أخرى (بياتات/تحويلة)',
  loading_fee: 'مصاريف تحميل', unloading_fee: 'مصاريف تفريغ',
  loading_detention: 'عطلة تحميل', unloading_detention: 'عطلة تفريغ',
  commission: 'مصاريف إدارية', insurance: 'التأمين', admin: 'المصاريف الإدارية', vat: 'الضرائب',
};
const LABELS_EN = {
  supplier_price: "Supplier price", road: "Road expenses", detention: "Detention", extras: "Other extras",
  loading_fee: "Loading fee", unloading_fee: "Unloading fee",
  loading_detention: "Loading detention", unloading_detention: "Unloading detention",
  commission: "Administrative fees", insurance: "Insurance", admin: "Admin fees", vat: "VAT",
};
const VAT_MODES = ['exclusive', 'inclusive'];
const OWNER_SHARES = ['supplier_price', 'price_minus_commission'];
const INSURANCE_MODES = ['buried', 'line'];
const DEFAULT_OWNER_SHARE = 'supplier_price';   // قرار محمد 282143390: المالك ياخد سعر المورد بالظبط
const DEFAULT_VAT_MODE = 'exclusive';               // الحساب الحالي في الكود — مش بنغيّره لحد رده
const DEFAULT_INSURANCE_MODE = 'buried';                // قرار محمد ٢١ ديسمبر: القسط مدفون في الريت

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS price_component_override(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL, ref TEXT NOT NULL, component TEXT NOT NULL,
    value REAL, reason TEXT, set_by TEXT, set_at TEXT,
    UNIQUE(scope, ref, component))`);
  ready = true;
}

const num = (v) => (v == null || v === '' || !Number.isFinite(+v)) ? null : +v;

function settingsDefaults() {
  try {
    const raw = (D.getSettings() || {}).price_component_defaults;
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return (o && typeof o === 'object') ? o : {};
  } catch (e) { return {}; }
}

function overrideFor(scope, ref, component) {
  ensure();
  if (!ref) return null;
  try {
    const r = D.db.prepare('SELECT value, reason, set_by, set_at FROM price_component_override WHERE scope=? AND ref=? AND component=?')
      .get(String(scope), String(ref), String(component));
    return r && r.value != null ? r : null;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'clientprice.js:78' }); return null; }
}

// مكوّن واحد: بيرجع { value, source } — والمصدر ظاهر عشان أي شاشة أو تقرير يقول الرقم جاي منين
function resolveComponent(component, ctx, inputValue, systemDefault) {
  const c = ctx || {};
  const ov = overrideFor('trip', c.operation, component);
  if (ov) return { value: +ov.value, source: 'trip', by: ov.set_by || null, at: ov.set_at || null, reason: ov.reason || null };
  const iv = num(inputValue);
  if (iv != null) return { value: iv, source: 'input' };
  const cp = overrideFor('client', c.client, component);
  if (cp) return { value: +cp.value, source: 'client', by: cp.set_by || null, at: cp.set_at || null, reason: cp.reason || null };
  const sd = num(settingsDefaults()[component]);
  if (sd != null) return { value: sd, source: 'settings' };
  return { value: num(systemDefault) == null ? 0 : +systemDefault, source: 'default' };
}

// تقسيم الضريبة بوضعين — الحالة الحالية في الكود 'exclusive' (ضريبة فوق اللي قبلها)،
// و'‏inclusive' = الضريبة جوه الإجمالي (T = الأساس ÷ (1 − النسبة)) — اللي أرقام محمد بتقفل بيه.
function vatSplit(base, rate, mode) {
  const b = +(+base).toFixed(2), r = +rate || 0;
  if (!(b > 0)) return { base: 0, vat: 0, total: 0, mode: mode || DEFAULT_VAT_MODE };
  if (String(mode) === 'inclusive') {
    if (r >= 1) return { base: b, vat: 0, total: b, mode: 'inclusive' };
    const total = +(b / (1 - r)).toFixed(2);
    return { base: b, vat: +(total - b).toFixed(2), total, mode: 'inclusive' };
  }
  const vat = +(b * r).toFixed(2);
  return { base: b, vat, total: +(b + vat).toFixed(2), mode: 'exclusive' };
}

// متحمّلي المكوّنات الافتراضيين من الإعدادات (settings.price_component_bearers)
function settingsBearers() {
  try {
    const raw = (D.getSettings() || {}).price_component_bearers;
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return (o && typeof o === 'object') ? o : {};
  } catch (e) { return {}; }
}

// ---- سعر العرض المقبول (قرار محمد عبر main، ٢٨ ديسمبر ٢٠٢٦ ٤:٣٧) ----
// «النقلة اللي جاية من عرض مورد مقبول تفضل على سعرها المتفق عليه. مفيش إعادة تسعير من المكوّنات.»
// السعر المتفق عليه = client_price على عرض المورد اللي قبله العميل. لو مفيش، مفيش سعر متفق عليه.
// القاعدة المكتوبة (١ يناير ٢٠٢٧، طلب main — تثبيت قاعدة كانت ضمنية): لو أكتر من عرض مقبول على نفس
//   النقلة، **الأحدث قبولًا** هو السعر السارٍ (supplier_quotes.rowid الأكبر) — القبول حدث في الزمن،
//   وأحدث قبول هو الاتفاق الحالي. مش MAX() ومش الأول. القبول الملغى (status='ملغى') مايتحسبش،
//   فلو الاتفاق الوحيد اتلغى بيرجع «مفيش سعر متفق عليه» مش سعر قديم.
//   الدليل: test/client-price-boundaries.test.js
function agreedOfferPrice(op) {
  try {
    const offer = (op && op.offer) || null;
    if (!offer) return null;
    const r = D.db.prepare("SELECT client_price FROM supplier_quotes WHERE offer=? AND COALESCE(accepted_via,'')='العميل' AND client_price IS NOT NULL AND COALESCE(status,'')<>'ملغى' ORDER BY rowid DESC LIMIT 1").get(String(offer));
    const n = r ? num(r.client_price) : null;
    return (n != null && n > 0) ? n : null;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'clientprice.js:128' }); return null; }
}

// ---- البناء ----
// input: { supplier_price | (qty & s_rate), road, detention, loading, insurance,
//          commission_pct, admin_pct, vat_rate }
// ctx:   { operation, client, owner_share, insurance_mode, vat_base }
function buildPrice(input, ctx) {
  const i = input || {}, c = ctx || {};
  const warnings = [];
  const ownerShare = OWNER_SHARES.includes(c.owner_share) ? c.owner_share : DEFAULT_OWNER_SHARE;
  const insMode = INSURANCE_MODES.includes(c.insurance_mode) ? c.insurance_mode : DEFAULT_INSURANCE_MODE;
  const vatBase = String(c.vat_base || 'price_plus_insurance') === 'price' ? 'price' : 'price_plus_insurance';

  // (١) سعر المورد — من النقلة (كمية × نولون المورد) أو رقم صريح. مفيش افتراضي: صفر = مفيش سعر.
  const supplierFromQty = (num(i.qty) != null && num(i.s_rate) != null) ? +(num(i.qty) * num(i.s_rate)).toFixed(2) : null;
  const supR = resolveComponent('supplier_price', c, i.supplier_price != null ? i.supplier_price : supplierFromQty, null);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): تلات حالات لسعر العميل، بالترتيب —
  //   (١) سعر عرض مقبول ⇒ هو السعر، بالحرف. (٢) سعر مكتوب بإيد على النقلة ⇒ هو الأساس والعمولة فوقه.
  //   (٣) مفيش سعر خالص ⇒ المكوّنات بتبني السعر.
  const agreed = (num(i.agreed_price) != null && +num(i.agreed_price) > 0) ? +num(i.agreed_price) : null;
  const handPrice = (num(i.hand_price) != null && +num(i.hand_price) > 0) ? +num(i.hand_price) : null;
  const supplier = +supR.value;
  if (!(supplier > 0)) warnings.push('سعر المورد مش مسجّل — سعر العميل مش هيتحسب على رقم مفترض');

  // (٢) مصاريف الطريق · (٣) العطلات — مدخلات على النقلة، وكل واحدة ليها المستويات التلاتة
  const roadR = resolveComponent('road', c, i.road, 0);
  const detR = resolveComponent('detention', c, i.detention, 0);
  // إضافات أخرى على النقلة (بياتات · فرق تحويلة …) — «كل الإضافات» في قرار محمد 282180975
  const exR = resolveComponent('extras', c, i.extras, 0);
  // (٤) أربع مكوّنات بمتحمّل (قرار محمد 282143390): مصاريف تحميل/تفريغ وعطلة تحميل/تفريغ.
  //     كل واحد «على مين»: العميل (يتضاف على سعر العميل) · المالك (يتخصم من نصيبه) · ديزل (تتحملها ديزل).
  //     المتحمّل بييجي من: input.bearers[مكوّن] أو ctx.bearers[مكوّن] أو الإعدادات (price_component_bearers) أو 'client'.
  const bearersIn = Object.assign({}, settingsBearers(), (c.bearers || {}), (i.bearers || {}));
  // القيم بتتخزن من الشاشة بالعربي (زي باقي قوايم النظام): العميل / المالك / ديزل — وبنقبل الكود الإنجليزي كمان
  const BEARER_AR = { "العميل": "client", "الشركة": "dizel", "المورد": "owner", "المالك": "owner", "ديزل": "dizel", "client": "client", "owner": "owner", "dizel": "dizel" };
  const normBearer = (v) => { const t = String(v == null ? '' : v).trim(); return BEARER_AR[t] || (BEARERS.includes(t) ? t : null); };
  const bearerOf = (k) => normBearer(bearersIn[k]);
  const bearerRows = BEARER_COMPONENTS.map((k) => {
    const r = resolveComponent(k, c, i[k], 0);
    const bearer = bearerOf(k);
    if (r.source === 'default' && !(r.value > 0)) warnings.push(LABELS[k] + ': مفيش خانة على النقلة ولا قيمة متسجلة — دخلت صفر صريح');
    if (!bearer && r.value > 0) warnings.push(LABELS[k] + ": المتحمّل مش متسجل — البند مش داخل سعر العميل لحد ما يتحدد");
    return { key: k, label: LABELS[k], label_en: LABELS_EN[k], value: +r.value.toFixed(2), source: r.source, bearer };
  });
  const sumBy = (who) => +bearerRows.filter((r) => r.bearer === who).reduce((s, r) => s + r.value, 0).toFixed(2);
  const clientBorne = sumBy('client'), ownerBorne = sumBy('owner'), dizelBorne = sumBy('dizel');

  // (٥) عمولة ديزل — قرار محمد (٢٨ ديسمبر، عبر main): الأساس = **السعر المتفق عليه قبل الضريبة** (مش سعر المورد)،
  //     والعمولة **بتتخصم منه** مش بتتزاد عليه. النسبة ليها التلات مستويات (نقلة > عميل > إعدادات > ٧٪).
  // ١ يناير ٢٠٢٧ (قرار محمد): العمولة = **الباقي** على سعر النقل — مفيش نسبة بتحسبها. النسبة اتشالت من
  //   الإعدادات والتجاوزات (commission_pct): الهامش مش بيتعرف من غير التكلفة، وأي نسبة بديلة تبقى تخمين بلبس رقم.
  //   اللي فاضل هنا رقم النقلة نفسه للعرض، ومش بيدخل أي حساب.
  const commPctR = { value: (num(i.commission_pct) != null ? +num(i.commission_pct) : +require('./ratedefaults').DEFAULT_COMM_PCT), source: 'none' };
  const rate0 = +commPctR.value;
  // (٦) التأمين — مبلغ على النقلة، ووضعه (سطر صريح/مدفون) معامل
  const insR = resolveComponent('insurance', c, i.insurance, 0);
  // قرار محمد ٢٨ ديسمبر: المفتاح `insurance_premium` مقفول ⇒ مفيش قسط في سعر العميل ولا في وعاء الإداري ولا الضريبة
  const insurance = (() => { try { return require('./pricelayer').insuranceOn() ? +insR.value : 0; } catch (e) { return +insR.value; } })();
  const adminPctR = resolveComponent('admin_pct', c, i.admin_pct, require('./pricelayer').settingsAdminPct());
  // (٨) الضرائب — نسبة
  // VAT-RATE-ONE-READER (أمر main ٢ يناير ٢٠٢٧): قارئ واحد للنسبة — vatrate.js. الافتراضي الصامت
  //   (DEFAULT_VAT_RATE) اتشال: نسبة ناقصة **ترفض** بدل ما تحسب بضريبة مخترعة. نفس رسالة البوالص.
  const vatPctR = resolveComponent('vat_rate', c, i.vat_rate, require('./vatrate').rate(i && i.op));

  const extrasSum = +(roadR.value + detR.value + exR.value + clientBorne).toFixed(2);
  // سعر الاتفاق: عرض مقبول > (نولون مكتوب بإيد + الإضافات) > مفيش سعر متفق (يتبني بالـgross-up)
  const agreedTotal = agreed != null ? agreed : (handPrice != null ? +(handPrice + extrasSum).toFixed(2) : null);
  // أساس العمولة = السعر المتفق عليه نفسه (نولون/عرض) قبل الإضافات — الإضافات بنود منفصلة
  const commBasis = agreed != null ? agreed : (handPrice != null ? handPrice : null);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282514467): العمولة = النسبة × السعر دايماً — السعر يتغير فالعمولة تتغير معاه.
  //   مفيش مبلغ مطلق متجمّد. اللي بيتحرك لو العميل فاصل هو **النسبة**: بتزيد بخطوة من الإعدادات
  //   (commission_negotiation_step_pct، مؤقتًا صفر لحد ما محمد يبعت الرقم) — والمالك مايشوفهاش.
  const _step = i.negotiated ? +(require('./pricelayer').negotiationStepPct() || 0) : 0;
  const rate = +(rate0 + _step).toFixed(6);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): العربية بتاخد سعرها بالظبط ⇒ مقام الـgross-up بيشيل **الوكيل كمان** مع الهامش،
  // وإلا الوكيل بيتخصم من نصيب العربية (كان (١ − ١٨٪) بس ⇒ العربية بتطلع أقل من سعرها بـ٢٤١ جنيه).
  const _agentRate = (() => { try { return +(require('./pricelayer').ratesFor('single').agent_pct) || 0; } catch (e) { return 0; } })();
  const _denom = Math.max(0.01, 1 - rate - _agentRate);
  // ٢٩ ديسمبر ٢٠٢٦ (قاعدة الفلوس — moneyrule.js، تلجرام 302502545 · 302517259 · 302537896 · 302538934):
  //   من غير سعر متفق عليه: سعر العميل = سعر العربية × (١ + ٢٠٪) — **مش gross-up** بالهامش القديم.
  //   والفرق بيتوزع: تأمينات محجوزة ١٠٪ من الفرق · وكيل ٢٪ من سعر العربية · والباقي عمولة ديزل.
  const MR = require('./moneyrule');
  // ١ يناير ٢٠٢٧ (قرار محمد — التجاوز على سعر العميل): تجاوز نسبة ديزل **مابينزّلش** المالك ولا التأمين ولا الوكيل.
  //   العميل بيدفع (٨٠ + ١٣ + ٢ + ديزل)٪ — الافتراضي ديزل ٨٪ ⇒ ١٠٣٪. تجاوز ١٠٪ ⇒ ١٠٥٪. تجاوز ٥٪ ⇒ ١٠٠٪.
  //   ومايتطبقش غير باتفاق مسجّل على النقلة (`commission_agreed`)، وإلا بيرجع للي في الإعدادات.
  const _ovrRaw = i.commission_pct != null && i.commission_pct !== '' ? +i.commission_pct : null;
  const _ovrOn = _ovrRaw != null && Number.isFinite(_ovrRaw) && (i.commission_agreed === true || i.commission_agreed === 1);
  if (_ovrRaw != null && Number.isFinite(_ovrRaw) && (_ovrRaw < 0 || _ovrRaw > 1)) throw new Error('تجاوز نسبة ديزل غير صالح (' + _ovrRaw + ') — لازم كسر من ٠ لـ١.');
  if (_ovrRaw != null && Number.isFinite(_ovrRaw) && !_ovrOn) warnings.push('تجاوز نسبة ديزل (' + Math.round(_ovrRaw * 100) + '٪) مرفوض: مفيش اتفاق مسجّل على النقلة — الحساب على نسبة الإعدادات.');
  const _mrCfg = { admin: +adminPctR.value, agent: _agentRate, vat: +vatPctR.value };
  // ١ يناير ٢٠٢٧ (قرار محمد عبر main): «التجاوز مايتطبقش إلا باتفاق مسجّل على النقلة» —
  //   التجاوز المسجّل على النقلة (setOverride('trip')) هو الاتفاق نفسه، فبيمشي من غير علم زيادة.
  const _tripOvr = !!(commPctR && commPctR.source === 'trip' && +rate0 > 0);
  if (_ovrOn || _tripOvr) _mrCfg.diesel = _ovrOn ? _ovrRaw : +rate0;
  // ١ يناير ٢٠٢٧: التجاوزات المسجّلة (سياسة عميل / اتفاق نقلة) بتحرّك **إجمالي ديزل** كمان — لأنها اتفاق مسجّل.
  //   الافتراضي من الإعدادات بيفضل زي ما هو (٨٪ ⇒ العميل ١٠٣٪)، وأي تجاوز بيرفع سعر العميل ومابينزّلش المالك.
  // ٢٩ ديسمبر ٢٠٢٦: الإعدادات (نسبة الفرق · وضع التأمين ومبلغه الثابت · نسبة ديزل) لازم توصل للقاعدة،
  // وإلا الحساب كان بياخد الافتراضي بدل اللي في شاشة الإعدادات.
  const _mrSettings = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const _mr = agreedTotal != null ? null : MR.build(supplier, { extras: extrasSum, hasAgent: _agentRate > 0, cfg: _mrCfg, settings: _mrSettings });
  // السعر اللي العميل بيدفعه قبل الإداري: المتفق عليه بالحرف، أو سعر القاعدة (سعر العربية + ٢٠٪ + الإضافات)
  let beforeAdmin = agreedTotal != null
    ? +agreedTotal.toFixed(2)
    : (_mr && _mr.ok ? _mr.client_price : (() => {
        // PRICE-NO-FALLBACK (DEF-079 · ٢ يناير ٢٠٢٧): كان هنا احتياطي (سعر المورد + الإضافات) × (١ + الإداري) ÷ _denom
        //   = ×١٫١٣١٩ بدل ×١٫٠٣ ⇒ +٩٫٩٪ على سعر المورد، بصمت. دلوقتي المحرك يرفض ⇒ رفض صريح.
        const err = new Error('السعر مش جاهز — ' + ((_mr && _mr.message) || 'المحرك رفض الحساب'));
        err.status = 400; err.code = (_mr && _mr.code) || 'PRICE_NOT_READY';
        throw err;
      })());
  let commission, commRate = rate, adminIncluded = false;
  let insuranceReserve = 0, moneyRule = null;
  if (agreedTotal != null) {
    // settlement_commission — تسوية الدفتر (قاعدة محمد ٢٨ ديسمبر، عبر main ٣:٣٢م):
    //   العمولة = P − العربية − الوكيل − التأمين = الباقي اللي ديزل بتاخده. الـ١٨٪ **مش أساس** على المسار ده.
    //   بيستخدمه: ownerBase (حالة price_minus_commission) · dizelAndAgent · وعاء الضريبة لما الأساس «عمولة» ·
    //   حجز العمولة (commissionhold) · حصص الشركاء اللي بتقرا commission_amt.
    // ١ يناير ٢٠٢٧ (قرار main): مفيش سعر مورد ⇒ العمولة **null** مش رقم. الباقي كان بيطلع كل سعر العميل
    //   (٦٠٬٢٧٠ من ٦١٬٥٠٠) — ورقم زي ده بيدخل الضريبة والحصص كأنه عمولة حقيقية.
    commission = supplier > 0
      // ١ يناير ٢٠٢٧ (قرار محمد: الوكيل ٢٪ × نصيب العربية): الأساس سعر المورد، مش سعر العميل.
      ? +(beforeAdmin - supplier - +(supplier * _agentRate).toFixed(2) - (+insurance || 0)).toFixed(2)
      : null;
    commRate = rate;
    // ٢٩ ديسمبر ٢٠٢٦: سعر متفق عليه بالفعل مايتغيّرش — بس بنقيسه على القاعدة ونعلّم الفرق للمراجعة
    try {
      const _chk = MR.split(beforeAdmin - extrasSum, supplier, { hasAgent: _agentRate > 0, cfg: _mrCfg, settings: _mrSettings });
      if (_chk && _chk.ok) {
        moneyRule = _chk;
        insuranceReserve = _chk.insurance_reserve;
        if (Math.abs(+_chk.deviation) > 0.01) warnings.push('السعر المتفق عليه مش مطابق للقاعدة (سعر العربية + ٣٪ إداري): الفرق ' + _chk.deviation + ' — السعر المتفق عليه هو اللي بيتحاسب، والفرق للمراجعة');
      }
    } catch (e) {}
  } else if (_mr && _mr.ok) {
    // القاعدة: الإداري بيتحسب بعدين (تحت) على أجر النقل بس، والعمولة = الباقي بعد التأمينات والوكيل
    // ١ يناير ٢٠٢٧ (نموذج محمد المؤكَّد): `commission` في الملف ده = **الصافي**، و`_mr.diesel` = الإجمالي (٨٪ منهم ٣٪ إداري).
    //   كان بياخد الإجمالي فيعدّي على كل عميل بزيادة ٣٪ في سطر العمولة. الصح: الصافي (٥٪) والإداري سطر فوقه.
    commission = _mr.commission_net != null ? _mr.commission_net : _mr.diesel_net;
    insuranceReserve = _mr.insurance_reserve;
    // M-436 (قرار main ١ يناير ٢٠٢٧): في مسار البناء T = B + الإداري ⇒ الإداري **جوّه** السعر.
    //   من غير السطر ده كان بيتضاف فوق T تاني (invoiceBeforeVat = ٦١٬٨٠٠ + ١٬٨٠٩) والضريبة تتحسب عليه.
    adminIncluded = true;
    moneyRule = _mr;
    for (const w of (_mr.warnings || [])) if (!/إضافات مارّة/.test(w)) warnings.push(w);
  } else {
    // مفيش سعر مورد ⇒ القاعدة مش قادرة تشتغل: نرجع للـgross-up القديم بتحذير صريح
    // ١ يناير ٢٠٢٧ (قرار محمد المنشور — «العميل يدفع النولون + ٣٪ إدارية + المصاريف»):
    //   الإداري كان **جوّه** المقام ⇒ بيتحوّل لعمولة ومابيبانش سطر. دلوقتي T = النولون = costBase / _denom،
    //   والإداري سطر مستقل فوقه (تحت)، وصافي ديزل = الباقي بعد المالك والتأمين والوكيل — زي المسار المتفق.
    const costBase = +(supplier + extrasSum + 0).toFixed(2);
    const _T = +(costBase / _denom).toFixed(2);
    beforeAdmin = _T;
    commission = +(_T - (+supplier || 0) - +(_T * _agentRate).toFixed(2) - (+insurance || 0)).toFixed(2);   // مسار ميت: تحت بيبقى null (مفيش سعر مورد ⇒ مفيش عمولة)
    adminIncluded = false;
    warnings.push('سعر مبني: الإداري سطر مستقل فوق النولون (' + (Math.round(+adminPctR.value * 1000) / 10) + '٪) — مش جوّه السعر');
  }
  // ١ يناير ٢٠٢٧ (قرار محمد): العمولة = سعر النقل − سعر المورد − الوكيل − التأمين. الإداري **مش جزء منها**
  //   (سطر إيراد لوحده على الفاتورة)، والتأمين = القسط المكتوب وإلا احتياطي القاعدة. مفيش سعر مورد ⇒ null.
  let belowCostLoss = null;
  // ١ يناير ٢٠٢٧ (قرار محمد: الوكيل ٢٪ × نصيب العربية): كان `beforeAdmin × _agentRate` — يعني ٢٪ على
  //   سعر العميل، فصافي ديزل كان بيطلع ٤٬١٧٦ بدل ٤٬٤٤٠ على نقلة ٤٨٬٠٠٠ (فرق ٢٦٤ = ٢٪ × ١٣٬٢٠٠).
  //   الأساس بقى سعر المورد — نفس قاعدة moneyrule.js:144.
  // MONEY-PAID-BASE (قرار محمد ١ يناير ٢٠٢٧ عبر main): العمولة بقت من المحرك الواحد (moneyrule.split) —
  //   نفس رقم compute بالقرش. كانت بتتحسب هنا تاني بمعادلة قديمة (وكيل ٢٪ × سعر المورد) فبتطلع
  //   ٨٧٨٫٩٦ بدل ٥١٩٫٤٨ على نفس النقلة (مالك ٨٬٠٠٠ · عميل ١٠٬٣٨٩٫٦١).
  { const _mrP = (supplier > 0 && beforeAdmin > 0) ? MR.split(beforeAdmin, supplier, { hasAgent: _agentRate > 0, cfg: _mrCfg, settings: _mrSettings }) : null;
    if (_mrP && _mrP.ok) {
      const _insUse = (+insurance > 0) ? +insurance : +(_mrP.insurance_reserve || 0);
      // العمولة = إجمالي ديزل − الإداري (الصافي) — نفس تعريف moneyrule.commission_net
      commission = +((beforeAdmin - _mrP.owner - _insUse - _mrP.agent) - (+_mrP.admin || 0)).toFixed(2);
      insuranceReserve = _insUse; moneyRule = _mrP;
      for (const w of (_mrP.warnings || [])) if (!/إضافات مارّة/.test(w)) warnings.push(w);
    } else if (_mrP && _mrP.code === 'OWNER_NEGATIVE') {
      commission = null; belowCostLoss = +_mrP.shortfall; warnings.push(_mrP.message);
    } else {
    const _agentAmt = +(supplier * _agentRate).toFixed(2);
    const _insResid = (+insurance > 0) ? +insurance : +(insuranceReserve || 0);
    const _resid = (supplier > 0 && beforeAdmin > 0) ? +(beforeAdmin - supplier - _agentAmt - _insResid).toFixed(2) : null;
    // ١ يناير ٢٠٢٧ (قرار main): الباقي السالب مش عمولة ومش صفر — العمولة null، والخسارة بتتسجل في
    //   `below_cost_loss` (قيمة موجبة). عمولة سالبة بتقلب وعاء الضريبة وحصة الشريك، والصفر بيخبّي الخسارة.
    if (_resid != null && _resid < 0) { commission = null; belowCostLoss = +Math.abs(_resid).toFixed(2); }
    else commission = _resid; } }
  // ٢٨ ديسمبر ٩:٢٤م (محمد عبر main): الإداري ٣٪ على **أجر النقل بس** — المصروفات (طريق · حمولة ·
  // تعتيق · غرامات) والإضافات مارّة، ومش عليها إداري ولا عمولة. قبل كده كان بيتحسب على beforeAdmin
  // اللي بيضم extrasSum (clientprice.js:188) ⇒ إداري زيادة على كل فاتورة فيها مصروفات.
  // ١ يناير ٢٠٢٧: لما يبقى في تجاوز ديزل متفق عليه، الإداري بيتحسب على **النولون** (base_b) مش على سعر العميل،
  //   وإلا الـ٣٪ بتتحسب على التجاوز نفسه (١٠٪ ⇒ إداري ١٬٨٣٦ بدل ١٬٨٠٠). العميل يبقى ١٠٥٪ بالظبط.
  // ADMIN-BASE-IS-B (أمر main ٢ يناير ٢٠٢٧): الأساس = **base_b** دايمًا لو متاح — مش سعر الاتفاق.
  //   سعر الاتفاق شامل الإداري، فـ٣٪ عليه = إداري على إداري (٦١٬٢٠٠ ⇒ ١٬٨٣٦ بدل ١٬٤٤٠ على ناولون ٤٨٬٠٠٠).
  // base_b هو النولون نفسه (مش شامل الإضافات)، فمايتطرحش منه extrasSum تاني.
  const _freightOnly = +((moneyRule && moneyRule.base_b > 0) ? moneyRule.base_b : (beforeAdmin - extrasSum)).toFixed(2);
  // M-436: لما الإداري جوّه السعر، السطر بيفضل معروض للعرض (قيمة القاعدة) لكنه **مابيزودش** الإجمالي.
  const admin = adminIncluded ? +((moneyRule && moneyRule.admin) || 0) : +((_freightOnly > 0 ? _freightOnly : beforeAdmin) * +adminPctR.value).toFixed(2);
  const invoiceBeforeVat = adminIncluded ? +(+beforeAdmin).toFixed(2) : +(beforeAdmin + admin).toFixed(2);
  // حساب الضريبة زي ما هو في الكود (قرار مؤقت — محمد لسه بيرد):
  //   'exclusive': الأساس = سعر العميل قبل الإداري + التأمين، والضريبة فوقه، والإجمالي = الفاتورة + الضريبة.
  //   'inclusive': الأساس = الفاتورة + التأمين، والإجمالي = الأساس ÷ (1 − النسبة) — اللي أرقامه بتقفل بيه.
  const vatMode = VAT_MODES.includes(c.vat_mode) ? c.vat_mode : DEFAULT_VAT_MODE;
  let vatBaseAmt, vat, total;
  if (vatMode === 'inclusive') {
    vatBaseAmt = +(invoiceBeforeVat + insurance).toFixed(2);
    const sp = vatSplit(vatBaseAmt, +vatPctR.value, 'inclusive');
    vat = sp.vat; total = sp.total;
  } else {
    // قرار محمد ٢٨ ديسمبر: الإداري جوّه الوعاء الضريبي — الوعاء = الإجمالي قبل الضريبة (سعر العميل + التأمين + الإداري)
    vatBaseAmt = vatBase === 'price' ? beforeAdmin : +invoiceBeforeVat.toFixed(2);
    vat = +(vatBaseAmt * +vatPctR.value).toFixed(2);
    total = +(invoiceBeforeVat + vat).toFixed(2);
  }

  // نصيب المالك — قرار محمد 282143390: سعر المورد بالظبط، وأي مكوّن «على المالك» بيتخصم منه
  // عمولة null (ناقص سعر مورد) ⇒ مفيش خصم عمولة من نصيب المالك — مايتحسبش على صفر مضلِّل
  // OWNER-80-OF-B (قرار ٢ يناير ٢٠٢٧): سعر المورد = الناولون B، والمالك بياخد **٨٠٪ × B** — مش B كامل.
  //   قبل كده ownerBase = supplier ⇒ owner_take = ١٠٠٬٠٠٠ على ناولون ١٠٠٬٠٠٠ (مستحق مالك غلط بـ٢٠٪).
  const _ownerPct = +((moneyRule && moneyRule.pct && moneyRule.pct.owner) || require('./pricelayer').ownerPct() || 0.8);
  const ownerBase = ownerShare === 'supplier_price' ? +(supplier * _ownerPct).toFixed(2) : (commission == null ? +beforeAdmin.toFixed(2) : +(beforeAdmin - commission).toFixed(2));
  const ownerTake = +Math.max(0, ownerBase - ownerBorne).toFixed(2);
  // الباقي لديزل والوكيل = اللي قبل الضريبة − المالك − التأمين (تمرير لشركة التأمين) − اللي ديزل متحمّلة
  // الباقي بيتحسب من نصيب المالك الأصلي (ownerBase): المكوّن اللي على المالك بيتخصم من نصيبه هو، ومابيزوّدش نصيب ديزل
  const dizelAndAgent = +(invoiceBeforeVat - ownerBase - insurance - dizelBorne).toFixed(2);

  const components = [
    { key: 'supplier_price', label: LABELS.supplier_price, value: +supplier.toFixed(2), source: supR.source },
    { key: 'road', label: LABELS.road, value: +roadR.value.toFixed(2), source: roadR.source },
    { key: 'detention', label: LABELS.detention, value: +detR.value.toFixed(2), source: detR.source },
    { key: 'extras', label: LABELS.extras, value: +exR.value.toFixed(2), source: exR.source },
    ...bearerRows,
    { key: 'commission', label: LABELS.commission, value: commission, source: commPctR.source, pct: +commPctR.value },
    // ٢٨ ديسمبر ٢٠٢٦ ٩:١٠م (محمد، عبر main): التأمين **مش بند على العميل بأي مسار** — بيتخصم من
    // حساب العربية في pricelayer. السطر بيفضل للعرض بقيمة صفر ومصدره معلّم، مش بيدخل السعر.
    { key: 'insurance', label: LABELS.insurance, value: 0, source: 'owner_account', mode: insMode },
    { key: 'admin', label: LABELS.admin, value: admin, source: adminPctR.source, pct: +adminPctR.value },
    { key: 'vat', label: LABELS.vat, value: vat, source: vatPctR.source, pct: +vatPctR.value },
  ];

  const priceSource = agreed != null ? 'agreed_offer' : (handPrice != null ? 'hand_price' : 'components');
  return {
    ok: supplier > 0 || agreed != null || handPrice != null,
    source: priceSource,
    agreed_price: agreed,
    hand_price: handPrice,
    components,
    supplier_price: +supplier.toFixed(2),
    commission, below_cost_loss: belowCostLoss, commission_pct: +commRate, commission_rate_nominal: +rate0, commission_step_pct: _step, commission_base: agreed != null ? 'agreed_offer' : (handPrice != null ? 'hand_price' : 'gross_up'), admin_included_in_price: adminIncluded,
    client_price: beforeAdmin,          // سعر العميل قبل الإداري (نفس معنى client_price في compute)
    admin, invoice_before_vat: invoiceBeforeVat, vat, total,
    owner_share: ownerShare, owner_take: ownerTake, dizel_and_agent: dizelAndAgent,
    insurance_reserve: insuranceReserve, money_rule: moneyRule ? { truck: moneyRule.truck, diff: moneyRule.diff, insurance_reserve: moneyRule.insurance_reserve, agent: moneyRule.agent, diesel: moneyRule.diesel, pct: moneyRule.pct } : null,
    client_borne: clientBorne, owner_borne: ownerBorne, dizel_borne: dizelBorne, bearers: bearersIn,
    insurance_mode: insMode, vat_mode: vatMode, vat_base: vatBase, vat_base_amount: vatBaseAmt,
    warnings,
  };
}

// ---- محوّل من نقلة محسوبة (compute) لمدخلات الدالة ----
// بيرجّع نفس مدخلات buildPrice من صف النقلة، عشان كل مسار (فاتورة/كشف/شاشة) ينده على دالة واحدة
// بدل ما يبني الأرقام بنفسه. اللي مالهوش خانة على النقلة (مصاريف التحميل) بيفضل undefined وبيتعلّم في warnings.
function fromOperation(o, ctx) {
  const op = o || {};
  const c = ctx || {};
  // ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: مفيش مسارين): نسبة الإداري من adminfee.rateFor — البيت الواحد.
  //   قبل كده: tripsplit.resolve(op.code).pct.admin_fee_pct، وtripsplit مثبّت على الحالة 'single'
  //   بينما adminfee بيمشي على default_case. دلوقتي الاتنين بيتبعوا نفس الإعداد.
  //   الوحدة كسر (0.03) زي ما rateFor بترجّعه — مفيش قسمة على ١٠٠.
  const adminPct = require('./adminfee').rateFor(op.code);
  return buildPrice({
    supplier_price: op.supplier_price != null ? +op.supplier_price : null,
    client_rate: op.client_rate != null ? +op.client_rate : (op.c_rate != null ? +op.c_rate : null),
    qty: op.qty != null ? +op.qty : (op.tons != null ? +op.tons : (op.qty_plan != null ? +op.qty_plan : null)),
    road: op.c_road != null ? +op.c_road : null,
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ١٢:٥٦ · بند ٦): فرق التحويلة مايدخلش الإضافات غير بموافقة العميل على السعر الجديد
    extras: (op.c_overnight != null || (op.c_div != null && String(op.c_div_approved || '').trim() === 'نعم')) ? +((+op.c_overnight || 0) + (String(op.c_div_approved || '').trim() === 'نعم' ? (+op.c_div || 0) : 0)).toFixed(2) : null,
    detention: op.c_det != null ? +op.c_det : null,
    // الأربع مكوّنات بمتحمّل (اتضافت على النقلة ٢٨ ديسمبر): مصاريف تحميل/تفريغ · عطلة تحميل/تفريغ
    loading_fee: op.loading_fee != null ? +op.loading_fee : null,
    unloading_fee: op.unloading_fee != null ? +op.unloading_fee : null,
    loading_detention: op.loading_detention != null ? +op.loading_detention : null,
    unloading_detention: op.unloading_detention != null ? +op.unloading_detention : null,
    // المتحمّل: أعمدة النقلة الأربعة الأول (اللي الشاشة بتكتبها)، وبعدها JSON عام لو موجود
    bearers: (() => {
      const out = {};
      try { const b = typeof op.component_bearers === 'string' ? JSON.parse(op.component_bearers) : op.component_bearers; if (b && typeof b === 'object') Object.assign(out, b); } catch (e) { require('./procsafe').note('swallowed_cache_bump', e, { where: 'clientprice.defaults' }); }
      for (const k of ['loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention']) {
        const v = op[k + '_bearer']; if (v != null && String(v).trim() !== '') out[k] = v;
      }
      return out;
    })(),
    insurance: op.ins_price != null ? +op.ins_price : null,
    commission_pct: op.commission_pct != null ? +op.commission_pct : null,
    agreed_price: agreedOfferPrice(op),
    hand_price: op.hand_price != null ? +op.hand_price : null,
    negotiated: op.negotiated === true || op.negotiated === 1 || op.negotiated === 'نعم',
    admin_pct: adminPct,
    vat_rate: op.c_vat_rate != null ? +op.c_vat_rate : null,
  }, Object.assign({ operation: op.code, client: op.client || op.client_code || null }, c));
}

// ---- المستويات التلاتة: كتابة/مسح ----
function setOverride(scope, ref, component, value, reason, u) {
  ensure();
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  if (!['trip', 'client'].includes(String(scope))) throw bad('النطاق يجب أن يكون trip أو client');
  if (!String(ref || '').trim()) throw bad('رقم النقلة أو كود العميل مطلوب');
  // ١ يناير ٢٠٢٧: commission_pct اتشال — العمولة بقت الباقي، مفيش نسبة تتظبط من هنا.
  if (!COMPONENTS.includes(String(component)) && !['admin_pct', 'vat_rate'].includes(String(component))) throw bad('مكوّن غير معروف: ' + component);
  const n = num(value);
  if (n == null || n < 0) throw bad('القيمة يجب أن تكون رقم صفر أو أكثر');
  const why = String(reason || '').trim().slice(0, 300);
  if (why.length < 5) throw bad('سبب التعديل مطلوب (٥ حروف على الأقل)');
  const by = (u && (u.username || u.name)) || 'system';
  const at = D.now();
  const before = overrideFor(scope, ref, component);
  D.db.prepare(`INSERT INTO price_component_override(scope,ref,component,value,reason,set_by,set_at) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(scope,ref,component) DO UPDATE SET value=excluded.value, reason=excluded.reason, set_by=excluded.set_by, set_at=excluded.set_at`)
    .run(String(scope), String(ref).trim(), String(component), n, why, by, at);
  try { D.audit(by, 'price_component_set', String(scope), String(ref), { component, before: before ? before.value : null, after: n, reason: why }); } catch (e) { console.error('clientprice audit:', e && e.message); }
  try { D.bump(); } catch (e) { require('./procsafe').note('swallowed_cache_bump', e, { where: 'clientprice.override' }); }
  return { ok: true, scope: String(scope), ref: String(ref).trim(), component, value: n, set_by: by, set_at: at };
}

function clearOverride(scope, ref, component, u) {
  ensure();
  const ex = overrideFor(scope, ref, component);
  if (!ex) return { ok: true, cleared: false };
  D.db.prepare('DELETE FROM price_component_override WHERE scope=? AND ref=? AND component=?').run(String(scope), String(ref), String(component));
  try { D.audit((u && u.username) || 'system', 'price_component_clear', String(scope), String(ref), { component, was: ex.value }); } catch (e) { console.error('clientprice audit:', e && e.message); }
  try { D.bump(); } catch (e) { require('./procsafe').note('swallowed_cache_bump', e, { where: 'clientprice.override' }); }
  return { ok: true, cleared: true };
}

function setDefaults(map, u) {
  const cur = settingsDefaults();
  const next = Object.assign({}, cur);
  for (const [k, v] of Object.entries(map || {})) {
    if (!COMPONENTS.includes(k) && !['admin_pct', 'vat_rate'].includes(k)) continue;   // ١ يناير ٢٠٢٧: commission_pct اتشال
    const n = num(v);
    if (n == null || n < 0) continue;
    next[k] = n;
  }
  D.setSetting('price_component_defaults', next);
  try { D.audit((u && u.username) || 'system', 'price_component_defaults', 'settings', 'price_component_defaults', { before: cur, after: next }); } catch (e) { require('./procsafe').note('swallowed_cache_bump', e, { where: 'clientprice.defaults' }); }
  return next;
}

module.exports = { agreedOfferPrice, COMPONENTS, BEARER_COMPONENTS, BEARERS, LABELS, OWNER_SHARES, INSURANCE_MODES, VAT_MODES, buildPrice, fromOperation, vatSplit, settingsBearers, resolveComponent, setOverride, clearOverride, setDefaults, settingsDefaults, ensure };
