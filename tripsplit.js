'use strict';
// ============================================================================
// tripsplit.js — حساب النقلة بموديل محمد (٢١ ديسمبر ٢٠٢٦)، بمثاله الرقمي:
//
//   النقلة الأساسية                     ١٠٬٠٠٠
//   + مصاريف إدارية ٤٪ (العميل بيدفعها)   +٤٠٠   →  حساب العميل ١٠٬٤٠٠
//   − هامش ديزل ٧٪ (اللي بيتعرض للعربية)   −٧٠٠   →  اللي العربية بتاخده ٩٬٣٠٠
//   − عمولة الوكيل ٢٪ (ديزل بتدفعها)      −٢٠٠
//   = صافي ديزل                          ٩٠٠
//
// القواعد:
//  • العمولة مش على العميل ومش على المالك — ديزل بتدفعها من هامشها.
//  • المالك بياخد النقلة ناقص هامش ديزل بس (مش ناقص العمولة).
//  • العميل بيدفع النقلة + المصاريف الإدارية.
//  • التلات نسب: افتراضي من الإعدادات (admin_fee_pct · diesel_margin_pct · agent_commission_pct)،
//    وبتتعدل على النقلة الواحدة (override) — واللي عدّل والوقت والسبب بيتسجّلوا.
//  • مفيش نسبة مكتوبة في أي سطر تاني في الكود: كل حاجة من الإعدادات أو من الـoverride.
// ============================================================================
const D = require('./db');

// الافتراضيات = أرقام محمد في مثاله (٤٪ · ٧٪ · ٢٪) — تُعدَّل من الإعدادات
// ملاحظة مهمة: الإعدادات بتتخزن في كائن واحد اسمه settings.trip_split — عشان مفتاح «admin_fee_pct»
// مستخدم قبل كده في طبقة البيع بقيمة ٣٪، ولو استخدمت نفس الاسم الحساب هياخد ٣٪ بالغلط.
const DEFAULTS = { admin_fee_pct: 4, diesel_margin_pct: 7, agent_commission_pct: 2 };
const KEYS = Object.keys(DEFAULTS);
const LABELS = {
  base: { ar: 'النقلة الأساسية', en: 'Base freight' },
  admin_fee: { ar: 'مصاريف إدارية', en: 'Administrative fee' },
  client_account: { ar: 'حساب العميل', en: 'Customer account' },
  diesel_margin: { ar: 'هامش ديزل', en: 'Diesel margin' },
  truck_take: { ar: 'اللي العربية بتاخده', en: 'Truck take' },
  agent_commission: { ar: 'عمولة الوكيل', en: 'Agent commission' },
  diesel_net: { ar: 'صافي ديزل', en: 'Diesel net' },
};
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
// النسبة: 4 أو '4' أو '4%' = ٤٪ · 0.04 = ٤٪ — كلها بتتحوّل لكسر
function pctOf(v, dflt) {
  if (v == null || v === '') return dflt;
  const n = Number(String(v).replace('%', '').trim());
  if (!Number.isFinite(n) || n < 0 || n > 100) return dflt;
  return n > 1 ? n / 100 : n;
}
const pctTxt = (f) => r2(f * 100);

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS op_split(
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
    admin_fee_pct REAL, diesel_margin_pct REAL, agent_commission_pct REAL,
    reason TEXT, set_by TEXT, set_at TEXT)`);
  ready = true;
}

const SKEY = 'trip_split';
function cfg() {
  let st = {}; try { st = D.getSettings() || {}; } catch (e) { st = {}; }
  const t = st[SKEY] && typeof st[SKEY] === 'object' ? st[SKEY] : {};
  const out = {};
  for (const k of KEYS) out[k] = pctOf(t[k], DEFAULTS[k] / 100);
  return out;
}
function saveCfg(pct) {
  const t = {}; for (const k of KEYS) t[k] = r2(pct[k] * 100);
  D.setSetting(SKEY, t);
  return cfg();
}

function overrideOf(operation) {
  ensure();
  try { return D.db.prepare('SELECT * FROM op_split WHERE operation=?').get(String(operation || '')) || null; } catch (e) { return null; }
}

// النسب الفعلية للنقلة: الـoverride لو موجود، وإلا الإعدادات
function resolve(operation) {
  const base = cfg();
  const ov = overrideOf(operation);
  const out = { source: ov ? 'trip' : 'settings', operation: String(operation || '') || null, override: null, pct: {} };
  for (const k of KEYS) {
    const v = ov && ov[k] != null ? pctOf(ov[k], base[k]) : base[k];
    out.pct[k] = v;
  }
  out.pct_text = Object.fromEntries(KEYS.map((k) => [k, pctTxt(out.pct[k])]));
  if (ov) out.override = { reason: ov.reason || null, set_by: ov.set_by || null, set_at: ov.set_at || null };
  return out;
}

// الحساب الكامل — نفس مثال محمد بالحرف
function calc(base, pct) {
  const b = +base;
  if (!(b > 0)) return null;
  const p = pct || cfg();
  const admin = r2(b * p.admin_fee_pct);
  const client = r2(b + admin);
  const margin = r2(b * p.diesel_margin_pct);
  const truck = r2(b - margin);
  const commission = r2(b * p.agent_commission_pct);
  const net = r2(client - truck - commission);
  return {
    base: r2(b), admin_fee: admin, client_account: client, diesel_margin: margin,
    truck_take: truck, agent_commission: commission, diesel_net: net,
    pct: { admin_fee_pct: pctTxt(p.admin_fee_pct), diesel_margin_pct: pctTxt(p.diesel_margin_pct), agent_commission_pct: pctTxt(p.agent_commission_pct) },
    rule: 'العميل بيدفع النقلة + المصاريف الإدارية · العربية بتاخد النقلة − هامش ديزل · الوكيل بيتدفع من هامش ديزل · صافي ديزل = حساب العميل − نصيب العربية − العمولة',
    rule_en: 'Customer pays base + admin fee · truck takes base − Diesel margin · agent paid by Diesel from its margin · Diesel net = customer account − truck take − commission',
    check: r2(client - truck - commission) === net,
  };
}

// سطور العرض بالترتيب، بعربي وإنجليزي
function linesFor(operation, base) {
  const r = resolve(operation);
  const c = calc(base, r.pct);
  if (!c) return { operation: String(operation || '') || null, source: r.source, pct: r.pct_text, override: r.override, lines: [], calc: null };
  const rows = [
    { k: 'base', label: LABELS.base, pct: null, amount: c.base, sign: 0 },
    { k: 'admin_fee', label: LABELS.admin_fee, pct: c.pct.admin_fee_pct, amount: c.admin_fee, sign: 1 },
    { k: 'client_account', label: LABELS.client_account, pct: null, amount: c.client_account, sign: 0, total: true },
    { k: 'diesel_margin', label: LABELS.diesel_margin, pct: c.pct.diesel_margin_pct, amount: c.diesel_margin, sign: -1 },
    { k: 'truck_take', label: LABELS.truck_take, pct: null, amount: c.truck_take, sign: 0, total: true },
    { k: 'agent_commission', label: LABELS.agent_commission, pct: c.pct.agent_commission_pct, amount: c.agent_commission, sign: -1 },
    { k: 'diesel_net', label: LABELS.diesel_net, pct: null, amount: c.diesel_net, sign: 0, total: true },
  ];
  return { operation: String(operation || '') || null, source: r.source, pct: r.pct_text, override: r.override, lines: rows, calc: c };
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
    if (p[1] === 'settings') return send(res, 200, { settings: cfg(), defaults: DEFAULTS, labels: LABELS }), true;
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
    for (const k of KEYS) if (b[k] != null && b[k] !== '') next[k] = pctOf(b[k], cur[k]);
    saveCfg(next);
    try { D.audit(u.username, 'trip_split_settings', 'settings', 'trip_split', { before: cur, after: next }); } catch (e) { console.error('tripsplit audit:', e && e.message); }
    D.bump();
    return send(res, 200, { ok: true, settings: cfg() }), true;
  }
  if (!p[1]) throw nf();
  if (p[2] === 'clear') return send(res, 200, clearOverride(p[1], u)), true;
  return send(res, 200, setOverride(p[1], b, u)), true;
}

module.exports = { DEFAULTS, KEYS, LABELS, SKEY, ensure, cfg, saveCfg, resolve, calc, linesFor, setOverride, clearOverride, overrideOf, route, pctOf, pctTxt };
