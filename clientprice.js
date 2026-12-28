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
// تلات حاجات لسه قرارها عند محمد — الدالة بتاخدها **معاملات** مش قيم ثابتة:
//   owner_share   : 'supplier_price' (المالك ياخد سعره بالظبط) | 'price_minus_commission' (السلوك الحالي)
//   insurance_mode: 'buried' (القسط مدفون في الريت — قرار ٢١ ديسمبر) | 'line' (سطر صريح على الفاتورة)
//   loading       : مصاريف التحميل — مفيش لها خانة على النقلة لسه، فبتدخل كمدخل صريح (افتراضي ٠
//                   وبتتعلّم في missing لو صفر ومفيش مصدر متسجل — مش بتختفي في السكوت)
//
// ترتيب الحسم لكل مكوّن: تجاوز النقلة > مدخل النقلة > سياسة العميل > الإعدادات > الافتراضي.
// ============================================================================
const D = require('./db');

const COMPONENTS = ['supplier_price', 'road', 'detention', 'loading', 'commission', 'insurance', 'admin', 'vat'];
const LABELS = {
  supplier_price: 'سعر المورد', road: 'مصاريف الطريق', detention: 'العطلات', loading: 'مصاريف التحميل',
  commission: 'عمولة ديزل', insurance: 'التأمين', admin: 'المصاريف الإدارية', vat: 'الضرائب',
};
const OWNER_SHARES = ['supplier_price', 'price_minus_commission'];
const INSURANCE_MODES = ['buried', 'line'];
const DEFAULT_OWNER_SHARE = 'price_minus_commission';   // السلوك الحالي — بيتغيّر بقرار محمد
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
  } catch (e) { return null; }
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
  const supplier = +supR.value;
  if (!(supplier > 0)) warnings.push('سعر المورد مش مسجّل — سعر العميل مش هيتحسب على رقم مفترض');

  // (٢) مصاريف الطريق · (٣) العطلات · (٤) مصاريف التحميل — مدخلات على النقلة، وكل واحدة ليها المستويات التلاتة
  const roadR = resolveComponent('road', c, i.road, 0);
  const detR = resolveComponent('detention', c, i.detention, 0);
  const loadR = resolveComponent('loading', c, i.loading, 0);
  if (loadR.source === 'default' && !(loadR.value > 0)) warnings.push('مصاريف التحميل مالهاش خانة على النقلة ولا قيمة متسجلة — دخلت صفر صريح');

  // (٥) عمولة ديزل — نسبة على سعر المورد (قرار محمد)، والنسبة ليها التلات مستويات
  const commPctR = resolveComponent('commission_pct', c, i.commission_pct, require('./ratedefaults').DEFAULT_COMM_PCT);
  const commission = +(supplier * +commPctR.value).toFixed(2);

  // (٦) التأمين — مبلغ على النقلة، ووضعه (سطر صريح/مدفون) معامل
  const insR = resolveComponent('insurance', c, i.insurance, 0);
  const insurance = +insR.value;

  // (٧) المصاريف الإدارية — نسبة على سعر العميل قبل الإداري
  const adminPctR = resolveComponent('admin_pct', c, i.admin_pct, require('./pricelayer').settingsAdminPct());
  // (٨) الضرائب — نسبة
  const vatPctR = resolveComponent('vat_rate', c, i.vat_rate, (() => { try { return +((D.getSettings() || {}).vat_rate ?? 0.14); } catch (e) { return 0.14; } })());

  const beforeAdmin = +(supplier + roadR.value + detR.value + loadR.value + commission + (insMode === 'line' ? insurance : 0)).toFixed(2);
  const admin = +(beforeAdmin * +adminPctR.value).toFixed(2);
  const invoiceBeforeVat = +(beforeAdmin + admin).toFixed(2);
  const vatBaseAmt = vatBase === 'price' ? beforeAdmin : +(beforeAdmin + insurance).toFixed(2);
  const vat = +(vatBaseAmt * +vatPctR.value).toFixed(2);
  const total = +(invoiceBeforeVat + vat).toFixed(2);

  // نصيب المالك — معامل (قرار محمد لسه معلّق)
  const ownerTake = ownerShare === 'supplier_price' ? +supplier.toFixed(2) : +(beforeAdmin - commission).toFixed(2);

  const components = [
    { key: 'supplier_price', label: LABELS.supplier_price, value: +supplier.toFixed(2), source: supR.source },
    { key: 'road', label: LABELS.road, value: +roadR.value.toFixed(2), source: roadR.source },
    { key: 'detention', label: LABELS.detention, value: +detR.value.toFixed(2), source: detR.source },
    { key: 'loading', label: LABELS.loading, value: +loadR.value.toFixed(2), source: loadR.source },
    { key: 'commission', label: LABELS.commission, value: commission, source: commPctR.source, pct: +commPctR.value },
    { key: 'insurance', label: LABELS.insurance, value: +insurance.toFixed(2), source: insR.source, mode: insMode },
    { key: 'admin', label: LABELS.admin, value: admin, source: adminPctR.source, pct: +adminPctR.value },
    { key: 'vat', label: LABELS.vat, value: vat, source: vatPctR.source, pct: +vatPctR.value },
  ];

  return {
    ok: supplier > 0,
    components,
    supplier_price: +supplier.toFixed(2),
    commission, commission_pct: +commPctR.value, commission_base: 'supplier_price',
    client_price: beforeAdmin,          // سعر العميل قبل الإداري (نفس معنى client_price في compute)
    admin, invoice_before_vat: invoiceBeforeVat, vat, total,
    owner_share: ownerShare, owner_take: ownerTake,
    insurance_mode: insMode, vat_base: vatBase, vat_base_amount: vatBaseAmt,
    warnings,
  };
}

// ---- محوّل من نقلة محسوبة (compute) لمدخلات الدالة ----
// بيرجّع نفس مدخلات buildPrice من صف النقلة، عشان كل مسار (فاتورة/كشف/شاشة) ينده على دالة واحدة
// بدل ما يبني الأرقام بنفسه. اللي مالهوش خانة على النقلة (مصاريف التحميل) بيفضل undefined وبيتعلّم في warnings.
function fromOperation(o, ctx) {
  const op = o || {};
  const c = ctx || {};
  let adminPct = null;
  // pct.admin_fee_pct كسر (0.03) زي ما pricelayer بيرجّعه — مفيش قسمة على ١٠٠ هنا
  try { const rv = require('./tripsplit').resolve(op.code); adminPct = (+rv.pct.admin_fee_pct || 0); } catch (e) { adminPct = null; }
  return buildPrice({
    supplier_price: op.supplier_price != null ? +op.supplier_price : null,
    road: op.c_road != null ? +op.c_road : null,
    detention: op.c_det != null ? +op.c_det : null,
    loading: op.loading_fee != null ? +op.loading_fee : null,   // مفيش عمود لسه — لو اتضاف بيتقرا من هنا
    insurance: op.ins_price != null ? +op.ins_price : null,
    commission_pct: op.commission_pct != null ? +op.commission_pct : null,
    admin_pct: adminPct,
    vat_rate: op.c_vat_rate != null ? +op.c_vat_rate : null,
  }, Object.assign({ operation: op.code, client: op.client || op.client_code || null }, c));
}

// ---- المستويات التلاتة: كتابة/مسح ----
function setOverride(scope, ref, component, value, reason, u) {
  ensure();
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  if (!['trip', 'client'].includes(String(scope))) throw bad('النطاق لازم يكون trip أو client');
  if (!String(ref || '').trim()) throw bad('رقم النقلة أو كود العميل مطلوب');
  if (!COMPONENTS.includes(String(component)) && !['commission_pct', 'admin_pct', 'vat_rate'].includes(String(component))) throw bad('مكوّن غير معروف: ' + component);
  const n = num(value);
  if (n == null || n < 0) throw bad('القيمة لازم تكون رقم صفر أو أكتر');
  const why = String(reason || '').trim().slice(0, 300);
  if (why.length < 5) throw bad('سبب التعديل مطلوب (٥ حروف على الأقل)');
  const by = (u && (u.username || u.name)) || 'system';
  const at = D.now();
  const before = overrideFor(scope, ref, component);
  D.db.prepare(`INSERT INTO price_component_override(scope,ref,component,value,reason,set_by,set_at) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(scope,ref,component) DO UPDATE SET value=excluded.value, reason=excluded.reason, set_by=excluded.set_by, set_at=excluded.set_at`)
    .run(String(scope), String(ref).trim(), String(component), n, why, by, at);
  try { D.audit(by, 'price_component_set', String(scope), String(ref), { component, before: before ? before.value : null, after: n, reason: why }); } catch (e) { console.error('clientprice audit:', e && e.message); }
  try { D.bump(); } catch (e) { /* لا */ }
  return { ok: true, scope: String(scope), ref: String(ref).trim(), component, value: n, set_by: by, set_at: at };
}

function clearOverride(scope, ref, component, u) {
  ensure();
  const ex = overrideFor(scope, ref, component);
  if (!ex) return { ok: true, cleared: false };
  D.db.prepare('DELETE FROM price_component_override WHERE scope=? AND ref=? AND component=?').run(String(scope), String(ref), String(component));
  try { D.audit((u && u.username) || 'system', 'price_component_clear', String(scope), String(ref), { component, was: ex.value }); } catch (e) { console.error('clientprice audit:', e && e.message); }
  try { D.bump(); } catch (e) { /* لا */ }
  return { ok: true, cleared: true };
}

function setDefaults(map, u) {
  const cur = settingsDefaults();
  const next = Object.assign({}, cur);
  for (const [k, v] of Object.entries(map || {})) {
    if (!COMPONENTS.includes(k) && !['commission_pct', 'admin_pct', 'vat_rate'].includes(k)) continue;
    const n = num(v);
    if (n == null || n < 0) continue;
    next[k] = n;
  }
  D.setSetting('price_component_defaults', next);
  try { D.audit((u && u.username) || 'system', 'price_component_defaults', 'settings', 'price_component_defaults', { before: cur, after: next }); } catch (e) { /* لا */ }
  return next;
}

module.exports = { COMPONENTS, LABELS, OWNER_SHARES, INSURANCE_MODES, buildPrice, fromOperation, resolveComponent, setOverride, clearOverride, setDefaults, settingsDefaults, ensure };
