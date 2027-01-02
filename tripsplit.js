'use strict';
// ============================================================================
// tripsplit.js — واجهة عرض لحساب النقلة.
// 2026-12-21 (قرار محمد ١٩ ديسمبر — ٨٧٪ مالك · ٨٪ شركة · ٥٪ وكيل · التأمين قبل التوزيع):
//   الملف ده مبقتش فيه أي نسبة ولا أي رقم. كل الأرقام من pricelayer.splitPrice،
//   والملف بقى طبقة عرض بس (سطور + نصوص) عشان /api/trip-split وشاشة فلوس العربية
//   يفضلوا شغالين بنفس الشكل القديم.
//
//   القديم (٤٪ إداري · ٧٪ هامش · ٢٪ وكيل) كان بيدي: عربية ٩٣٪ · ديزل ٩٪ · وكيل ٢٪.
//   الجديد: عربية ٨٧٪ · ديزل ٨٪ (٣٪ إداري + ٥٪ عمولة) · وكيل ٥٪.
// ============================================================================
const D = require('./db');
const PL = require('./pricelayer');

const pct100 = (v) => Math.round((+v || 0) * 10000) / 100;
// الافتراضيات للعرض فقط — مقروءة من pricelayer (مصدر النسب الوحيد)
const DEFAULTS = (() => {
  const r = PL.ratesFor('single');
  return { admin_fee_pct: pct100(r.admin_pct), diesel_margin_pct: pct100(r.comm_pct), agent_commission_pct: pct100(r.agent_pct) };
})();

// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 318119615 «النسب في الإعدادات وأقدر أغير نسب كل نقلة»):
//   نسبة التأمين بقت جزء من تجاوز النقلة زي العمولة — عشان الـ٢٠٪ (٧٪ + ١٣٪) تتظبط لكل نقلة لوحدها.
const KEYS = ['admin_fee_pct', 'diesel_margin_pct', 'agent_commission_pct', 'insurance_reserve_pct'];
const LABELS = {
  base: { ar: 'الوعاء بعد التأمين', en: 'Base after insurance' },
  insurance: { ar: 'قسط التأمين', en: 'Insurance premium' },
  admin_fee: { ar: 'مصاريف إدارية', en: 'Administrative fee' },
  client_account: { ar: 'حساب العميل', en: 'Customer account' },
  diesel_margin: { ar: 'عمولة ديزل', en: 'Diesel commission' },
  truck_take: { ar: 'اللي العربية بتاخده', en: 'Truck take' },
  agent_commission: { ar: 'عمولة الوكيل', en: 'Agent commission' },
  diesel_net: { ar: 'صافي ديزل', en: 'Diesel net' },
  owner_insurance: { ar: 'تأمين (مسجّل فوق حساب المالك — مش متحمّله)', en: 'Insurance (recorded above the owner account — not charged)' },
  owner_net: { ar: 'صافي مبلغ المالك', en: 'Owner net' },
};
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = (x) => (x == null || x === '' ? 0 : +x);   // SPLIT-SINGLE-SOURCE: قراءة مدخلات النقلة بنفس طريقة compute

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS op_split(
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
    admin_fee_pct REAL, diesel_margin_pct REAL, agent_commission_pct REAL,
    reason TEXT, set_by TEXT, set_at TEXT)`);
  // عمود تجاوز نسبة التأمين + المبلغ المحجوز وقت الحفظ (عشان الدفتر يقراه من غير ما يحسب القسمة تاني)
  try { const c0 = new Set(D.db.prepare('PRAGMA table_info(op_split)').all().map((c) => c.name));
    if (!c0.has('insurance_reserve_pct')) D.db.exec('ALTER TABLE op_split ADD COLUMN insurance_reserve_pct REAL');
    // OWNER-PCT-SNAPSHOT (أمر main ٢ يناير ٢٠٢٧): الخمس نسب كلها بتتجمّد — نسبة المالك كانت الوحيدة الناقصة،
    //   فتغيير truck_pct بعدين كان بيغيّر توزيع نقلة مقفولة. العمود الجديد بيحفظ نسبة وقت القفل.
    if (!c0.has('owner_pct')) D.db.exec('ALTER TABLE op_split ADD COLUMN owner_pct REAL');
    // INS-RESERVED-DERIVED (قرار محمد ١ يناير ٢٠٢٧ عبر main): العمود بيتشال — المصدر الوحيد للمبلغ pricelayer.splitPrice
    if (c0.has('insurance_reserved')) { try { D.db.exec('ALTER TABLE op_split DROP COLUMN insurance_reserved'); } catch (e1) { require('./procsafe').note('swallowed_write', e1, { where: 'tripsplit.js:51' }); } }
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'tripsplit.js:51' }); }
  // COMMISSION-PER-ORDER-OVERRIDE (قرار محمد 281954815 · ٢٨ ديسمبر ٢٠٢٦): أساس العمولة يتعدل على النقلة كمان،
  // فوق أساس الإعدادات. العمود بيتضاف للجداول اللي اتعملت قبل كده (ALTER آمن ومش بيمسح أي صف).
  try { const cols = new Set(D.db.prepare('PRAGMA table_info(op_split)').all().map((c) => c.name)); if (!cols.has('commission_base')) D.db.exec('ALTER TABLE op_split ADD COLUMN commission_base TEXT'); } catch (e) { console.error('tripsplit ensure commission_base:', e && e.message); }
  ready = true;
}

// النسب الحالية للنقلة الفردية — من pricelayer
function cfg() {
  const r = PL.ratesFor('single');
  // NO-HARDCODED-RATE: الافتراضي من ratedefaults — مفيش ٠٫١٣ مكتوبة هنا.
  let insPct = require('./ratedefaults').DEFAULT_INSURANCE_RESERVE_PCT; try { insPct = +PL.insuranceReservePct(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:62' }); }
  return { admin_fee_pct: r.admin_pct, diesel_margin_pct: r.comm_pct, agent_commission_pct: r.agent_pct, insurance_reserve_pct: insPct };
}

// تعديل النسب من شاشة trip-split بيكتب في نفس مكان pricelayer (pricing.sales_layer.cases.single)
// — مفيش إعداد تاني للفلوس.
function saveCfg(pct) {
  const st = D.getSettings() || {};
  const pricing = Object.assign({}, st.pricing || {});
  const layer = Object.assign({}, pricing.sales_layer || {});
  const cases = Object.assign({}, layer.cases || {});
  const single = Object.assign({}, cases.single || {});
  // 2026-12-26 (قرار محمد 268626004): نسبة الرسوم الإدارية مصدرها settings.admin_fee_pct.
  // ممنوع نثبّتها في cases.single.admin_pct لمجرد إن حد عدّل العمولة أو الوكيل — كده الإعداد مايبقاش له أثر.
  // بنكتبها في cases بس لو جاية قيمة مختلفة فعلاً عن الإعداد (تجاوز مقصود لحالة «فردية»).
  // 2026-12-27 (قرار محمد عبر Main): نسبة الرسوم الإدارية مالهاش كتابة من هنا. المسار الوحيد /api/settings/admin-fee.
  { const _eff = PL.settingsAdminPct ? PL.settingsAdminPct() : NaN;
    if (pct.admin_fee_pct != null && Math.abs(r2(pct.admin_fee_pct) - r2(_eff)) > 1e-9) {
      const e = new Error('نسبة الرسوم الإدارية مابتتعدلش من شاشة تقسيم النقلة — المسار الوحيد /api/settings/admin-fee (المالك ومدير الحسابات). مفيش أي حاجة اتغيرت.');
      e.status = 400; e.code = 'ADMIN_FEE_SINGLE_PATH'; throw e;
    } }
  // COMMISSION-SETTINGS (قرار محمد 281954815 · ٢٨ ديسمبر ٢٠٢٦): نسبة العمولة بقت إعداد المالك في شاشة الإعدادات
  // (settings.commission_pct). ممنوع تتكتب في cases.single.comm_pct وهي متسجلة في الإعداد — كده الإعداد مايبقاش له أثر.
  // لو الإعداد مش متسجل، بنكتب في الحالة زي القديم بالحرف.
  if (PL.settingsCommissionPct && PL.settingsCommissionPct() != null) delete single.comm_pct;
  else single.comm_pct = r2(pct.diesel_margin_pct);
  single.agent_pct = r2(pct.agent_commission_pct);
  cases.single = single;
  layer.cases = cases;
  pricing.sales_layer = layer;
  D.setSetting('pricing', pricing);
  return cfg();
}

// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): نسبة تأمين على المالك + أساسها — إعداد واحد، بيتعدل من شاشة الإعدادات.
function insuranceCfg() { const c = PL.ownerInsuranceCfg(); return { pct: c.pct, base: c.base }; }
function saveInsurance(v) {
  const st = D.getSettings() || {};
  const pricing = Object.assign({}, st.pricing || {});
  const layer = Object.assign({}, pricing.sales_layer || {});
  if (v && v.pct != null) layer.insurance_pct = Math.round((+v.pct) * 10000) / 10000;   // نسبة، مش فلوس — مفيش تقريب قرشين
  if (v && v.base != null) layer.insurance_base = String(v.base) === 'cargo' ? 'cargo' : 'trip';
  pricing.sales_layer = layer;
  D.setSetting('pricing', pricing);
  return insuranceCfg();
}

// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد عبر main): نسب التوزيع بتتجمّد على النقلة ساعة اتفاق السعر.
//   قبل القفل المالي: الصف بيتكتب/بيتحدّث بالنسب الحالية. بعد «مقفلة مالياً»: الصف مايتغيّرش.
// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد 257578153): «أول دفعة» = صف للنقلة دي في أي من التلاتة.
function hasFirstPayment(operation, dbh) {
  const op = String(operation || '');
  if (!op) return false;
  // ٢٦ ديسمبر ٢٠٢٦ (مراجعة كلود — بند ٢): الفشل مايفتحش القفل.
  //   • جدول مش موجود = مفيش دفعة من النوع ده (سماح مقصود — بعض القواعد مالهاش bol_payments).
  //   • أي فشل قراءة تاني = «مش عارف» ⇒ بنرميه، والمستدعي بيعامله كأن فيه دفعة (server.js:706).
  const DBH = dbh || D.db;
  const has = (sql, ...a) => {
    try { const r = DBH.prepare(sql).get(...a); return !!(r && Number(r.c) > 0); }
    catch (e) {
      if (/no such table/i.test(String((e && e.message) || e))) return false;
      throw e;
    }
  };
  // DEPOSIT-LOCKS-SUPPLIER-PRICE (٢ يناير ٢٠٢٧): القفل كان بيعدّ **أي صف** — حتى الملغي.
  //   فدفعة اتلغت (والقيد بتاعها اتقفل) كانت بتسيب النقلة مقفولة للأبد: مفيش تعديل سعر ⇒ مفيش بوليصة.
  //   القاعدة نفسها ما اتغيّرتش (أول دفعة سارية = قفل)، اللي اتغيّر إن الملغي مابقاش دفعة.
  // NO-SWALLOW (أمر main ٢ يناير ٢٠٢٧): catch بيرجّع false كان بيبلع أي خطأ قاعدة ويسيب القفل
  //   يتفتح بصمت. بقى: «الجدول مش موجود» بس هو اللي بيرجّع false، وأي خطأ تاني بيتسجل ويترمي.
  const hasCol = (tbl, col) => { try { return DBH.prepare('PRAGMA table_info(' + tbl + ')').all().some((c) => String(c.name) === col); } catch (e) { if (/no such table/i.test(String((e && e.message) || e))) return false; require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:130' }); throw e; } };
  if (has("SELECT COUNT(*) c FROM deposit_receipts WHERE operation=? AND COALESCE(void_at,'')='' AND COALESCE(status,'')<>'ملغاة'", op)) return true;
  if (has("SELECT COUNT(*) c FROM bol_payments WHERE operation=? AND COALESCE(voided_at,'')=''", op)) return true;
  // invoice_payments.voided_at بيتضاف في فرع التخصيص؛ لو العمود مش موجود (قاعدة قديمة) بنرجع للعدّ الكامل = قفل آمن.
  if (hasCol('invoice_payments', 'voided_at')
    ? has('SELECT COUNT(*) c FROM invoice_payments p JOIN invoices i ON i.invoice_no=p.invoice_no WHERE i.op_code=? AND p.voided_at IS NULL', op)
    : has('SELECT COUNT(*) c FROM invoice_payments p JOIN invoices i ON i.invoice_no=p.invoice_no WHERE i.op_code=?', op)) return true;
  return false;
}

function freezeRates(operation, opts) {
  ensure();
  const o = opts || {};
  const op = (() => { try { return D.db.prepare('SELECT code, c_rate, agreed_price, status, truck, s_rate FROM operations WHERE code=?').get(String(operation || '')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:135' }); return null; } })();
  if (!op) return { ok: false, reason: 'no-operation' };
  if (!(Number(op.c_rate) > 0 || Number(op.agreed_price) > 0)) return { ok: true, skipped: 'no-price' };
  // النسب المتجمّدة ماتتعادش قراءتها أبدًا: لو فيه صف، مفيش أي كتابة (تغيير السعر بيغيّر المبالغ بس).
  const ex = (() => { try { return D.db.prepare('SELECT id FROM op_split WHERE operation=?').get(String(op.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:139' }); return null; } })();
  if (ex) return { ok: true, skipped: 'exists' };
  const c = cfg();
  // ٢٨ ديسمبر ٢٠٢٦ (محمد ٨:٥٩م): «ديزل ٧٪ · الوكيل ٣٪ · المنفّذ ٩٠٪». عمولة الوكيل بتتجمّد **صفر**
  // لو مفيش وكيل على النقلة (مفيش وكيل على العربية) — عشان المنفّذ ياخد الباقي كامل (١٠٥٠٠ ⇒ ٩٧٦٥)،
  // ولو فيه وكيل بتتجمّد ٣٪ (١٠٥٠٠ ⇒ ٩٤٥٠). النسبة نفسها من الإعدادات المالية.
  const _ag = (() => { try { const t = D.db.prepare('SELECT agent FROM trucks WHERE code=?').get(String(op.truck || '')); return t && String(t.agent || '').trim(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:145' }); return ''; } })();
  const _agentPct = _ag ? c.agent_commission_pct : 0;
  const why = o.by ? ('اتفاق سعر — ' + String(o.by).slice(0, 60)) : 'اتفاق سعر';
  // SPLIT-ROW-STORES-ALL-PCTS (١ يناير ٢٠٢٧، أمر main): القفل كان بيكتب ٣ نسب ويسيب عمودين التأمين NULL —
  //   ٢٨٢ صف على التيست كده، فاليومية مالقيتش تأمين تقيده. النسبة والمبلغ من **نفس مصدر moneyrule**:
  //   الأساس B = سعر المالك ÷ نسبة المالك، والمحجوز = B × نسبة التأمين (مش سعر المورد × النسبة).
  const _supF = +op.s_rate || 0;   // سعر المورد على operations عمود `s_rate` (مفيش supplier_price)
  const _ownF = PL.ownerPct();   // MONEY-KEYS: نسبة المالك بتتقرا من بيتها (pricelayer) مش من الإعدادات هنا
  const _BF = _supF > 0 ? +_supF.toFixed(2) : 0;   // B-IS-INPUT (٢ يناير ٢٠٢٧): B = سعر المورد نفسه، مش مقسوم على نسبة المالك
  const _insPctF = +c.insurance_reserve_pct || 0;
  D.db.prepare('INSERT INTO op_split(operation, admin_fee_pct, diesel_margin_pct, agent_commission_pct, insurance_reserve_pct, owner_pct, reason, set_by, set_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(operation) DO UPDATE SET admin_fee_pct=excluded.admin_fee_pct, diesel_margin_pct=excluded.diesel_margin_pct, agent_commission_pct=excluded.agent_commission_pct, insurance_reserve_pct=excluded.insurance_reserve_pct, owner_pct=excluded.owner_pct, reason=excluded.reason, set_by=excluded.set_by, set_at=excluded.set_at')
    
    .run(String(op.code), c.admin_fee_pct, c.diesel_margin_pct, _agentPct, _insPctF, _ownF, why, String(o.by || 'system').slice(0, 60), new Date().toISOString());
  return { ok: true, frozen: { admin_fee_pct: c.admin_fee_pct, diesel_margin_pct: c.diesel_margin_pct, agent_commission_pct: _agentPct, insurance_reserve_pct: _insPctF, owner_pct: _ownF, agent_on_trip: !!_ag } };
}

function overrideOf(operation) {
  ensure();
  try { return D.db.prepare('SELECT * FROM op_split WHERE operation=?').get(String(operation || '')) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:156' }); return null; }
}

// النسب الفعلية للنقلة: الـoverride لو موجود، وإلا pricelayer
function resolve(operation) {
  const base = cfg();
  const ov = overrideOf(operation);
  const out = { source: ov ? 'trip' : 'settings', operation: String(operation || '') || null, override: null, pct: {} };
  for (const k of KEYS) out.pct[k] = ov && ov[k] != null ? +ov[k] : base[k];
  out.pct_text = Object.fromEntries(KEYS.map((k) => [k, pct100(out.pct[k])]));
  // أساس العمولة: تجاوز النقلة (لو متسجل وقيمة معروفة) > إعداد المالك في شاشة الإعدادات
  const _ovBase = ov && ov.commission_base != null ? String(ov.commission_base) : '';
  out.basis = PL.COMMISSION_BASES.includes(_ovBase) ? _ovBase : PL.commissionBaseCfg();
  out.basis_source = PL.COMMISSION_BASES.includes(_ovBase) ? 'trip' : 'settings';
  if (ov) out.override = { reason: ov.reason || null, set_by: ov.set_by || null, set_at: ov.set_at || null, commission_base: ov.commission_base || null };
  return out;
}

// ---------------------------------------------------------------------------
// SPLIT-SINGLE-SOURCE (أمر main ٢٨ ديسمبر ٢٠٢٦): نفس النقلة كان ليها مجموعتين أرقام توزيع حسب المسار —
//   compute بيمرّر سعر المورد والعمولة من الدالة الواحدة، وشاشة /api/trip-split كانت بتحسب من السعر
//   اللي جاي في الكويري بس (من غير سعر المورد) فالعربية تطلع ٥٧٬٥٤٩٫٣٣ بدل ٤٩٬٥٠٠.
//   القرار: دالة توزيع واحدة ومدخلات واحدة، ومن غير مدخلات كافية → رفض صريح (مش حساب بأرقام ناقصة).
// ---------------------------------------------------------------------------

// النقلة المحسوبة (compute) — المصدر الوحيد لمدخلات التوزيع
function computedOp(operation) {
  const op = String(operation || '');
  if (!op) return null;
  try {
    const C = require('./compute');
    const maps = (C.computeAll() || {}).maps;
    return (maps && maps.ops && maps.ops.get(op)) || null;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:189' }); return null; }
}

// توزيع النقلة من مدخلاتها المحسوبة — نداء واحد لـpricelayer، مفيش حساب فلوس هنا.
// نفس مدخلات compute بالحرف: السعر = سعر العميل + التأمين، والتكلفة = سعر المورد لما أساس العمولة
// «سعر المورد»، والعمولة رقم الدالة الواحدة (clientprice) لو موجود.
function splitOf(o, rvIn) {
  const op = o || {};
  if (!op.code) return { ok: false, code: 'NO_OPERATION', message: 'التوزيع يحتاج نقلة محسوبة (كود النقلة ناقص)' };
  // CURRENCY_MISMATCH (قرار محمد ١ يناير ٢٠٢٧): نفس حارس pricelayer هنا كمان — الحارس في المحرك
  //   واحد (pricelayer.currencyConflict)، وده بيمنع أي مسار يوصل للتوزيع قبل ما يعدّي عليه.
  {
    const _cf = PL.currencyConflict(op.code);
    if (_cf) return { ok: false, code: 'CURRENCY_MISMATCH', currency: _cf.currency, s_currency: _cf.s_currency, message: _cf.message };
  }
  if (!(N(op.client_price) > 0)) return { ok: false, code: 'NO_CLIENT_PRICE', message: 'النقلة ' + op.code + ' مالهاش سعر عميل محسوب — التوزيع مابيتحسبش بمدخلات ناقصة' };
  const r = rvIn || resolve(op.code);
  const basis = r.basis || 'client';
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285165102): التأمين مابيدخلش أي وعاء — السعر هو سعر العميل المتفق زي ما هو،
  // والقسط بيتعدى لوحده كمعامل (مدفون في السعر، مش مضاف عليه).
  const price = r2(N(op.client_price));
  const insPrice = N(op.ins_price) > 0 ? r2(N(op.ins_price)) : 0;
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): العربية بتاخد سعرها المتفق **بالظبط** مهما كان أساس العمولة،
  // فسعر المورد بيتمرر دايمًا كتكلفة — التقسيم بيحسب منه نصيب العربية والباقي لديزل.
  const cost = N(op.supplier_price) || null;
  if (basis === 'supplier' && !(cost > 0)) return { ok: false, code: 'NO_SUPPLIER_PRICE', message: 'أساس العمولة «سعر المورد» والنقلة ' + op.code + ' مالهاش سعر مورد — التوزيع مابيتحسبش بمدخلات ناقصة' };
  // INS-OVERRIDE-KEY (١ يناير ٢٠٢٧، أمر main): كان بيبعت المفتاح `insurancePct`، وmoneyrule.cfg بيقرا
//   `insurance_reserve_pct` (أو ins_reserve) — فالتجاوز على نقلة معيّنة كان بيتبني ويتبعت ويضيع.
//   بنبعت الاسمين: اللي cfg بيقراه، والقديم زي ما هو.
  const ovp = r.source === 'trip' ? { admin_pct: r.pct.admin_fee_pct, comm_pct: r.pct.diesel_margin_pct, agent_pct: r.pct.agent_commission_pct, insurance_reserve_pct: r.pct.insurance_reserve_pct, insurancePct: r.pct.insurance_reserve_pct } : null;
  const commGiven = (Array.isArray(op.cp_components) && op.cp_components.length && op.commission_amt != null) ? N(op.commission_amt) : null;
  // حالة التأمين من بيانات النقلة: فيه شركة تأمين ⇒ القسط مستحق لها (برّه نصيب ديزل)، مفيش ⇒ تأمين ديزل نفسه.
  const insToInsurer = !!(op.ins_company && String(op.ins_company).trim());
  // ٢٨ ديسمبر ٢٠٢٦: أجر النقل لوحده = سعر العميل − الإضافات (نفس مفردات clientprice.js:188) — عشان
  // الإداري يتحسب على النقل بس في المحركين ويقفلوا على نفس الرقم بالقرش.
  const _EXTRA_KEYS = ['road', 'detention', 'extras', 'loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention'];
  const _extrasSum = +((Array.isArray(op.cp_components) ? op.cp_components : []).reduce((a, x) => a + (_EXTRA_KEYS.indexOf(String(x && x.key)) >= 0 ? (N(x.value) || 0) : 0), 0)).toFixed(2);
  const _adminBase = +((price - _extrasSum) > 0 ? +(price - _extrasSum).toFixed(2) : price);
  // EXPENSES-ON-CLIENT: المصاريف المعتمدة على النقلة اللي مسؤولها «على العميل» — بتتضاف على إجماليه (مش بتتخصم من حد)
  const _truckExp = (() => {
    try {
      const r = D.db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM expenses WHERE operation=? AND status='معتمد' AND trim(COALESCE(bearer,''))='على العميل'").get(String(op.code));
      return Math.round((+(r && r.s) || 0) * 100) / 100;
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:237' }); return 0; }
  })();
  return PL.splitPrice(price, 'single', cost, insPrice, ovp, { cargoValue: N(op.declared_value), ownerExpenses: _truckExp, commissionBase: basis, commissionAmount: commGiven, operation: op.code, insuranceToInsurer: insToInsurer, adminBase: _adminBase, insurancePct: (r.source === 'trip' ? r.pct.insurance_reserve_pct : undefined) });
}

// تحويل نتيجة pricelayer لشكل العرض — مكان واحد بس، مفيش نسخة تانية منه
function calcFromSplit(s, pctObj) {
  const p = pctObj || cfg();
  // ٢٩ ديسمبر ٢٠٢٦ (قاعدة الفلوس): النسب الفعلية = المبلغ ÷ سعر العميل. هي دي اللي الشاشة بتعرضها،
  // مش النسب القديمة (٣٪/٧٪/٢٪) اللي بقت مجرد إعدادات مش وصفة للقسمة.
  const _pr = +s.price > 0 ? +s.price : 0;
  const _pctOf = (v) => (_pr > 0 ? Math.round((+v || 0) / _pr * 10000) / 100 : 0);
  let _mk = null, _ins = null, _insMode = 'percent', _insFixed = 0;
  try { _insMode = require('./pricelayer').insuranceMode(); _insFixed = require('./pricelayer').insuranceFixedAmount(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:229' }); }
  try { _mk = Math.round(+require('./pricelayer').clientMarkupPct() * 10000) / 100; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:230' }); _mk = null; }
  try { _ins = Math.round(+require('./pricelayer').insuranceReservePct() * 10000) / 100; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:231' }); _ins = null; }
  const _tr = +s.cost_budget > 0 ? +s.cost_budget : 0;
  const _pctOfTruck = (v) => (_tr > 0 ? Math.round((+v || 0) / _tr * 10000) / 100 : 0);
  const eff = {
    markup_pct: _mk, ins_reserve_pct: _ins, insurance_mode: _insMode, insurance_fixed_amount: _insFixed,
    admin_pct: _pctOf(s.admin),
    agent_setting_pct: _pctOfTruck(s.agent),          // نسبة الوكيل من سعر العربية (زي القاعدة)
    truck_pct: _pctOf(s.cost_budget),
    // DIESEL-PCT-DISPLAY (أمر main ٢ يناير ٢٠٢٧): النسبة المعروضة = صافي ديزل ÷ B (٨٪)،
    //   مش (comm − الإداري) اللي كانت بتطلع ٥٪. الحساب نفسه ما اتغيّرش — العرض بس.
    diesel_pct: _pctOf(s.diesel_net != null ? s.diesel_net : ((+s.comm || 0) - (+s.admin || 0))),
    diesel_plus_admin_pct: _pctOf(s.dizel_take),      // اللي ديزل بتقبضه فعلًا
    insurance_pct: _pctOf(s.insurance_reserved || 0),
  };
  return {
    price: r2(s.price),
    insurance: r2(s.insurance),
    base: r2(s.base),
    admin_fee: r2(s.admin),
    // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): العميل بيدفع السعر + الإداري (الإداري فوق السعر، مش جوّاه)
    client_account: r2(s.invoice),
    // ٣١ ديسمبر ٢٠٢٦ (قرار main): diesel_margin = **عمولة القاعدة** (النسبة × سعر العميل)،
    // وdiesel_net = الباقي بعد كل الخصومات. كان الاتنين بنفس الرقم وده كان بيخلي
    // التيستات تقيس حاجة غير اللي اسمها بيقولها.
    diesel_margin: (() => {
      // النسبة بتيجي أحيانًا كسر (0.10) وأحيانًا بالمئة (10) — بنوحّدها قبل الضرب.
      const raw = +p.diesel_margin_pct || 0;
      const frac = raw > 1 ? raw / 100 : raw;
      return r2((+s.price || 0) * frac);
    })(),
    truck_take: r2(s.cost_budget),
    // ٢ يناير ٢٠٢٧ (قرار محمد عبر main): التأمين **مش بيتخصم** من مبلغ المالك. السطر ده عرض بس —
    //   بيتسجل فوق حساب المالك كتكلفة ميتحاسبش عليها، والمالك بياخد نصيبه كامل (owner_net تحت).
    //   كان قبل كده: owner_net = cost_budget − owner_insurance (٨٠٬٠٠٠ − ١٬٩٠٠ = ٧٨٬١٠٠) — المسار ده اتشال.
    owner_insurance: r2(s.owner_insurance || 0), owner_insurance_charged: 0,
    owner_net: r2(s.owner_net != null ? s.owner_net : s.cost_budget),
    insurance_pct: s.insurance_pct || 0,
    insurance_base: s.insurance_base || 'trip',
    agent_commission: r2(s.agent),
    diesel_net: r2(s.dizel_take),
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد «حذر وسجل»): تحذير السعر تحت التكلفة بيرجع مع النتيجة للشاشة — مش منع
    warn: s.warn || null,
    // مواصفة محمد ٢٨ ديسمبر: تحذير الحد الأدنى لنصيب ديزل (٨٪ × P) — الطلب بيكمل، التحذير للمراجعة
    warn_min_diesel: s.warn_min_diesel || null, insurance_reserved: s.insurance_reserved != null ? r2(s.insurance_reserved) : 0,
    // حالة القسط: 'insurer' (مستحق لشركة التأمين) أو 'dizel' (تأمين ديزل نفسه)
    insurance_bearer: s.insurance_bearer || null,
    pct: { admin_fee_pct: pct100(s.admin_pct), diesel_margin_pct: pct100(s.comm_pct), agent_commission_pct: pct100(s.agent_pct) },
    commission_base: s.comm_base_kind || null, commission_base_amount: s.comm_base != null ? r2(s.comm_base) : null, commission_base_fallback: s.comm_base_fallback || null,
    // ٢٩ ديسمبر ٢٠٢٦ (قاعدة الفلوس — moneyrule.js، تصحيح محمد 302543473 · 302548727): النص بقى وصف القاعدة الشغالة.
    //   مفيش تسميات قديمة (٣٪/٧٪/٢٪) — النسب المعروضة هي الفعلية من المبالغ نفسها.
    rule: 'سعر العميل = سعر العربية + ' + eff.markup_pct + '٪ · من الفرق: تأمينات ' + (_insMode === 'fixed' ? 'مبلغ ثابت ' + _insFixed + ' ج.م' : eff.ins_reserve_pct + '٪ من سعر العربية') + ' · وكيل ' + eff.agent_setting_pct + '٪ من سعر العربية · والباقي عمولة ديزل · الإداري ' + eff.admin_pct + '٪ فوق سعر العميل',
    rule_en: 'Client price = truck price + ' + eff.markup_pct + '% · from the difference: insurance ' + eff.ins_reserve_pct + '% of the truck price · agent ' + eff.agent_setting_pct + '% of the truck price · the rest is Diesel commission · admin ' + eff.admin_pct + '% on top of the client price',
    // النسب الفعلية من المبالغ (مش من إعدادات قديمة) — الشاشة تقرا من هنا
    effective: eff,
    // الحساب مقفول لما سطور النقلة تساوي اللي العميل بيدفعه ناقص قسط التأمين (القسط مش جزء من التوزيع)
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285165102): الإداري بقى جوّه اللي قبل الضريبة، فالقفل = مجموع الأنصبة
    // (العربية + الوكيل + ديزل) يساوي اللي قبل الضريبة نفسه — مفيش طرح تأمين (التأمين مابيدخلش أي وعاء).
    // القفل: الأنصبة + القسط اللي بيروح لشركة التأمين (حالة أ) = اللي العميل بيدفعه قبل الضريبة.
    // في حالة (ب) القسط جوّه نصيب ديزل، فمفيش إضافة.
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285165102): الإداري **بند مستقل** في التقسيم، فالقفل لازم يضمه:
    // مجموع (مورد + وكيل + ديزل + إداري) + القسط اللي بيروح لشركة التأمين = اللي العميل بيدفعه قبل الضريبة.
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م «القسط على ديزل»): القسط بيتخصم من ديزل في كل الحالات،
    // فالقفل = (مورد + ديزل + وكيل + إداري) + القسط المحجوز = الفاتورة (القسط جوّه السعر ومتخصم من ديزل ومحجوز لشركة التأمين).
    // ٢٨ ديسمبر ٢٠٢٦ ٩:٠١م: عمولة الوكيل بقت **جوّه** نصيب ديزل (العمولة من نسبة ديزل) — فمابتتضافش تاني في القفل.
    // ٢٨ ديسمبر ٩:١٢م: المالك(صافي) + التأمين + ديزل(صافي بعد الوكيل) + الوكيل = الفاتورة — الإداري جوّه ديزل.
    check: r2(r2(s.cost_budget) + r2(s.insurance_reserved || s.insurance || 0) + r2(s.dizel_take) + r2(s.agent || 0)) === r2(s.invoice),
  };
}

// الحساب كله من pricelayer — الملف ده مش بيحسب فلوس لوحده
// price = سعر العميل النهائي (قبل الضريبة) · insurance = قسط التأمين اللي بيتخصم قبل التوزيع
function calc(price, pct, insurance, basis, operation) {
  const P = +price;
  if (!(P > 0)) return null;
  const p = pct || cfg();
  const ins = +(insurance) > 0 ? +insurance : 0;
  const s = PL.splitPrice(P, 'single', null, ins, { admin_pct: p.admin_fee_pct, comm_pct: p.diesel_margin_pct, agent_pct: p.agent_commission_pct }, { commissionBase: basis, operation: operation || null });
  if (!s || !s.ok) return null;
  return calcFromSplit(s, p);
}

// سطور العرض بالترتيب، بعربي وإنجليزي — كلها خصم من سعر العميل النهائي
// SPLIT-SINGLE-SOURCE: من غير سعر صريح، المدخلات بتيجي من النقلة المحسوبة (نفس مسار compute).
// سعر صريح (price) مقبول للمسارات القديمة/الاختبارات اللي بتحسب على رقم مباشر — ومن غير سعر
// ولا نقلة محسوبة مفيش حساب: رفض صريح بدل رقم ناقص.
function linesFor(operation, price, insurance) {
  const r = resolve(operation);
  let c = null, why = null;
  if (price != null && +price > 0) {
    c = calc(+price, r.pct, insurance, r.basis, operation);
    if (!c) why = 'السعر المدخل غير صالح';
  } else {
    const o = computedOp(operation);
    if (!o) why = 'النقلة مش موجودة في الحساب';
    else { const s = splitOf(o, r); if (s && s.ok) c = calcFromSplit(s, r.pct); else why = (s && s.message) || 'مدخلات ناقصة'; }
  }
  if (!c) throw Object.assign(new Error('التوزيع مرفوض للنقلة ' + (String(operation || '') || '—') + ': ' + (why || 'مدخلات ناقصة')), { status: 400, code: 'SPLIT_INPUT_MISSING' });
  const rows = [
    { k: 'client_account', label: LABELS.client_account, pct: null, amount: c.client_account, sign: 0, total: true },
  ];
  if (c.insurance > 0) rows.push({ k: 'insurance', label: LABELS.insurance, pct: null, amount: c.insurance, sign: -1 });
  rows.push(
    { k: 'base', label: LABELS.base, pct: null, amount: c.base, sign: 0, total: c.insurance > 0 },
    { k: 'admin_fee', label: LABELS.admin_fee, pct: c.pct.admin_fee_pct, amount: c.admin_fee, sign: 1 },   // ٢٥ ديسمبر: إضافة فوق السعر مش خصم
    { k: 'diesel_margin', label: LABELS.diesel_margin, pct: c.pct.diesel_margin_pct, amount: c.diesel_margin, sign: -1 },
    { k: 'agent_commission', label: LABELS.agent_commission, pct: c.pct.agent_commission_pct, amount: c.agent_commission, sign: -1 },
    { k: 'truck_take', label: LABELS.truck_take, pct: null, amount: c.truck_take, sign: 0, total: false }
  );
  // سطر تأمين المالك بيظهر بس لما النسبة أكبر من صفر — وإلا مفيش سطر فاضي في الكشف
  if (c.owner_insurance > 0) {
    rows.push({ k: 'owner_insurance', label: LABELS.owner_insurance, pct: c.insurance_pct, amount: c.owner_insurance, sign: 0 });   // عرض بس: التأمين مش بيتخصم من المالك (قرار ٢ يناير ٢٠٢٧)
    rows.push({ k: 'owner_net', label: LABELS.owner_net, pct: null, amount: c.owner_net, sign: 0, total: true });
  }
  rows.push({ k: 'diesel_net', label: LABELS.diesel_net, pct: null, amount: c.diesel_net, sign: 0, total: true });
  // 2026-12-21 (قرار محمد): القسط مدفون في الريت — لازم يبان للمستخدم بالأرقام قبل ما يكتب الريت.
  const warn = c.insurance > 0 ? ('قسط تأمين ' + c.insurance + ' هيتخصم من الريت — الوعاء بعد الخصم ' + c.base) : '';
  const warn_en = c.insurance > 0 ? ('Insurance ' + c.insurance + ' is deducted from the rate — base after deduction ' + c.base) : '';
  return { operation: String(operation || '') || null, source: r.source, pct: r.pct_text, override: r.override, basis: r.basis, basis_source: r.basis_source, lines: rows, calc: c, warn, warn_en };
}

// تعديل النسب على النقلة الواحدة — سبب إجباري + سجل مين وامتى
function setOverride(operation, body, u) {
  ensure();
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const op = String(operation || '').trim(); if (!op) throw bad('رقم النقلة مطلوب');
  let exists = null; try { exists = D.db.prepare('SELECT code FROM operations WHERE code=?' + D.noTest('operations')).get(op); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'tripsplit.js:352' }); exists = null; }
  if (!exists) throw Object.assign(new Error('النقلة غير موجودة'), { status: 404 });
  const reason = String((body && body.reason) || '').trim().slice(0, 300);
  if (reason.length < 5) throw bad('سبب التعديل مطلوب (٥ حروف على الأقل)');
  const cur = cfg();
  const pick = (k) => {
    const raw = body && body[k];
    if (raw == null || raw === '') return null;
    const n = Number(String(raw).replace('%', '').trim());
    if (!Number.isFinite(n) || n < 0 || n > 100) throw bad(k + ': نسبة من ٠ إلى ١٠٠');
    return n > 1 ? n / 100 : n;
  };
  const vals = Object.fromEntries(KEYS.map((k) => [k, pick(k)]));
  // COMMISSION-PER-ORDER-OVERRIDE: أساس العمولة على النقلة الواحدة (فوق أساس الإعدادات)
  let basisVal = null;
  if (body && body.commission_base != null && String(body.commission_base).trim() !== '') {
    const bb = String(body.commission_base).trim();
    if (!PL.COMMISSION_BASES.includes(bb)) throw bad('أساس العمولة يجب أن يكون واحد من: ' + PL.COMMISSION_BASES.join(' · '));
    basisVal = bb;
  }
  if (KEYS.every((k) => vals[k] == null) && basisVal == null) throw bad('اكتب نسبة واحدة على الأقل');
  // ٣١ ديسمبر ٢٠٢٦: مجموع العمولة + التأمين لازم يفضل تحت ١٠٠٪ (المالك بياخد الباقي)
  const _commNext = vals.diesel_margin_pct == null ? cur.diesel_margin_pct : vals.diesel_margin_pct;
  const _insNext = vals.insurance_reserve_pct == null ? cur.insurance_reserve_pct : vals.insurance_reserve_pct;
  if (+(_commNext || 0) + (+_insNext || 0) >= 1) throw bad('مجموع العمولة (' + Math.round((_commNext || 0) * 100) + '٪) والتأمين (' + Math.round((+_insNext || 0) * 100) + '٪) يجب أن يكون أقل من ١٠٠٪ — المالك بياخد الباقي');
  const by = (u && (u.username || u.name)) || 'system';
  const at = D.now();
  const merged = Object.fromEntries(KEYS.map((k) => [k, vals[k] == null ? cur[k] : vals[k]]));
  const prevBasis = (overrideOf(op) || {}).commission_base || null;
  const nextBasis = basisVal == null ? prevBasis : basisVal;
  // INS-RESERVED-DERIVED (قرار محمد ١ يناير ٢٠٢٧ عبر main): بنحفظ النسبة بس — المبلغ (B × النسبة)
  //   بيتحسب وقت الحساب في pricelayer.splitPrice. تخزينه هنا كان بيسيب نسختين متعارضتين.
  D.db.prepare(`INSERT INTO op_split(operation,admin_fee_pct,diesel_margin_pct,agent_commission_pct,insurance_reserve_pct,owner_pct,commission_base,reason,set_by,set_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(operation) DO UPDATE SET admin_fee_pct=excluded.admin_fee_pct, diesel_margin_pct=excluded.diesel_margin_pct, agent_commission_pct=excluded.agent_commission_pct, insurance_reserve_pct=excluded.insurance_reserve_pct, commission_base=excluded.commission_base, reason=excluded.reason, set_by=excluded.set_by, set_at=excluded.set_at`)
    .run(op, merged.admin_fee_pct, merged.diesel_margin_pct, merged.agent_commission_pct, merged.insurance_reserve_pct, PL.ownerPct(), nextBasis, reason, by, at);
  try { D.audit(by, 'op_split_set', 'operations', op, { before: Object.assign({}, cur, { commission_base: prevBasis }), after: Object.assign({}, merged, { commission_base: nextBasis }), reason }); } catch (e) { console.error('tripsplit audit:', e && e.message); }
  D.bump();
  return { ok: true, operation: op, pct: merged, commission_base: nextBasis, reason, set_by: by, set_at: at };
}

function clearOverride(operation, u) {
  ensure();
  const op = String(operation || '').trim();
  const ex = overrideOf(op); if (!ex) return { ok: true, operation: op, cleared: false };
  D.db.prepare('DELETE FROM op_split WHERE operation=?').run(op);
  try { D.audit((u && u.username) || 'system', 'op_split_clear', 'operations', op, { was: { admin_fee_pct: ex.admin_fee_pct, diesel_margin_pct: ex.diesel_margin_pct, agent_commission_pct: ex.agent_commission_pct, commission_base: ex.commission_base || null }, reason: ex.reason }); } catch (e) { console.error('tripsplit audit:', e && e.message); }
  D.bump();
  return { ok: true, operation: op, cleared: true };
}

const WRITE = ['admin', 'executive', 'fin_mgr', 'acc_mgr'];
// ٢٨ ديسمبر ٢٠٢٦ (أمر main، مواصفة محمد ٣:٠٧–٣:١٠م): «تحذير واضح للأدمن والمالية قبل الاتفاق».
//   التحذير كان بيتحسب ويتسجل في اللوج وخلاص — محدش بيشوفه. دلوقتي بيرجع في **نفس رد الـAPI**
//   اللي شاشة اعتماد السعر/الاتفاق بتقراه، جنب التقسيم: warnings[].code = DIESEL_BELOW_MIN | BELOW_SUPPLIER.
//   مفيش منع: التحذير معلومة، والطلب بيكمل.
function warningsOf(operation) {
  const out = [];
  try {
    const r = resolve(operation);
    const o = computedOp(operation);
    if (!o) return out;
    const s = splitOf(o, r);
    if (!s || !s.ok) return out;
    if (s.warn_min_diesel) out.push(Object.assign({}, s.warn_min_diesel, { code: 'DIESEL_BELOW_MIN' }));
    // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٣:٢٨م): BELOW_SUPPLIER **مش** تحذير للشاشة — المقارنة (٨٠٪ × P مقابل سعر المورد)
    // قاعدة ملغية، والعربية بتاخد سعرها المسجّل. بيفضل صف معلومات في اللوج (split_below_supplier) بس.
  } catch (e) { try { require('./procsafe').note('split_warnings', e, { where: 'tripsplit.warningsOf' }); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'tripsplit.js:423' });} }
  return out;
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'trip-split') return false;
  if (!u) throw forbid('تسجيل الدخول مطلوب');
  if (method === 'GET') {
    if (p[1] === 'settings') return send(res, 200, { settings: cfg(), defaults: DEFAULTS, labels: LABELS, source: 'pricelayer' }), true;
    if (!p[1]) throw nf();
    // BOL-FEE-PER-ORDER-OVERRIDE (٢٨ ديسمبر ٢٠٢٦): رسم البوليصة الفعلي على النقلة + مصدره ومين عدّله وامتى
    if (p[2] === 'bol-fee') return send(res, 200, require('./bolfee').feeFor(p[1])), true;
    // SPLIT-SINGLE-SOURCE (٢٨ ديسمبر ٢٠٢٦): المدخلات من النقلة المحسوبة نفسها — مفيش «base» من الكويري.
    // سعر في الكويري = رقم توزيع تاني لنفس النقلة، وده اللي اتمنع.
    const r = resolve(p[1]);
    // التحذيرات في نفس الرد + تسجيل مين شافها (اللي كمّل رغمها بيتسجل في diesel_below_min وقت الحساب)
    const _w = warningsOf(p[1]);
    if (_w.length) { try { D.audit(u.username, 'split_warning_seen', 'operations', String(p[1]), { codes: _w.map((x) => x.code) }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'tripsplit.js:441' });} }
    return send(res, 200, Object.assign({}, r, linesFor(p[1]), { labels: LABELS, warnings: _w })), true;
  }
  if (method !== 'POST') throw nf();
  if (!WRITE.includes(String(u.role || ''))) throw forbid('نسب النقلة للإدارة والمالية');
  const b = (await readBody(req)) || {};
  if (p[1] === 'settings') {
    const cur = cfg(); const next = Object.assign({}, cur);
    const asFrac = (v, dflt) => {
      if (v == null || v === '') return dflt;
      const n = Number(String(v).replace('%', '').trim());
      if (!Number.isFinite(n) || n < 0 || n >= 50) return dflt;
      return n > 1 ? n / 100 : n;
    };
    for (const k of KEYS) if (b[k] != null && b[k] !== '') next[k] = asFrac(b[k], cur[k]);
    saveCfg(next);
    try { D.audit(u.username, 'trip_split_settings', 'settings', 'pricing.sales_layer.cases.single', { before: cur, after: next }); } catch (e) { console.error('tripsplit audit:', e && e.message); }
    D.bump();
    return send(res, 200, { ok: true, settings: cfg(), source: 'pricelayer' }), true;
  }
  if (!p[1]) throw nf();
  // BOL-FEE-PER-ORDER-OVERRIDE: تعديل رسم البوليصة على نقلة واحدة بسبب مكتوب — بيتسجل في التدقيق
  if (p[2] === 'bol-fee') return send(res, 200, require('./bolfee').setOverride(p[1], b.fee, b.reason, u)), true;
  if (p[2] === 'bol-fee-clear') return send(res, 200, require('./bolfee').clearOverride(p[1], u)), true;
  if (p[2] === 'clear') return send(res, 200, clearOverride(p[1], u)), true;
  return send(res, 200, setOverride(p[1], b, u)), true;
}

module.exports = { warningsOf, freezeRates, hasFirstPayment, DEFAULTS, KEYS, LABELS, ensure, cfg, saveCfg, insuranceCfg, saveInsurance, resolve, calc, calcFromSplit, splitOf, computedOp, linesFor, setOverride, clearOverride, overrideOf, route };
