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

const KEYS = ['admin_fee_pct', 'diesel_margin_pct', 'agent_commission_pct'];
const LABELS = {
  base: { ar: 'الوعاء بعد التأمين', en: 'Base after insurance' },
  insurance: { ar: 'قسط التأمين', en: 'Insurance premium' },
  admin_fee: { ar: 'مصاريف إدارية', en: 'Administrative fee' },
  client_account: { ar: 'حساب العميل', en: 'Customer account' },
  diesel_margin: { ar: 'عمولة ديزل', en: 'Diesel commission' },
  truck_take: { ar: 'اللي العربية بتاخده', en: 'Truck take' },
  agent_commission: { ar: 'عمولة الوكيل', en: 'Agent commission' },
  diesel_net: { ar: 'صافي ديزل', en: 'Diesel net' },
};
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS op_split(
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
    admin_fee_pct REAL, diesel_margin_pct REAL, agent_commission_pct REAL,
    reason TEXT, set_by TEXT, set_at TEXT)`);
  ready = true;
}

// النسب الحالية للنقلة الفردية — من pricelayer
function cfg() {
  const r = PL.ratesFor('single');
  return { admin_fee_pct: r.admin_pct, diesel_margin_pct: r.comm_pct, agent_commission_pct: r.agent_pct };
}

// تعديل النسب من شاشة trip-split بيكتب في نفس مكان pricelayer (pricing.sales_layer.cases.single)
// — مفيش إعداد تاني للفلوس.
function saveCfg(pct) {
  const st = D.getSettings() || {};
  const pricing = Object.assign({}, st.pricing || {});
  const layer = Object.assign({}, pricing.sales_layer || {});
  const cases = Object.assign({}, layer.cases || {});
  const single = Object.assign({}, cases.single || {});
  single.admin_pct = r2(pct.admin_fee_pct);
  single.comm_pct = r2(pct.diesel_margin_pct);
  delete single.agent_pct;   // ٢٣ ديسمبر: عمولة الوكيل مكانها واحد — مفتاح عام مش لكل حالة
  cases.single = single;
  // عمولة الوكيل: مفتاح واحد يحكم كل الحالات، وأي قيمة قديمة متخزّنة على حالة بتتشال
  // عشان الإعداد هو اللي يحكم فعلًا — من غير كده القيمة القديمة تغلب الجديدة بصمت.
  layer.agent_commission_pct = r2(pct.agent_commission_pct);
  for (const k of Object.keys(cases)) {
    if (cases[k] && cases[k].agent_pct != null) { const c = Object.assign({}, cases[k]); delete c.agent_pct; cases[k] = c; }
  }
  layer.cases = cases;
  pricing.sales_layer = layer;
  D.setSetting('pricing', pricing);
  return cfg();
}

function overrideOf(operation) {
  ensure();
  try { return D.db.prepare('SELECT * FROM op_split WHERE operation=?').get(String(operation || '')) || null; } catch (e) { return null; }
}

// النسب الفعلية للنقلة: الـoverride لو موجود، وإلا pricelayer
function resolve(operation) {
  const base = cfg();
  const ov = overrideOf(operation);
  const out = { source: ov ? 'trip' : 'settings', operation: String(operation || '') || null, override: null, pct: {} };
  for (const k of KEYS) out.pct[k] = ov && ov[k] != null ? +ov[k] : base[k];
  out.pct_text = Object.fromEntries(KEYS.map((k) => [k, pct100(out.pct[k])]));
  if (ov) out.override = { reason: ov.reason || null, set_by: ov.set_by || null, set_at: ov.set_at || null };
  return out;
}

// الحساب كله من pricelayer — الملف ده مش بيحسب فلوس لوحده
// price = سعر العميل النهائي (قبل الضريبة) · insurance = قسط التأمين اللي بيتخصم قبل التوزيع
function calc(price, pct, insurance) {
  const P = +price;
  if (!(P > 0)) return null;
  const p = pct || cfg();
  const ins = +(insurance) > 0 ? +insurance : 0;
  const s = PL.splitPrice(P, 'single', null, ins, { admin_pct: p.admin_fee_pct, comm_pct: p.diesel_margin_pct, agent_pct: p.agent_commission_pct });
  if (!s || !s.ok) return null;
  return {
    price: r2(s.price),
    insurance: r2(s.insurance),
    base: r2(s.base),
    admin_fee: r2(s.admin),
    client_account: r2(s.price),
    diesel_margin: r2(s.comm),
    truck_take: r2(s.cost_budget),
    agent_commission: r2(s.agent),
    diesel_net: r2(s.dizel_take),
    pct: { admin_fee_pct: pct100(s.admin_pct), diesel_margin_pct: pct100(s.comm_pct), agent_commission_pct: pct100(s.agent_pct) },
    rule: 'العميل بيدفع السعر النهائي · التأمين بيتخصم قبله · العربية بتاخد السعر − التأمين − الإداري − العمولة − الوكيل · صافي ديزل = الإداري + العمولة',
    rule_en: 'Customer pays the final price · insurance deducted first · truck takes price − insurance − admin − commission − agent · Diesel net = admin + commission',
    check: r2(s.base - s.admin - s.comm - s.agent) === r2(s.cost_budget),
  };
}

// سطور العرض بالترتيب، بعربي وإنجليزي — كلها خصم من سعر العميل النهائي
function linesFor(operation, price, insurance) {
  const r = resolve(operation);
  const c = calc(price, r.pct, insurance);
  if (!c) return { operation: String(operation || '') || null, source: r.source, pct: r.pct_text, override: r.override, lines: [], calc: null };
  const rows = [
    { k: 'client_account', label: LABELS.client_account, pct: null, amount: c.client_account, sign: 0, total: true },
  ];
  if (c.insurance > 0) rows.push({ k: 'insurance', label: LABELS.insurance, pct: null, amount: c.insurance, sign: -1 });
  rows.push(
    { k: 'base', label: LABELS.base, pct: null, amount: c.base, sign: 0, total: c.insurance > 0 },
    { k: 'admin_fee', label: LABELS.admin_fee, pct: c.pct.admin_fee_pct, amount: c.admin_fee, sign: -1 },
    { k: 'diesel_margin', label: LABELS.diesel_margin, pct: c.pct.diesel_margin_pct, amount: c.diesel_margin, sign: -1 },
    { k: 'agent_commission', label: LABELS.agent_commission, pct: c.pct.agent_commission_pct, amount: c.agent_commission, sign: -1 },
    { k: 'truck_take', label: LABELS.truck_take, pct: null, amount: c.truck_take, sign: 0, total: true },
    { k: 'diesel_net', label: LABELS.diesel_net, pct: null, amount: c.diesel_net, sign: 0, total: true }
  );
  // 2026-12-21 (قرار محمد): القسط مدفون في الريت — لازم يبان للمستخدم بالأرقام قبل ما يكتب الريت.
  const warn = c.insurance > 0 ? ('قسط تأمين ' + c.insurance + ' هيتخصم من الريت — الوعاء بعد الخصم ' + c.base) : '';
  const warn_en = c.insurance > 0 ? ('Insurance ' + c.insurance + ' is deducted from the rate — base after deduction ' + c.base) : '';
  return { operation: String(operation || '') || null, source: r.source, pct: r.pct_text, override: r.override, lines: rows, calc: c, warn, warn_en };
}

// تعديل النسب على النقلة الواحدة — سبب إجباري + سجل مين وامتى
function setOverride(operation, body, u) {
  ensure();
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const op = String(operation || '').trim(); if (!op) throw bad('رقم النقلة مطلوب');
  let exists = null; try { exists = D.db.prepare('SELECT code FROM operations WHERE code=?' + D.noTest('operations')).get(op); } catch (e) { exists = null; }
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
  if (KEYS.every((k) => vals[k] == null)) throw bad('اكتب نسبة واحدة على الأقل');
  const by = (u && (u.username || u.name)) || 'system';
  const at = D.now();
  const merged = Object.fromEntries(KEYS.map((k) => [k, vals[k] == null ? cur[k] : vals[k]]));
  D.db.prepare(`INSERT INTO op_split(operation,admin_fee_pct,diesel_margin_pct,agent_commission_pct,reason,set_by,set_at)
    VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(operation) DO UPDATE SET admin_fee_pct=excluded.admin_fee_pct, diesel_margin_pct=excluded.diesel_margin_pct, agent_commission_pct=excluded.agent_commission_pct, reason=excluded.reason, set_by=excluded.set_by, set_at=excluded.set_at`)
    .run(op, merged.admin_fee_pct, merged.diesel_margin_pct, merged.agent_commission_pct, reason, by, at);
  try { D.audit(by, 'op_split_set', 'operations', op, { before: cur, after: merged, reason }); } catch (e) { console.error('tripsplit audit:', e && e.message); }
  D.bump();
  return { ok: true, operation: op, pct: merged, reason, set_by: by, set_at: at };
}

function clearOverride(operation, u) {
  ensure();
  const op = String(operation || '').trim();
  const ex = overrideOf(op); if (!ex) return { ok: true, operation: op, cleared: false };
  D.db.prepare('DELETE FROM op_split WHERE operation=?').run(op);
  try { D.audit((u && u.username) || 'system', 'op_split_clear', 'operations', op, { was: { admin_fee_pct: ex.admin_fee_pct, diesel_margin_pct: ex.diesel_margin_pct, agent_commission_pct: ex.agent_commission_pct }, reason: ex.reason }); } catch (e) { console.error('tripsplit audit:', e && e.message); }
  D.bump();
  return { ok: true, operation: op, cleared: true };
}

const WRITE = ['admin', 'executive', 'fin_mgr', 'acc_mgr'];
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'trip-split') return false;
  if (!u) throw forbid('تسجيل الدخول مطلوب');
  if (method === 'GET') {
    if (p[1] === 'settings') return send(res, 200, { settings: cfg(), defaults: DEFAULTS, labels: LABELS, source: 'pricelayer' }), true;
    if (!p[1]) throw nf();
    const base = url.searchParams.get('base');
    const r = resolve(p[1]);
    return send(res, 200, base ? linesFor(p[1], +base) : Object.assign({ operation: p[1] }, r, { labels: LABELS })), true;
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
  if (p[2] === 'clear') return send(res, 200, clearOverride(p[1], u)), true;
  return send(res, 200, setOverride(p[1], b, u)), true;
}

module.exports = { DEFAULTS, KEYS, LABELS, ensure, cfg, saveCfg, resolve, calc, linesFor, setOverride, clearOverride, overrideOf, route };
